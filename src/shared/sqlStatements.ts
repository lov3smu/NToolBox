const ROUTINE_TYPES = new Set(['procedure', 'function', 'trigger', 'event'])
const OBJECT_TYPES = [
  'procedure',
  'function',
  'trigger',
  'event',
  'table',
  'view',
  'database',
  'schema',
  'index',
  'user',
  'role',
  'tablespace',
  'server'
]
const STATEMENT_END_FOLLOWERS = new Set(['IF', 'LOOP', 'WHILE', 'REPEAT'])

function stripLeadingComments(sql) {
  return sql.replace(/^(?:\s+|--[^\n]*(?:\n|$)|#[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)+/, '')
}

export function isRoutineDdl(sql) {
  const head = stripLeadingComments(String(sql || ''))
  if (!/^create\b/i.test(head)) return false
  const match = head.match(new RegExp(`\\b(?:${OBJECT_TYPES.join('|')})\\b`, 'i'))
  return !!match && ROUTINE_TYPES.has(match[0].toLowerCase())
}

function isWordStart(char) {
  return /[A-Za-z_]/.test(char)
}

function isWordChar(char) {
  return /[A-Za-z0-9_]/.test(char)
}

export function stripSqlComments(sql) {
  const text = String(sql || '')
  let result = ''
  let i = 0
  while (i < text.length) {
    const char = text[i]
    const next = text[i + 1]
    if (char === '-' && next === '-') {
      const newline = text.indexOf('\n', i + 2)
      i = newline === -1 ? text.length : newline
      continue
    }
    if (char === '#') {
      const newline = text.indexOf('\n', i + 1)
      i = newline === -1 ? text.length : newline
      continue
    }
    if (char === '/' && next === '*') {
      const close = text.indexOf('*/', i + 2)
      i = close === -1 ? text.length : close + 2
      result += ' '
      continue
    }
    if (char === "'" || char === '"' || char === '`') {
      const quote = char
      result += char
      i++
      while (i < text.length) {
        const current = text[i]
        result += current
        if (current === '\\' && i + 1 < text.length) {
          result += text[i + 1]
          i += 2
          continue
        }
        if (current === quote) {
          if (text[i + 1] === quote) {
            result += text[i + 1]
            i += 2
            continue
          }
          i++
          break
        }
        i++
      }
      continue
    }
    result += char
    i++
  }
  return result
}

/**
 * Splits SQL into statements, honoring strings, comments, `DELIMITER`
 * directives and `BEGIN ... END` bodies of routine DDL (CREATE PROCEDURE /
 * FUNCTION / TRIGGER / EVENT) so a whole routine is one statement.
 */
export function splitSqlStatementRanges(sql) {
  const text = typeof sql === 'string' ? sql : ''
  const ranges: any[] = []
  let delimiter = ';'
  let start = 0
  let routine = false
  let depth = 0
  let i = 0

  const emit = (textEnd, rangeEnd) => {
    let from = start
    while (from < textEnd && /\s/.test(text[from])) from++
    let to = textEnd
    while (to > from && /\s/.test(text[to - 1])) to--
    if (to > from && stripSqlComments(text.slice(from, to)).trim()) {
      ranges.push({ from, to: rangeEnd, text: text.slice(from, to) })
    }
  }

  const skipStatementStart = () => {
    let advanced = true
    while (advanced) {
      advanced = false
      while (i < text.length && /\s/.test(text[i])) i++
      const newline = text.indexOf('\n', i)
      const lineEnd = newline === -1 ? text.length : newline
      const directive = /^delimiter\s+(\S+)\s*$/i.exec(text.slice(i, lineEnd))
      if (directive) {
        delimiter = directive[1]
        i = newline === -1 ? text.length : newline + 1
        start = i
        advanced = true
      }
    }
    routine = i < text.length && isRoutineDdl(text.slice(i))
    depth = 0
  }

  skipStatementStart()

  while (i < text.length) {
    const char = text[i]
    const next = text[i + 1]

    if (char === '-' && next === '-') {
      const newline = text.indexOf('\n', i + 2)
      i = newline === -1 ? text.length : newline + 1
      continue
    }
    if (char === '#') {
      const newline = text.indexOf('\n', i + 1)
      i = newline === -1 ? text.length : newline + 1
      continue
    }
    if (char === '/' && next === '*') {
      const close = text.indexOf('*/', i + 2)
      i = close === -1 ? text.length : close + 2
      continue
    }
    if (char === "'" || char === '"' || char === '`') {
      const quote = char
      i++
      while (i < text.length) {
        const current = text[i]
        if (current === '\\') {
          i += 2
          continue
        }
        if (current === quote) {
          if (text[i + 1] === quote) {
            i += 2
            continue
          }
          i++
          break
        }
        i++
      }
      continue
    }
    if (routine && isWordStart(char)) {
      let wordEnd = i + 1
      while (wordEnd < text.length && isWordChar(text[wordEnd])) wordEnd++
      const word = text.slice(i, wordEnd).toUpperCase()
      if (word === 'BEGIN' || word === 'CASE') {
        depth++
      } else if (word === 'END') {
        let follower = wordEnd
        while (follower < text.length && /\s/.test(text[follower])) follower++
        let followerEnd = follower
        while (followerEnd < text.length && isWordChar(text[followerEnd])) {
          followerEnd++
        }
        const nextWord = text.slice(follower, followerEnd).toUpperCase()
        // END IF / LOOP / WHILE / REPEAT close constructs that were not counted;
        // CASE was counted above so END CASE (and a CASE expression's END) must close it.
        if (!STATEMENT_END_FOLLOWERS.has(nextWord)) depth = Math.max(0, depth - 1)
      }
      i = wordEnd
      continue
    }
    if (text.startsWith(delimiter, i) && (!routine || depth === 0)) {
      const rangeEnd = i + delimiter.length
      emit(i, rangeEnd)
      i = rangeEnd
      start = i
      skipStatementStart()
      continue
    }
    i++
  }

  emit(text.length, text.length)
  return ranges
}

export function splitSqlStatements(sql) {
  return splitSqlStatementRanges(sql).map((statement) => statement.text)
}

const READ_ONLY_STATEMENT_KEYWORDS = new Set([
  'select',
  'show',
  'describe',
  'desc',
  'explain',
  'with',
  'table',
  'values'
])
const READ_ONLY_STATEMENT_WRITE_PATTERN =
  /\b(?:insert|update|delete|merge|replace|create|alter|drop|truncate|rename|grant|revoke|call|execute|exec|do|copy|vacuum|analyze|into|outfile|dumpfile)\b/i
const LOCKING_SELECT_PATTERN = /\b(?:for\s+(?:update|share)|lock\s+in\s+share\s+mode|into\s+(?:outfile|dumpfile))\b/i

function skipQuotedSql(text, start) {
  const quote = text[start]
  let i = start + 1
  while (i < text.length) {
    const current = text[i]
    // 不把反斜杠当作转义：MySQL 反斜杠转义会被保守识别为语句边界，宁可拒绝查询，
    // 也避免在 PostgreSQL（standard_conforming_strings）下吞掉后续写语句。
    if (current === quote) {
      if (text[i + 1] === quote) {
        i += 2
        continue
      }
      return i + 1
    }
    i++
  }
  return text.length
}

function readDollarQuoteTag(text, start) {
  const match = /^\$[A-Za-z_][A-Za-z0-9_]*\$|^\$\$/.exec(text.slice(start))
  return match ? match[0] : ''
}

/**
 * 将字符串字面量、注释和美元引号内容替换为空格，保留换行与分号结构，
 * 供只读/写入判定使用，避免关键字出现在字符串中被误判。
 */
export function maskSqlForAnalysis(sql) {
  const text = String(sql || '')
  let result = ''
  let i = 0
  while (i < text.length) {
    const char = text[i]
    const next = text[i + 1]

    if ((char === '-' && next === '-') || char === '#') {
      while (i < text.length && text[i] !== '\n') {
        result += ' '
        i++
      }
      continue
    }

    if (char === '/' && next === '*') {
      const close = text.indexOf('*/', i + 2)
      const stop = close === -1 ? text.length : close + 2
      while (i < stop) {
        result += text[i] === '\n' ? '\n' : ' '
        i++
      }
      continue
    }

    if (char === '$') {
      const tag = readDollarQuoteTag(text, i)
      if (tag) {
        const close = text.indexOf(tag, i + tag.length)
        const stop = close === -1 ? text.length : close + tag.length
        while (i < stop) {
          result += text[i] === '\n' ? '\n' : ' '
          i++
        }
        continue
      }
    }

    if (char === "'" || char === '"' || char === '`') {
      result += char
      const end = skipQuotedSql(text, i)
      for (let position = i + 1; position < end; position++) {
        result += text[position] === '\n' ? '\n' : ' '
      }
      i = end
      continue
    }

    result += char
    i++
  }
  return result
}

/**
 * 将 SQL 中的字符串字面量替换为 '***'，用于错误响应/日志脱敏，避免明文密码外泄。
 */
export function redactSqlLiterals(sql) {
  const text = String(sql || '')
  let result = ''
  let i = 0
  while (i < text.length) {
    const char = text[i]
    if (char === "'" || char === '"' || char === '`') {
      const end = skipQuotedSql(text, i)
      result += `${char}***${char}`
      i = end
      continue
    }
    result += char
    i++
  }
  return result
}

/**
 * MySQL 可执行注释（/*! ... *\/）里的内容会真正执行，只读判定必须拒绝。
 */
export function containsExecutableComment(sql) {
  const text = String(sql || '')
  let i = 0
  while (i < text.length) {
    const char = text[i]
    const next = text[i + 1]
    if (char === "'" || char === '"' || char === '`') {
      i = skipQuotedSql(text, i)
      continue
    }
    if (char === '$') {
      const tag = readDollarQuoteTag(text, i)
      if (tag) {
        const close = text.indexOf(tag, i + tag.length)
        i = close === -1 ? text.length : close + tag.length
        continue
      }
    }
    if ((char === '-' && next === '-') || char === '#') {
      const newline = text.indexOf('\n', i + 1)
      i = newline === -1 ? text.length : newline
      continue
    }
    if (char === '/' && next === '*') {
      if (text[i + 2] === '!') return true
      const close = text.indexOf('*/', i + 2)
      i = close === -1 ? text.length : close + 2
      continue
    }
    i++
  }
  return false
}

function statementIsWrite(statement) {
  const masked = statement.trim()
  if (!masked) return false

  const keywordMatch = /^\(*\s*([A-Za-z]+)/.exec(masked)
  const firstKeyword = keywordMatch ? keywordMatch[1].toLowerCase() : ''

  if (!firstKeyword) return false
  if (!READ_ONLY_STATEMENT_KEYWORDS.has(firstKeyword)) return true

  if (firstKeyword === 'with' || firstKeyword === 'explain') {
    // EXPLAIN ANALYZE SELECT 只是读；但 EXPLAIN UPDATE / CTE 内 DML 仍按写处理
    if (firstKeyword === 'explain') {
      const rest = masked
        .replace(/^explain\b/i, ' ')
        .replace(/^\s*\([^)]*\)/, ' ')
        .replace(/^\s*analyze\b/i, ' ')
      if (READ_ONLY_STATEMENT_WRITE_PATTERN.test(rest)) return true
      if (LOCKING_SELECT_PATTERN.test(rest)) return true
      return false
    }
    return READ_ONLY_STATEMENT_WRITE_PATTERN.test(masked)
  }

  if (firstKeyword === 'select' || firstKeyword === 'table' || firstKeyword === 'values') {
    return LOCKING_SELECT_PATTERN.test(masked)
  }

  return false
}

/**
 * 判断一段 SQL（可含多条语句）是否包含写操作。未知/无法识别的语句按写处理。
 */
export function isWriteSqlStatement(sql) {
  if (containsExecutableComment(sql)) return true
  const masked = maskSqlForAnalysis(sql)
  return masked.split(';').some((statement) => statementIsWrite(statement))
}

export function isReadOnlySqlStatement(sql) {
  const masked = maskSqlForAnalysis(sql)
  if (!masked.trim()) return false
  return !isWriteSqlStatement(sql)
}
