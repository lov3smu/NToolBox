// NToolBox JDBC 桥：通过 stdin/stdout 的 JSON 行协议代理 JDBC 调用。
// 由主进程以 JRE 8+ 启动，驱动 JAR 通过 -cp 传入；本文件随 resources/jdbc/NtbJdbcBridge.class 一起发布，
// 修改后需执行 npm run build:jdbc 重新编译。
import java.io.BufferedReader;
import java.io.FileDescriptor;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.sql.Array;
import java.sql.Blob;
import java.sql.Clob;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.SQLXML;
import java.sql.Statement;
import java.sql.Types;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import java.util.Set;

public final class NtbJdbcBridge {
    private Connection connection;
    private String quoteString = "\"";
    private String dbKind = "default";
    private List<String> catalogs = new ArrayList<String>();
    private List<String> rawSchemas = new ArrayList<String>();
    private List<String> schemas = new ArrayList<String>();
    private String defaultCatalog = "";
    private String defaultSchema = "";
    private String productName = "";
    private String productVersion = "";
    private String driverName = "";
    private String driverVersion = "";
    // 表名 -> {catalog, schema, ref, type}，由 tables 动作填充
    private final Map<String, String[]> tableScopes = new LinkedHashMap<String, String[]>();

    public static void main(String[] args) {
        new NtbJdbcBridge().run();
    }

    private void run() {
        PrintStream protocol = new PrintStream(new FileOutputStream(FileDescriptor.out), true);
        // 驱动可能向 stdout 打印警告，重定向到 stderr，避免破坏 JSON 行协议
        System.setOut(new PrintStream(new FileOutputStream(FileDescriptor.err), true));
        BufferedReader reader = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        String line;
        try {
            while ((line = reader.readLine()) != null) {
                line = line.trim();
                if (line.isEmpty()) {
                    continue;
                }
                long id = 0;
                Map<String, Object> response = new LinkedHashMap<String, Object>();
                try {
                    Map<String, Object> request = asObject(Json.parse(line));
                    id = longValue(request.get("id"), 0);
                    Map<String, Object> result = handle(str(request.get("action")), request);
                    response.put("id", id);
                    response.put("ok", true);
                    response.put("result", result);
                } catch (Throwable error) {
                    response.put("id", id);
                    response.put("ok", false);
                    response.put("error", errorPayload(error));
                }
                protocol.println(Json.stringify(response));
            }
        } catch (IOException ignored) {
            // stdin 关闭视为退出
        } finally {
            closeQuietly();
        }
    }

    private Map<String, Object> handle(String action, Map<String, Object> request) throws Exception {
        if ("connect".equals(action)) {
            return connect(request);
        }
        if ("ping".equals(action)) {
            return ping();
        }
        if ("databases".equals(action)) {
            return databases();
        }
        if ("tables".equals(action)) {
            return tables(str(request.get("database")));
        }
        if ("columns".equals(action)) {
            return columns(str(request.get("database")), str(request.get("table")));
        }
        if ("tableMeta".equals(action)) {
            return tableMeta(str(request.get("database")), str(request.get("table")));
        }
        if ("query".equals(action)) {
            return query(request);
        }
        if ("begin".equals(action)) {
            requireConnection();
            if (connection.getAutoCommit()) {
                connection.setAutoCommit(false);
            }
            return ok();
        }
        if ("commit".equals(action)) {
            requireConnection();
            connection.commit();
            connection.setAutoCommit(true);
            return ok();
        }
        if ("rollback".equals(action)) {
            requireConnection();
            if (!connection.getAutoCommit()) {
                connection.rollback();
            }
            connection.setAutoCommit(true);
            return ok();
        }
        if ("info".equals(action)) {
            requireConnection();
            return info();
        }
        if ("close".equals(action)) {
            closeQuietly();
            Map<String, Object> result = ok();
            result.put("closed", true);
            return result;
        }
        throw new IllegalArgumentException("未知的操作: " + action);
    }

    private Map<String, Object> connect(Map<String, Object> request) throws Exception {
        String url = str(request.get("url")).trim();
        if (url.isEmpty()) {
            throw new IllegalArgumentException("JDBC URL 不能为空");
        }
        closeQuietly();
        tableScopes.clear();
        int loginTimeout = (int) longValue(request.get("loginTimeout"), 0);
        if (loginTimeout > 0) {
            DriverManager.setLoginTimeout(loginTimeout);
        }
        String driverClass = str(request.get("driverClass")).trim();
        if (!driverClass.isEmpty()) {
            Class.forName(driverClass);
        }
        Properties props = new Properties();
        String user = str(request.get("user"));
        String password = str(request.get("password"));
        if (!user.isEmpty()) {
            props.put("user", user);
        }
        if (!password.isEmpty()) {
            props.put("password", password);
        }
        Connection opened = props.isEmpty()
                ? DriverManager.getConnection(url)
                : DriverManager.getConnection(url, props);
        if (boolValue(request.get("readOnly"))) {
            try {
                opened.setReadOnly(true);
            } catch (Throwable ignored) {
                // 驱动不支持只读会话时由主进程只读策略兜底
            }
        }
        connection = opened;
        DatabaseMetaData meta = connection.getMetaData();
        productName = safeString(meta.getDatabaseProductName());
        productVersion = safeString(meta.getDatabaseProductVersion());
        driverName = safeString(meta.getDriverName());
        driverVersion = safeString(meta.getDriverVersion());
        quoteString = normalizeQuote(meta.getIdentifierQuoteString());
        defaultCatalog = safeCatalog();
        defaultSchema = safeSchema();
        catalogs = readStrings(meta.getCatalogs(), "TABLE_CAT");
        rawSchemas = readStrings(meta.getSchemas(), "TABLE_SCHEM");
        dbKind = decideKind(productName);
        schemas = displaySchemas();
        return info();
    }

    private Map<String, Object> info() {
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("productName", productName);
        result.put("productVersion", productVersion);
        result.put("driverName", driverName);
        result.put("driverVersion", driverVersion);
        result.put("quoteString", quoteString);
        result.put("defaultCatalog", defaultCatalog);
        result.put("defaultSchema", defaultSchema);
        result.put("dbKind", dbKind);
        result.put("catalogs", catalogs);
        result.put("schemas", schemas);
        return result;
    }

    private Map<String, Object> ping() throws SQLException {
        requireConnection();
        boolean alive;
        try {
            alive = connection.isValid(3);
        } catch (Throwable unsupported) {
            Statement statement = null;
            ResultSet resultSet = null;
            try {
                statement = connection.createStatement();
                resultSet = statement.executeQuery("SELECT 1");
                alive = resultSet.next();
            } finally {
                closeQuietly(resultSet);
                closeQuietly(statement);
            }
        }
        Map<String, Object> result = ok();
        result.put("alive", alive);
        return result;
    }

    private Map<String, Object> databases() {
        List<String> names;
        if ("schema".equals(dbKind)) {
            names = schemas;
        } else if ("catalog".equals(dbKind)) {
            names = catalogs;
        } else {
            names = new ArrayList<String>();
            String single = !defaultCatalog.isEmpty() ? defaultCatalog : defaultSchema;
            if (!single.isEmpty()) {
                names.add(single);
            }
        }
        Map<String, Object> result = ok();
        result.put("kind", dbKind);
        result.put("names", names);
        return result;
    }

    private Map<String, Object> tables(String database) throws SQLException {
        requireConnection();
        Scope scope = resolveScope(database);
        tableScopes.clear();
        List<Object> list = new ArrayList<Object>();
        DatabaseMetaData meta = connection.getMetaData();
        ResultSet rs = null;
        try {
            rs = meta.getTables(scope.catalog, scope.schema, "%", new String[] { "TABLE", "VIEW" });
            while (rs.next()) {
                String tableName = rs.getString("TABLE_NAME");
                if (tableName == null || tableName.isEmpty()) {
                    continue;
                }
                String catalog = rs.getString("TABLE_CAT");
                String schema = rs.getString("TABLE_SCHEM");
                String type = rs.getString("TABLE_TYPE");
                boolean isView = type != null && type.toUpperCase(Locale.ROOT).contains("VIEW");
                String ref = qualifiedRef(catalog, schema, tableName);
                tableScopes.put(tableName, new String[] { catalog, schema, ref, isView ? "VIEW" : "TABLE" });
                Map<String, Object> item = new LinkedHashMap<String, Object>();
                item.put("name", tableName);
                item.put("type", isView ? "VIEW" : "TABLE");
                item.put("isView", Boolean.valueOf(isView));
                item.put("ref", ref);
                list.add(item);
            }
        } finally {
            closeQuietly(rs);
        }
        Map<String, Object> result = ok();
        result.put("tables", list);
        return result;
    }

    private Map<String, Object> columns(String database, String table) throws SQLException {
        requireConnection();
        if (table == null || table.trim().isEmpty()) {
            throw new IllegalArgumentException("表名不能为空");
        }
        String tableName = table.trim();
        Scope scope = tableScope(database, tableName);
        Set<String> primaryKeys = new LinkedHashSet<String>();
        DatabaseMetaData meta = connection.getMetaData();
        ResultSet pkRs = null;
        try {
            pkRs = meta.getPrimaryKeys(scope.catalog, scope.schema, tableName);
            while (pkRs.next()) {
                String column = pkRs.getString("COLUMN_NAME");
                if (column != null) {
                    primaryKeys.add(column);
                }
            }
        } finally {
            closeQuietly(pkRs);
        }
        List<Object> list = new ArrayList<Object>();
        ResultSet rs = null;
        try {
            rs = meta.getColumns(scope.catalog, scope.schema, tableName, null);
            while (rs.next()) {
                String name = rs.getString("COLUMN_NAME");
                if (name == null || name.isEmpty()) {
                    continue;
                }
                String typeName = safeString(rs.getString("TYPE_NAME"));
                boolean nullable = rs.getInt("NULLABLE") != DatabaseMetaData.columnNoNulls;
                String defaultValue = rs.getString("COLUMN_DEF");
                String autoIncrement = safeString(rs.getString("IS_AUTOINCREMENT"));
                String comment = safeString(rs.getString("REMARKS"));
                int position = rs.getInt("ORDINAL_POSITION");
                boolean primary = primaryKeys.contains(name);
                Map<String, Object> column = new LinkedHashMap<String, Object>();
                column.put("name", name);
                column.put("dataType", typeName.toLowerCase(Locale.ROOT));
                column.put("columnType", typeName);
                column.put("nullable", Boolean.valueOf(nullable));
                column.put("defaultValue", defaultValue);
                column.put("extra", primary ? "primary key" : ("YES".equalsIgnoreCase(autoIncrement) ? "identity" : ""));
                column.put("columnKey", primary ? "PRI" : "");
                column.put("comment", comment);
                column.put("position", Integer.valueOf(position));
                column.put("autoIncrement", Boolean.valueOf("YES".equalsIgnoreCase(autoIncrement)));
                list.add(column);
            }
        } finally {
            closeQuietly(rs);
        }
        Map<String, Object> result = ok();
        result.put("columns", list);
        result.put("primaryKeys", new ArrayList<String>(primaryKeys));
        result.put("ref", qualifiedRef(scope.catalog, scope.schema, tableName));
        return result;
    }

    private Map<String, Object> tableMeta(String database, String table) throws SQLException {
        requireConnection();
        String tableName = table == null ? "" : table.trim();
        Scope scope = tableScope(database, tableName);
        String type = "TABLE";
        String[] stored = tableScopes.get(tableName);
        if (stored != null && stored.length > 3) {
            type = stored[3];
        }
        Map<String, Object> result = ok();
        result.put("name", tableName);
        result.put("type", type);
        result.put("isView", Boolean.valueOf("VIEW".equals(type)));
        result.put("catalog", scope.catalog);
        result.put("schema", scope.schema);
        result.put("ref", qualifiedRef(scope.catalog, scope.schema, tableName));
        return result;
    }

    private Map<String, Object> query(Map<String, Object> request) throws SQLException {
        requireConnection();
        String sql = str(request.get("sql"));
        if (sql.trim().isEmpty()) {
            throw new IllegalArgumentException("SQL 不能为空");
        }
        List<Object> params = asList(request.get("params"));
        int maxRows = (int) longValue(request.get("maxRows"), 0);
        PreparedStatement statement = null;
        try {
            statement = connection.prepareStatement(sql);
            if (maxRows > 0) {
                statement.setMaxRows(maxRows);
            }
            bindParams(statement, params);
            boolean hasResultSet = statement.execute();
            if (hasResultSet) {
                ResultSet rs = statement.getResultSet();
                try {
                    ResultSetMetaData meta = rs.getMetaData();
                    int count = meta.getColumnCount();
                    List<Object> columns = new ArrayList<Object>();
                    for (int index = 1; index <= count; index += 1) {
                        Map<String, Object> column = new LinkedHashMap<String, Object>();
                        column.put("name", meta.getColumnLabel(index));
                        column.put("columnType", meta.getColumnTypeName(index));
                        columns.add(column);
                    }
                    List<Object> rows = new ArrayList<Object>();
                    while (rs.next()) {
                        List<Object> row = new ArrayList<Object>(count);
                        for (int index = 1; index <= count; index += 1) {
                            row.add(toJsonValue(rs.getObject(index)));
                        }
                        rows.add(row);
                    }
                    Map<String, Object> result = ok();
                    result.put("columns", columns);
                    result.put("rows", rows);
                    return result;
                } finally {
                    closeQuietly(rs);
                }
            }
            int updateCount = statement.getUpdateCount();
            if (updateCount < 0) {
                updateCount = 0;
            }
            Map<String, Object> result = ok();
            result.put("updateCount", Integer.valueOf(updateCount));
            return result;
        } finally {
            closeQuietly(statement);
        }
    }

    private void bindParams(PreparedStatement statement, List<Object> params) throws SQLException {
        for (int index = 0; index < params.size(); index += 1) {
            Object value = params.get(index);
            int position = index + 1;
            if (value == null) {
                try {
                    statement.setObject(position, null);
                } catch (SQLException nullTypeError) {
                    statement.setNull(position, Types.VARCHAR);
                }
            } else if (value instanceof Boolean) {
                statement.setBoolean(position, ((Boolean) value).booleanValue());
            } else if (value instanceof Long) {
                statement.setLong(position, ((Long) value).longValue());
            } else if (value instanceof Double) {
                statement.setDouble(position, ((Double) value).doubleValue());
            } else {
                statement.setString(position, String.valueOf(value));
            }
        }
    }

    private Scope resolveScope(String database) {
        String name = database == null ? "" : database.trim();
        Scope scope = new Scope(null, null);
        if (!name.isEmpty()) {
            if (catalogs.contains(name)) {
                scope.catalog = name;
                return scope;
            }
            if (rawSchemas.contains(name) || schemas.contains(name)) {
                scope.schema = name;
                return scope;
            }
        }
        if ("schema".equals(dbKind)) {
            if (!defaultSchema.isEmpty()) {
                scope.schema = defaultSchema;
            }
        } else if ("catalog".equals(dbKind)) {
            if (!defaultCatalog.isEmpty()) {
                scope.catalog = defaultCatalog;
            }
        }
        return scope;
    }

    private Scope tableScope(String database, String table) throws SQLException {
        String[] stored = tableScopes.get(table);
        if (stored != null) {
            return new Scope(stored[0], stored[1]);
        }
        Scope scope = resolveScope(database);
        ResultSet rs = null;
        try {
            rs = connection.getMetaData().getTables(scope.catalog, scope.schema, table, null);
            if (rs.next()) {
                return new Scope(rs.getString("TABLE_CAT"), rs.getString("TABLE_SCHEM"));
            }
        } finally {
            closeQuietly(rs);
        }
        return scope;
    }

    private String qualifiedRef(String catalog, String schema, String name) {
        if (schema != null && !schema.isEmpty()) {
            return quote(schema) + "." + quote(name);
        }
        if (catalog != null && !catalog.isEmpty() && "catalog".equals(dbKind)) {
            return quote(catalog) + "." + quote(name);
        }
        return quote(name);
    }

    private String quote(String identifier) {
        if (quoteString == null || quoteString.isEmpty()) {
            return identifier;
        }
        return quoteString + identifier.replace(quoteString, quoteString + quoteString) + quoteString;
    }

    private String decideKind(String product) {
        String name = product == null ? "" : product.toLowerCase(Locale.ROOT);
        if (name.contains("postgres") || name.contains("oracle") || name.contains("db2") || name.contains("h2")
                || name.contains("hsql")) {
            return "schema";
        }
        if (name.contains("mysql") || name.contains("mariadb") || name.contains("sql server")
                || name.contains("sqlserver")) {
            return "catalog";
        }
        if (!catalogs.isEmpty() && schemas.isEmpty()) {
            return "catalog";
        }
        if (!schemas.isEmpty()) {
            return "schema";
        }
        if (!catalogs.isEmpty()) {
            return "catalog";
        }
        return "default";
    }

    private List<String> displaySchemas() {
        List<String> result = new ArrayList<String>();
        for (String schema : rawSchemas) {
            String lower = schema.toLowerCase(Locale.ROOT);
            if ("information_schema".equals(lower) || "pg_catalog".equals(lower) || "pg_toast".equals(lower)
                    || "sys".equals(lower)) {
                continue;
            }
            result.add(schema);
        }
        return result;
    }

    private List<String> readStrings(ResultSet rs, String column) {
        List<String> values = new ArrayList<String>();
        if (rs == null) {
            return values;
        }
        try {
            while (rs.next()) {
                String value = rs.getString(column);
                if (value != null && !value.isEmpty()) {
                    values.add(value);
                }
            }
        } catch (SQLException ignored) {
            // 某些驱动不支持 getCatalogs/getSchemas，按空列表处理
        } finally {
            closeQuietly(rs);
        }
        return values;
    }

    private String safeCatalog() {
        try {
            String value = connection.getCatalog();
            return value == null ? "" : value;
        } catch (Throwable error) {
            return "";
        }
    }

    private String safeSchema() {
        try {
            String value = connection.getSchema();
            return value == null ? "" : value;
        } catch (Throwable error) {
            return "";
        }
    }

    private void requireConnection() throws SQLException {
        if (connection == null || connection.isClosed()) {
            throw new SQLException("JDBC 连接尚未建立或已关闭", "08003");
        }
    }

    private void closeQuietly() {
        if (connection != null) {
            try {
                connection.close();
            } catch (Throwable ignored) {
                // ignore
            }
            connection = null;
        }
    }

    private static void closeQuietly(AutoCloseable closeable) {
        if (closeable != null) {
            try {
                closeable.close();
            } catch (Throwable ignored) {
                // ignore
            }
        }
    }

    private static Object toJsonValue(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof byte[]) {
            return "[BINARY " + ((byte[]) value).length + " bytes]";
        }
        if (value instanceof Clob) {
            Clob clob = (Clob) value;
            try {
                long length = clob.length();
                if (length > 65536L) {
                    return clob.getSubString(1, 65536) + "…(truncated)";
                }
                return clob.getSubString(1, (int) length);
            } catch (SQLException error) {
                return "[CLOB]";
            }
        }
        if (value instanceof Blob) {
            try {
                return "[BINARY " + ((Blob) value).length() + " bytes]";
            } catch (SQLException error) {
                return "[BINARY]";
            }
        }
        if (value instanceof SQLXML) {
            try {
                return ((SQLXML) value).getString();
            } catch (SQLException error) {
                return "[XML]";
            }
        }
        if (value instanceof BigDecimal || value instanceof BigInteger) {
            return value.toString();
        }
        if (value instanceof Byte || value instanceof Short || value instanceof Integer || value instanceof Long) {
            return Long.valueOf(((Number) value).longValue());
        }
        if (value instanceof Float || value instanceof Double) {
            double number = ((Number) value).doubleValue();
            if (Double.isNaN(number) || Double.isInfinite(number)) {
                return Double.toString(number);
            }
            return Double.valueOf(number);
        }
        if (value instanceof Boolean) {
            return value;
        }
        if (value instanceof Array) {
            return String.valueOf(value);
        }
        if (value instanceof java.util.Date) {
            return value.toString();
        }
        return String.valueOf(value);
    }

    private static Map<String, Object> errorPayload(Throwable error) {
        Map<String, Object> payload = new LinkedHashMap<String, Object>();
        String message = error.getMessage();
        if (message == null || message.isEmpty()) {
            message = error.getClass().getSimpleName();
        }
        payload.put("message", message);
        if (error instanceof SQLException) {
            SQLException sqlError = (SQLException) error;
            payload.put("sqlState", sqlError.getSQLState());
            payload.put("code", Integer.valueOf(sqlError.getErrorCode()));
        }
        return payload;
    }

    private static Map<String, Object> ok() {
        return new LinkedHashMap<String, Object>();
    }

    private static String normalizeQuote(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            return "\"";
        }
        return raw;
    }

    private static String safeString(String value) {
        return value == null ? "" : value;
    }

    private static String str(Object value) {
        return value == null ? "" : String.valueOf(value);
    }

    private static boolean boolValue(Object value) {
        if (value instanceof Boolean) {
            return ((Boolean) value).booleanValue();
        }
        return "true".equalsIgnoreCase(str(value));
    }

    private static long longValue(Object value, long fallback) {
        if (value instanceof Number) {
            return ((Number) value).longValue();
        }
        try {
            return Long.parseLong(str(value));
        } catch (NumberFormatException error) {
            return fallback;
        }
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> asObject(Object value) {
        if (value instanceof Map) {
            return (Map<String, Object>) value;
        }
        return new LinkedHashMap<String, Object>();
    }

    @SuppressWarnings("unchecked")
    private static List<Object> asList(Object value) {
        if (value instanceof List) {
            return (List<Object>) value;
        }
        return new ArrayList<Object>();
    }

    private static final class Scope {
        private String catalog;
        private String schema;

        private Scope(String catalog, String schema) {
            this.catalog = catalog;
            this.schema = schema;
        }
    }

    // 极简 JSON 实现，仅覆盖行协议需要的语法
    private static final class Json {
        private final String text;
        private int pos;

        private Json(String text) {
            this.text = text;
        }

        private static Object parse(String text) {
            Json parser = new Json(text);
            parser.skipWhitespace();
            Object value = parser.readValue();
            parser.skipWhitespace();
            if (parser.pos < parser.text.length()) {
                throw new IllegalArgumentException("JSON 解析失败：存在多余字符");
            }
            return value;
        }

        private Object readValue() {
            if (pos >= text.length()) {
                throw new IllegalArgumentException("JSON 解析失败：内容不完整");
            }
            char ch = text.charAt(pos);
            if (ch == '{') {
                return readObject();
            }
            if (ch == '[') {
                return readArray();
            }
            if (ch == '"') {
                return readString();
            }
            if (ch == 't' || ch == 'f') {
                return readKeyword();
            }
            if (ch == 'n') {
                readLiteral("null");
                return null;
            }
            return readNumber();
        }

        private Map<String, Object> readObject() {
            Map<String, Object> result = new LinkedHashMap<String, Object>();
            pos += 1;
            skipWhitespace();
            if (peek() == '}') {
                pos += 1;
                return result;
            }
            while (true) {
                skipWhitespace();
                String key = readString();
                skipWhitespace();
                expect(':');
                skipWhitespace();
                result.put(key, readValue());
                skipWhitespace();
                char ch = next();
                if (ch == '}') {
                    return result;
                }
                if (ch != ',') {
                    throw new IllegalArgumentException("JSON 解析失败：对象缺少分隔符");
                }
            }
        }

        private List<Object> readArray() {
            List<Object> result = new ArrayList<Object>();
            pos += 1;
            skipWhitespace();
            if (peek() == ']') {
                pos += 1;
                return result;
            }
            while (true) {
                skipWhitespace();
                result.add(readValue());
                skipWhitespace();
                char ch = next();
                if (ch == ']') {
                    return result;
                }
                if (ch != ',') {
                    throw new IllegalArgumentException("JSON 解析失败：数组缺少分隔符");
                }
            }
        }

        private String readString() {
            expect('"');
            StringBuilder builder = new StringBuilder();
            while (true) {
                if (pos >= text.length()) {
                    throw new IllegalArgumentException("JSON 解析失败：字符串未结束");
                }
                char ch = text.charAt(pos);
                pos += 1;
                if (ch == '"') {
                    return builder.toString();
                }
                if (ch != '\\') {
                    builder.append(ch);
                    continue;
                }
                char escaped = next();
                switch (escaped) {
                    case '"':
                        builder.append('"');
                        break;
                    case '\\':
                        builder.append('\\');
                        break;
                    case '/':
                        builder.append('/');
                        break;
                    case 'b':
                        builder.append('\b');
                        break;
                    case 'f':
                        builder.append('\f');
                        break;
                    case 'n':
                        builder.append('\n');
                        break;
                    case 'r':
                        builder.append('\r');
                        break;
                    case 't':
                        builder.append('\t');
                        break;
                    case 'u':
                        if (pos + 4 > text.length()) {
                            throw new IllegalArgumentException("JSON 解析失败：Unicode 转义不完整");
                        }
                        String hex = text.substring(pos, pos + 4);
                        pos += 4;
                        builder.append((char) Integer.parseInt(hex, 16));
                        break;
                    default:
                        throw new IllegalArgumentException("JSON 解析失败：无效的转义字符");
                }
            }
        }

        private Object readKeyword() {
            if (text.startsWith("true", pos)) {
                pos += 4;
                return Boolean.TRUE;
            }
            if (text.startsWith("false", pos)) {
                pos += 5;
                return Boolean.FALSE;
            }
            throw new IllegalArgumentException("JSON 解析失败：无效的字面量");
        }

        private Number readNumber() {
            int start = pos;
            if (peek() == '-') {
                pos += 1;
            }
            while (pos < text.length() && Character.isDigit(text.charAt(pos))) {
                pos += 1;
            }
            boolean decimal = false;
            if (pos < text.length() && text.charAt(pos) == '.') {
                decimal = true;
                pos += 1;
                while (pos < text.length() && Character.isDigit(text.charAt(pos))) {
                    pos += 1;
                }
            }
            if (pos < text.length() && (text.charAt(pos) == 'e' || text.charAt(pos) == 'E')) {
                decimal = true;
                pos += 1;
                if (pos < text.length() && (text.charAt(pos) == '+' || text.charAt(pos) == '-')) {
                    pos += 1;
                }
                while (pos < text.length() && Character.isDigit(text.charAt(pos))) {
                    pos += 1;
                }
            }
            String token = text.substring(start, pos);
            if (token.isEmpty() || "-".equals(token)) {
                throw new IllegalArgumentException("JSON 解析失败：无效的数字");
            }
            if (decimal) {
                return Double.valueOf(token);
            }
            try {
                return Long.valueOf(token);
            } catch (NumberFormatException error) {
                return Double.valueOf(token);
            }
        }

        private void readLiteral(String literal) {
            if (!text.startsWith(literal, pos)) {
                throw new IllegalArgumentException("JSON 解析失败：无效的字面量");
            }
            pos += literal.length();
        }

        private void expect(char expected) {
            char ch = next();
            if (ch != expected) {
                throw new IllegalArgumentException("JSON 解析失败：期望 '" + expected + "'");
            }
        }

        private char peek() {
            if (pos >= text.length()) {
                return '\0';
            }
            return text.charAt(pos);
        }

        private char next() {
            if (pos >= text.length()) {
                throw new IllegalArgumentException("JSON 解析失败：内容不完整");
            }
            char ch = text.charAt(pos);
            pos += 1;
            return ch;
        }

        private void skipWhitespace() {
            while (pos < text.length() && Character.isWhitespace(text.charAt(pos))) {
                pos += 1;
            }
        }

        private static String stringify(Object value) {
            StringBuilder builder = new StringBuilder();
            writeValue(builder, value);
            return builder.toString();
        }

        @SuppressWarnings("unchecked")
        private static void writeValue(StringBuilder builder, Object value) {
            if (value == null) {
                builder.append("null");
                return;
            }
            if (value instanceof String) {
                writeString(builder, (String) value);
                return;
            }
            if (value instanceof Boolean) {
                builder.append(((Boolean) value).booleanValue() ? "true" : "false");
                return;
            }
            if (value instanceof Double || value instanceof Float) {
                double number = ((Number) value).doubleValue();
                if (Double.isNaN(number) || Double.isInfinite(number)) {
                    writeString(builder, Double.toString(number));
                } else {
                    builder.append(Double.toString(number));
                }
                return;
            }
            if (value instanceof Number) {
                builder.append(value.toString());
                return;
            }
            if (value instanceof Map) {
                builder.append('{');
                boolean first = true;
                for (Map.Entry<String, Object> entry : ((Map<String, Object>) value).entrySet()) {
                    if (!first) {
                        builder.append(',');
                    }
                    first = false;
                    writeString(builder, entry.getKey());
                    builder.append(':');
                    writeValue(builder, entry.getValue());
                }
                builder.append('}');
                return;
            }
            if (value instanceof Iterable) {
                builder.append('[');
                boolean first = true;
                for (Object item : (Iterable<Object>) value) {
                    if (!first) {
                        builder.append(',');
                    }
                    first = false;
                    writeValue(builder, item);
                }
                builder.append(']');
                return;
            }
            writeString(builder, String.valueOf(value));
        }

        private static void writeString(StringBuilder builder, String value) {
            builder.append('"');
            for (int index = 0; index < value.length(); index += 1) {
                char ch = value.charAt(index);
                switch (ch) {
                    case '"':
                        builder.append("\\\"");
                        break;
                    case '\\':
                        builder.append("\\\\");
                        break;
                    case '\b':
                        builder.append("\\b");
                        break;
                    case '\f':
                        builder.append("\\f");
                        break;
                    case '\n':
                        builder.append("\\n");
                        break;
                    case '\r':
                        builder.append("\\r");
                        break;
                    case '\t':
                        builder.append("\\t");
                        break;
                    default:
                        if (ch < 0x20) {
                            builder.append(String.format("\\u%04x", Integer.valueOf(ch)));
                        } else {
                            builder.append(ch);
                        }
                }
            }
            builder.append('"');
        }
    }
}
