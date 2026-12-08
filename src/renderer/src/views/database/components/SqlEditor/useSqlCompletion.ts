import { computed } from 'vue'
import { snippetCompletion } from '@codemirror/autocomplete'
import { t } from '@/i18n'

// 自动补全候选：SQL 代码片段、MySQL 函数、数据库名与表名（含列信息）
export function useSqlCompletion(props) {
  const customFunctions = [
    'NOW()',
    'CURDATE()',
    'CURTIME()',
    'DATE()',
    'YEAR()',
    'MONTH()',
    'DAY()',
    'HOUR()',
    'MINUTE()',
    'SECOND()',
    'DATEDIFF()',
    'TIMESTAMPDIFF()',
    'DATE_ADD()',
    'DATE_SUB()',
    'DATE_FORMAT()',
    'CONCAT()',
    'CONCAT_WS()',
    'SUBSTRING()',
    'LEFT()',
    'RIGHT()',
    'LENGTH()',
    'UPPER()',
    'LOWER()',
    'TRIM()',
    'REPLACE()',
    'CAST()',
    'CONVERT()',
    'COALESCE()',
    'IFNULL()',
    'NULLIF()',
    'GREATEST()',
    'LEAST()',
    'MD5()',
    'SHA1()',
    'RAND()',
    'UUID()',
    'ABS()',
    'CEIL()',
    'FLOOR()',
    'ROUND()',
    'MOD()',
    'SQRT()',
    'POWER()',
    'BIN()',
    'HEX()',
    'ASCII()',
    'LAST_INSERT_ID()',
    'VERSION()',
    'DATABASE()',
    'USER()',
    'CURRENT_USER()',
    'INET_ATON()',
    'INET_NTOA()',
    'ISNULL()',
    'FORMAT()',
    'SUBSTR()',
    'CHAR_LENGTH()',
    'INSTR()',
    'LOCATE()',
    'REVERSE()',
    'LPAD()',
    'RPAD()',
    'ELT()',
    'FIELD()',
    'INSERT()',
    'PI()',
    'SIN()',
    'COS()',
    'TAN()',
    'EXP()',
    'LOG()',
    'LOG10()'
  ]

  const SQL_SNIPPETS = [
    snippetCompletion('SELECT ${columns}\nFROM ${table}\nWHERE ${condition};', {
      get label() {
        return t('SELECT 查询')
      },
      type: 'keyword',
      get detail() {
        return t('代码片段')
      },
      boost: 85
    }),
    snippetCompletion('SELECT ${columns}, COUNT(*) AS total\nFROM ${table}\nGROUP BY ${columns};', {
      get label() {
        return t('SELECT COUNT 统计')
      },
      type: 'keyword',
      get detail() {
        return t('代码片段')
      },
      boost: 82
    }),
    snippetCompletion('INSERT INTO ${table} (${columns})\nVALUES (${values});', {
      get label() {
        return t('INSERT 插入')
      },
      type: 'keyword',
      get detail() {
        return t('代码片段')
      },
      boost: 85
    }),
    snippetCompletion(
      'INSERT INTO ${table} (${columns})\nVALUES (${values})\nON DUPLICATE KEY UPDATE ${column} = ${value};',
      {
        label: 'INSERT ON DUPLICATE',
        type: 'keyword',
        get detail() {
          return t('代码片段')
        },
        boost: 80
      }
    ),
    snippetCompletion('UPDATE ${table}\nSET ${column} = ${value}\nWHERE ${condition};', {
      get label() {
        return t('UPDATE 更新')
      },
      type: 'keyword',
      get detail() {
        return t('代码片段')
      },
      boost: 85
    }),
    snippetCompletion('DELETE FROM ${table}\nWHERE ${condition};', {
      get label() {
        return t('DELETE 删除')
      },
      type: 'keyword',
      get detail() {
        return t('代码片段')
      },
      boost: 85
    }),
    snippetCompletion('JOIN ${table} ON ${condition}', {
      get label() {
        return t('JOIN 联表')
      },
      type: 'keyword',
      get detail() {
        return t('代码片段')
      },
      boost: 72
    }),
    snippetCompletion('LEFT JOIN ${table} ON ${condition}', {
      get label() {
        return t('LEFT JOIN 左连接')
      },
      type: 'keyword',
      get detail() {
        return t('代码片段')
      },
      boost: 72
    }),
    snippetCompletion('GROUP BY ${columns}', {
      get label() {
        return t('GROUP BY 分组')
      },
      type: 'keyword',
      get detail() {
        return t('代码片段')
      },
      boost: 70
    }),
    snippetCompletion('ORDER BY ${columns} ${direction}', {
      get label() {
        return t('ORDER BY 排序')
      },
      type: 'keyword',
      get detail() {
        return t('代码片段')
      },
      boost: 70
    }),
    snippetCompletion('LIMIT ${count} OFFSET ${offset}', {
      get label() {
        return t('LIMIT 分页')
      },
      type: 'keyword',
      get detail() {
        return t('代码片段')
      },
      boost: 70
    }),
    snippetCompletion('CASE\n  WHEN ${condition} THEN ${result}\n  ELSE ${result}\nEND', {
      get label() {
        return t('CASE WHEN 条件')
      },
      type: 'keyword',
      get detail() {
        return t('代码片段')
      },
      boost: 70
    }),
    snippetCompletion('WITH ${name} AS (\n  ${query}\n)\nSELECT *\nFROM ${name};', {
      get label() {
        return t('WITH CTE 公共表')
      },
      type: 'keyword',
      get detail() {
        return t('代码片段')
      },
      boost: 70
    }),
    snippetCompletion('CREATE TABLE ${table} (\n  ${column} ${type}\n);', {
      get label() {
        return t('CREATE TABLE 建表')
      },
      type: 'keyword',
      get detail() {
        return t('代码片段')
      },
      boost: 65
    }),
    snippetCompletion('ALTER TABLE ${table}\n  ADD COLUMN ${column} ${type};', {
      get label() {
        return t('ALTER TABLE 改表')
      },
      type: 'keyword',
      get detail() {
        return t('代码片段')
      },
      boost: 65
    })
  ]

  function schemaColumns(tableName) {
    const entry = props.schema?.[tableName]
    if (!entry) return []
    const list = Array.isArray(entry) ? entry : entry.children
    if (!Array.isArray(list)) return []
    return list.map((column) => (typeof column === 'string' ? column : column.label)).filter(Boolean)
  }

  function tableInfo(tableName) {
    const columns = schemaColumns(tableName)
    if (columns.length === 0) return undefined
    return t('{p0} 列：{p1}{p2}', {
      p0: columns.length,
      p1: columns.slice(0, 8).join(', '),
      p2: columns.length > 8 ? ' …' : ''
    })
  }

  const completionOptions = computed(() => [
    ...SQL_SNIPPETS,
    ...customFunctions.map((name) => ({
      label: name.replace('()', ''),
      type: 'function',
      get detail() {
        return t('MySQL 函数')
      },
      boost: 75
    })),
    ...props.databases.map((name) => ({
      label: name,
      type: 'constant',
      get detail() {
        return t('数据库')
      },
      boost: 68
    })),
    ...props.tables.map((name) => ({
      label: name,
      type: 'class',
      get detail() {
        return t('表')
      },
      info: tableInfo(name),
      boost: 60
    }))
  ])

  const myCompletions = (context) => {
    const word = context.matchBefore(/[\w$]*/)
    if (!word || (word.from === word.to && !context.explicit)) return null

    // 表名/别名限定符之后交给 SQL 方言做列补全，避免自定义项挤掉列
    const before = context.state.sliceDoc(Math.max(0, word.from - 64), word.from)
    if (/(?:[\w$]+|`[^`]+`|"[^"]+"|\[[^\]]+\])\.$/.test(before)) return null

    return {
      from: word.from,
      options: completionOptions.value,
      validFor: /^[\w$]*$/
    }
  }

  return {
    customFunctions,
    SQL_SNIPPETS,
    schemaColumns,
    tableInfo,
    completionOptions,
    myCompletions
  }
}
