import { describe, it, expect, vi } from 'vitest'
import cronHandler from '../src/main/skills/builtin/cron/handler'
import timestampHandler from '../src/main/skills/builtin/timestamp/handler'
import passwordHandler from '../src/main/skills/builtin/password/handler'
import toolboxHandler from '../src/main/skills/builtin/toolbox/handler'
import sqlScriptHandler from '../src/main/skills/builtin/sql-script/handler'
import dbQueryHandler from '../src/main/skills/builtin/db-query/handler'
import dbSchemaHandler from '../src/main/skills/builtin/db-schema/handler'

const log = { debug: vi.fn(), warn: vi.fn() }

function createDatabase(overrides = {}) {
  return {
    isConnectionActive: vi.fn(() => true),
    executeQuery: vi.fn(async () => ({ success: true, rows: [], fields: [], rowCount: 0, duration: 1 })),
    queryDatabases: vi.fn(async () => ({ success: true, databases: [] })),
    queryTables: vi.fn(async () => ({ success: true, tables: [] })),
    getTableStructure: vi.fn(async () => ({ success: true, fields: [] })),
    getTableMeta: vi.fn(async () => ({ success: true, indexes: [] })),
    getObjectDefinition: vi.fn(async () => ({ success: true, ddl: '' })),
    ...overrides
  }
}

describe('cron skill', () => {
  it('maps weekly day names to cron numbers', () => {
    const result = cronHandler({ frequency: 'weekly', hour: 9, minute: 30, day_of_week: 'FRI' })
    expect(result.success).toBe(true)
    expect(result.metadata.cron_expression).toBe('30 9 * * 5')
  })

  it('defaults weekly to Monday', () => {
    const result = cronHandler({ frequency: 'weekly' })
    expect(result.metadata.cron_expression).toBe('0 0 * * 1')
  })

  it('uses a raw expression in custom mode', () => {
    const result = cronHandler({ frequency: 'custom', expression: '*/5 * * * *' })
    expect(result.success).toBe(true)
    expect(result.metadata.cron_expression).toBe('*/5 * * * *')
  })

  it('builds a custom expression from parts without a day of month', () => {
    const result = cronHandler({ frequency: 'custom', minute: 15, hour: 2 })
    expect(result.metadata.cron_expression).toBe('15 2 * * *')
  })

  it('rejects invalid ranges, weekdays and expressions', () => {
    expect(cronHandler({ frequency: 'daily', hour: 24 }).success).toBe(false)
    expect(cronHandler({ frequency: 'weekly', day_of_week: 'FUNDAY' }).success).toBe(false)
    expect(cronHandler({ frequency: 'custom', expression: '* * *' }).success).toBe(false)
    expect(cronHandler({ frequency: 'custom', expression: '@daily' }).success).toBe(false)
  })
})

describe('timestamp skill', () => {
  it('handles the epoch in seconds', () => {
    const result = timestampHandler({ timestamp: 0, timezone: 'UTC' })
    expect(result.success).toBe(true)
    expect(result.metadata.unit).toBe('秒')
    expect(result.metadata.iso).toBe('1970-01-01T00:00:00.000Z')
    expect(result.metadata.time).toBe('00:00:00')
  })

  it('detects millisecond timestamps', () => {
    const result = timestampHandler({ timestamp: 1704067200000, timezone: 'UTC' })
    expect(result.metadata.unit).toBe('毫秒')
    expect(result.metadata.iso).toBe('2024-01-01T00:00:00.000Z')
  })

  it('applies the requested timezone', () => {
    const result = timestampHandler({ timestamp: 0, timezone: 'Asia/Shanghai' })
    expect(result.metadata.time).toBe('08:00:00')
  })

  it('converts date strings to seconds and milliseconds', () => {
    const expectedMs = new Date('2024-01-01T00:00:00').getTime()
    const result = timestampHandler({ date_string: '2024-01-01' })
    expect(result.metadata.timestamp_seconds).toBe(Math.floor(expectedMs / 1000))
    expect(result.metadata.timestamp_milliseconds).toBe(expectedMs)
  })

  it('rejects invalid input', () => {
    expect(timestampHandler({ timestamp: 'abc' }).success).toBe(false)
    expect(timestampHandler({ timestamp: 0, timezone: 'Mars/Olympus' }).success).toBe(false)
    expect(timestampHandler({ date_string: 'not-a-date' }).success).toBe(false)
    expect(timestampHandler({}).success).toBe(false)
  })
})

describe('password skill', () => {
  it('returns the requested length with every active character set', () => {
    const result = passwordHandler({ length: 32 })
    expect(result.success).toBe(true)
    expect(result.content).toHaveLength(32)
    expect(result.content).toMatch(/[A-Z]/)
    expect(result.content).toMatch(/[a-z]/)
    expect(result.content).toMatch(/[0-9]/)
    expect(result.content).toMatch(/[!@#$%^&*()_+\-=[\]{}|;:,.<>?]/)
  })

  it('respects disabled character sets', () => {
    const result = passwordHandler({
      length: 20,
      include_uppercase: false,
      include_symbols: false
    })
    expect(result.content).toMatch(/^[a-z0-9]+$/)
  })

  it('rejects impossible or invalid lengths', () => {
    expect(passwordHandler({ length: 0 }).success).toBe(false)
    expect(passwordHandler({ length: 129 }).success).toBe(false)
    expect(passwordHandler({ length: 2.5 }).success).toBe(false)
    expect(passwordHandler({ length: 2 }).success).toBe(false)
    expect(
      passwordHandler({
        length: 4,
        include_uppercase: false,
        include_lowercase: false,
        include_numbers: false,
        include_symbols: false
      }).success
    ).toBe(false)
  })
})

describe('toolbox json and yaml actions', () => {
  it('supports zero indentation', async () => {
    const result: any = await toolboxHandler({ action: 'json', json_string: '{ "a": 1 }', indent: 2 })
    expect(result.content).toBe('{\n  "a": 1\n}')

    const compact = await toolboxHandler({ action: 'json', json_string: '{ "a": 1 }', indent: 0 })
    expect(compact.success).toBe(true)
    expect(compact.content).toBe('{"a":1}')
    expect(compact.metadata.indent).toBe(0)
  })

  it('rejects invalid JSON and out-of-range indentation', async () => {
    expect((await toolboxHandler({ action: 'json', json_string: '{' })).success).toBe(false)
    expect((await toolboxHandler({ action: 'json', json_string: '{}', indent: 11 })).success).toBe(false)
    expect((await toolboxHandler({ action: 'json', json_string: '' })).success).toBe(false)
  })

  it('validates YAML and reports the error position', async () => {
    const valid = await toolboxHandler({ action: 'yaml', yaml_string: 'a: 1\nb:\n  - x\n' })
    expect(valid.success).toBe(true)
    expect(valid.metadata.valid).toBe(true)

    const invalid = await toolboxHandler({ action: 'yaml', yaml_string: 'a: [1, 2\nb: 3' })
    expect(invalid.success).toBe(true)
    expect(invalid.metadata.valid).toBe(false)
    expect(invalid.metadata.errors[0].line).toBeGreaterThan(0)
  })

  it('requires a non-empty YAML string', async () => {
    expect((await toolboxHandler({ action: 'yaml', yaml_string: '   ' })).success).toBe(false)
  })
})

describe('toolbox template action', () => {
  const emailTemplate = {
    id: 'tpl_mail_1',
    name: '周报邮件',
    subject: '本周数据汇总',
    format: 'html',
    body: '<p>{{name}} 你好</p>',
    to: ['team@example.com'],
    cc: []
  }
  const context = () => ({
    sqlTemplatesList: vi.fn(async () => []),
    emailTemplatesList: vi.fn(async ({ query } = {}) => {
      const haystack = `${emailTemplate.name} ${emailTemplate.subject} ${emailTemplate.body}`
      return query && !haystack.includes(query) ? [] : [emailTemplate]
    }),
    emailTemplateGet: vi.fn(async (id) => (id === emailTemplate.id ? emailTemplate : null))
  })

  it('lists email templates alongside builtin templates', async () => {
    const result: any = await toolboxHandler({ action: 'template', query: '邮件' }, context())
    expect(result.success).toBe(true)
    expect(result.content).toContain('邮件模板 1')
    expect(result.content).toContain('[邮件模板]')
    expect(result.content).toContain('tpl_mail_1')
    expect(result.metadata.emailCount).toBe(1)
    expect(result.metadata.count).toBe(2)
  })

  it('returns email template detail by id', async () => {
    const result: any = await toolboxHandler({ action: 'template', template_id: 'tpl_mail_1' }, context())
    expect(result.success).toBe(true)
    expect(result.content).toBe('<p>{{name}} 你好</p>')
    expect(result.metadata.source).toBe('email')
    expect(result.metadata.to).toEqual(['team@example.com'])
    expect(result.metadata.format).toBe('html')
  })

  it('reports unknown ids and tolerates a missing email store', async () => {
    expect((await toolboxHandler({ action: 'template', template_id: 'nope' }, context())).success).toBe(false)
    const legacy = await toolboxHandler({ action: 'template', query: '周报' }, {})
    expect(legacy.success).toBe(true)
    expect(legacy.metadata.emailCount).toBe(0)
  })
})

describe('sql-script skill', () => {
  const baseContext = (overrides = {}) => ({
    log,
    generateSQLFile: vi.fn(async () => ({
      success: true,
      filename: '001_add_users.sql',
      filePath: '/tmp/a/001_add_users.sql',
      targetPath: '/tmp/a'
    })),
    executeDictionarySql: vi.fn(async () => ({
      success: true,
      message: '字典已生成',
      filename: 'dict.sql',
      file_path: '/tmp/dict.sql',
      translations: { 状态: 'STATUS' },
      sql_content: 'INSERT INTO t_dictionary'
    })),
    executeFunctionGroupSql: vi.fn(async () => ({
      success: true,
      message: '权限组已生成',
      filename: 'group.sql',
      file_path: '/tmp/group.sql',
      translations: { 用户管理: 'UserManage' },
      sql_content: 'INSERT INTO t_function'
    })),
    getConfig: vi.fn(() => ({
      sql_generator: {
        databases: ['order_db'],
        script_types: [{ name: 'DDL', description: '结构变更' }],
        developer: { ch_name: '张三', en_name: 'zhangsan' }
      }
    })),
    ...overrides
  })

  it('routes script generation through generateSQLFile', async () => {
    const context = baseContext()
    const result: any = await sqlScriptHandler(
      {
        action: 'script',
        database: 'order_db',
        operate_type: 'PUBLISH',
        script_type: 'DDL',
        dir_name: 'add-users',
        usage: '添加用户表'
      },
      context
    )

    expect(result.success).toBe(true)
    expect(result.metadata.action).toBe('script')
    expect(context.generateSQLFile).toHaveBeenCalledWith({
      database: 'order_db',
      operateType: 'PUBLISH',
      scriptType: 'DDL',
      dirName: 'add-users',
      usage: '添加用户表'
    })
  })

  it('routes dictionary batches and function groups', async () => {
    const context = baseContext()
    const batch = await sqlScriptHandler(
      { action: 'dictionary', dict_list: [{ dict_name: '状态', dict_values: [{ name: '启用', sort: 1, status: 1 }] }] },
      context
    )
    expect(batch.success).toBe(true)
    expect(batch.metadata.action).toBe('dictionary')

    const group = await sqlScriptHandler({ action: 'function_group', function_groups: [] }, context)
    expect(group.success).toBe(true)
    expect(group.metadata.action).toBe('function_group')
  })

  it('rejects unknown actions and missing dictionary arguments', async () => {
    const context = baseContext()
    const unknown = await sqlScriptHandler({ action: 'drop' }, context)
    expect(unknown.success).toBe(false)

    const missing = await sqlScriptHandler({ action: 'dictionary' }, context)
    expect(missing.success).toBe(false)
    expect(missing.error).toContain('dict_list')

    const config = await sqlScriptHandler({ action: 'config' }, context)
    expect(config.success).toBe(true)
    expect(config.metadata.action).toBe('config')
  })
})

describe('db-query skill', () => {
  it('blocks writes, stacked statements and dangerous functions', async () => {
    const database = createDatabase()
    const context = { log, database }
    const base = { action: 'execute', connection_name: 'main' }

    await expect(dbQueryHandler({ ...base, sql: 'DELETE FROM users' }, context)).resolves.toMatchObject({
      success: false
    })
    await expect(dbQueryHandler({ ...base, sql: 'SELECT 1; DROP TABLE users' }, context)).resolves.toMatchObject({
      success: false
    })
    await expect(
      dbQueryHandler({ ...base, sql: 'SELECT * FROM users INTO OUTFILE "/tmp/x"' }, context)
    ).resolves.toMatchObject({ success: false })
    await expect(dbQueryHandler({ ...base, sql: 'SELECT LOAD_FILE("/etc/passwd")' }, context)).resolves.toMatchObject({
      success: false
    })
    await expect(dbQueryHandler({ ...base, sql: 'SELECT SLEEP(10)' }, context)).resolves.toMatchObject({
      success: false
    })
    expect(database.executeQuery).not.toHaveBeenCalled()
  })

  it('allows semicolons and keywords inside string literals', async () => {
    const database = createDatabase({
      executeQuery: vi.fn(async () => ({
        success: true,
        rows: [{ label: 'a;b' }],
        fields: [{ name: 'label', type: 'VAR_STRING' }],
        rowCount: 1,
        duration: 2
      }))
    })

    const result: any = await dbQueryHandler(
      {
        action: 'execute',
        connection_name: 'main',
        sql: "SELECT 'a;b' AS label -- DELETE all rows"
      },
      { log, database }
    )

    expect(result.success).toBe(true)
    expect(database.executeQuery).toHaveBeenCalledWith(
      'main',
      "SELECT 'a;b' AS label -- DELETE all rows",
      [],
      expect.objectContaining({ limit: 100, autoLimit: true })
    )
  })

  it('clamps the row limit and truncates large results', async () => {
    const rows = Array.from({ length: 80 }, (_, index) => ({ id: index }))
    const database = createDatabase({
      executeQuery: vi.fn(async () => ({
        success: true,
        rows,
        fields: [{ name: 'id', type: 'LONG' }],
        rowCount: rows.length,
        duration: 5
      }))
    })

    const result: any = await dbQueryHandler(
      { action: 'execute', connection_name: 'main', sql: 'SELECT id FROM big', limit: 9999 },
      { log, database }
    )

    expect(result.success).toBe(true)
    expect(database.executeQuery.mock.calls[0][3].limit).toBe(200)
    expect(result.metadata.limit).toBe(200)
    expect(result.metadata.rows).toHaveLength(50)
    expect(result.metadata.truncated).toBe(true)
    expect(result.content).toContain('还有 60 条记录未显示')
  })

  it('rejects inactive connections', async () => {
    const database = createDatabase({ isConnectionActive: vi.fn(() => false) })
    const result: any = await dbQueryHandler({ action: 'list_tables', connection_name: 'main' }, { log, database })
    expect(result.success).toBe(false)
    expect(result.error).toContain('未激活')
  })
})

describe('db-schema skill', () => {
  it('maps table structure fields and uses the requested database', async () => {
    const database = createDatabase({
      getTableStructure: vi.fn(async () => ({
        success: true,
        fields: [
          {
            name: 'id',
            dataType: 'bigint',
            columnType: 'bigint(20)',
            nullable: false,
            columnKey: 'PRI',
            defaultValue: null,
            extra: 'auto_increment',
            comment: '主键'
          },
          {
            name: 'title',
            dataType: 'varchar',
            columnType: 'varchar(100)',
            nullable: true,
            columnKey: '',
            defaultValue: '',
            extra: '',
            comment: ''
          }
        ]
      }))
    })

    const result: any = await dbSchemaHandler(
      { action: 'describe', connection_name: 'main', database: 'demo', table_name: 'article' },
      { log, database }
    )

    expect(result.success).toBe(true)
    expect(database.getTableStructure).toHaveBeenCalledWith('main', 'demo', 'article')
    expect(database.executeQuery).not.toHaveBeenCalled()
    expect(result.content).toContain('| id | bigint(20) | NO | PRI |  | auto_increment | 主键 |')
    expect(result.content).toContain('| title | varchar(100) | YES |  |  |  |  |')
  })

  it('falls back to SELECT DATABASE() when no database is given', async () => {
    const database = createDatabase({
      executeQuery: vi.fn(async () => ({ success: true, rows: [{ db: 'fallback_db' }] })),
      getTableStructure: vi.fn(async () => ({
        success: true,
        fields: [{ name: 'id', columnType: 'int', nullable: false }]
      }))
    })

    const result: any = await dbSchemaHandler(
      { action: 'describe', connection_name: 'main', table_name: 'user' },
      { log, database }
    )

    expect(result.success).toBe(true)
    expect(database.executeQuery).toHaveBeenCalledWith('main', 'SELECT DATABASE() AS db', [], { autoLimit: false })
    expect(database.getTableStructure).toHaveBeenCalledWith('main', 'fallback_db', 'user')
  })

  it('reads the create statement through the object definition service', async () => {
    const database = createDatabase({
      getObjectDefinition: vi.fn(async () => ({ success: true, ddl: 'CREATE TABLE `a``b` (id int)' }))
    })

    const result: any = await dbSchemaHandler(
      {
        action: 'show_create',
        connection_name: 'main',
        database: 'demo',
        table_name: 'a`b'
      },
      { log, database }
    )

    expect(result.success).toBe(true)
    expect(result.metadata.create_sql).toBe('CREATE TABLE `a``b` (id int)')
    expect(database.getObjectDefinition).toHaveBeenCalledWith('main', 'demo', 'table', 'a`b')
  })

  it('quotes identifiers when reading MySQL column details', async () => {
    const database = createDatabase({
      executeQuery: vi.fn(async () => ({
        success: true,
        rows: [{ Field: 'id', Type: 'int', Null: 'NO', Key: 'PRI', Default: null, Extra: '', Privileges: 'select' }]
      }))
    })

    const result: any = await dbSchemaHandler(
      {
        action: 'show_columns',
        connection_name: 'main',
        database: 'demo',
        table_name: 'a`b'
      },
      { log, database }
    )

    expect(result.success).toBe(true)
    expect(database.executeQuery.mock.calls[0][1]).toBe('SHOW FULL COLUMNS FROM `demo`.`a``b`')
  })

  it('resolves the engine and skips MySQL-only lookups for PostgreSQL', async () => {
    const database = createDatabase({
      getConnectionEngine: vi.fn(() => 'postgres'),
      getTableStructure: vi.fn(async () => ({
        success: true,
        fields: [
          {
            name: 'id',
            columnType: 'integer',
            nullable: false,
            columnKey: 'PRI',
            defaultValue: null,
            extra: '',
            comment: ''
          }
        ]
      })),
      getTableMeta: vi.fn(async () => ({
        success: true,
        indexes: [{ name: 'PRIMARY', unique: true, primary: true, columns: ['id'] }]
      }))
    })

    const describe = await dbSchemaHandler(
      { action: 'describe', connection_name: 'main', table_name: 'user' },
      { log, database }
    )
    expect(describe.success).toBe(true)
    expect(describe.metadata.engine).toBe('postgres')
    expect(database.executeQuery).not.toHaveBeenCalled()
    expect(database.getTableStructure).toHaveBeenCalledWith('main', '', 'user')

    const columns = await dbSchemaHandler(
      { action: 'show_columns', connection_name: 'main', table_name: 'user' },
      { log, database }
    )
    expect(columns.success).toBe(true)
    expect(columns.content).toContain('| id | integer | NO | PRI |')

    const indexes = await dbSchemaHandler(
      { action: 'show_indexes', connection_name: 'main', table_name: 'user' },
      { log, database }
    )
    expect(indexes.success).toBe(true)
    expect(indexes.content).toContain('类型: PRIMARY')
    expect(database.getTableMeta).toHaveBeenCalledWith('main', '', 'user')
  })

  it('reports missing default database and empty structures', async () => {
    const noDb = createDatabase({
      executeQuery: vi.fn(async () => ({ success: true, rows: [{ db: null }] }))
    })
    const first = await dbSchemaHandler(
      { action: 'describe', connection_name: 'main', table_name: 'user' },
      { log, database: noDb }
    )
    expect(first.success).toBe(false)

    const empty = createDatabase()
    const second = await dbSchemaHandler(
      { action: 'describe', connection_name: 'main', database: 'demo', table_name: 'missing' },
      { log, database: empty }
    )
    expect(second.success).toBe(false)
    expect(second.error).toContain('不存在')
  })
})
