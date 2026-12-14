import path from 'node:path'
import fs from 'node:fs'
import { isBinary } from './common.js'
import { displayPath } from './paths.js'

const SEARCH_MAX_DEPTH = 8
const SEARCH_MAX_SCAN = 5000
const SEARCH_MAX_CONTENT_SCAN = 300
const SEARCH_SKIP_DIRS = new Set(['.git', '.svn', '.hg', 'node_modules'])
const CONTENT_MATCH_MAX_BYTES = 1024 * 1024

function collectContentHits(text, term, maxHits = 3) {
  const lower = text.toLowerCase()
  const hits = []
  let index = 0
  while (hits.length < maxHits) {
    index = lower.indexOf(term, index)
    if (index === -1) break
    const lineStart = text.lastIndexOf('\n', index) + 1
    const lineBreak = text.indexOf('\n', index)
    const lineEnd = lineBreak === -1 ? text.length : lineBreak
    hits.push({
      line: text.slice(0, index).split('\n').length,
      snippet: text.slice(lineStart, lineEnd).trim().slice(0, 160)
    })
    index = lineEnd + 1
  }
  return hits
}

async function searchDirectory(target, pattern, contentMatch, limit) {
  const nameTerm = pattern ? pattern.toLowerCase() : ''
  const contentTerm = contentMatch ? contentMatch.toLowerCase() : ''
  const matches = []
  const stack = [{ dir: target, depth: 0 }]
  let scanned = 0
  let contentScanned = 0
  let truncated = false
  let contentScanTruncated = false

  while (stack.length > 0) {
    const { dir, depth } = stack.pop()
    let entries

    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }

    for (const entry of entries) {
      if (scanned >= SEARCH_MAX_SCAN) {
        truncated = true
        break
      }
      scanned += 1

      const fullPath = path.join(dir, entry.name)

      if (entry.isDirectory()) {
        if (!SEARCH_SKIP_DIRS.has(entry.name) && depth < SEARCH_MAX_DEPTH) {
          stack.push({ dir: fullPath, depth: depth + 1 })
        }
        continue
      }

      const nameMatched = Boolean(nameTerm) && entry.name.toLowerCase().includes(nameTerm)
      let contentMatched = false
      let contentHits = []

      if (!nameMatched && contentTerm) {
        if (contentScanned >= SEARCH_MAX_CONTENT_SCAN) {
          contentScanTruncated = true
          continue
        }

        try {
          const stat = await fs.promises.lstat(fullPath)
          if (stat.isFile() && stat.size <= CONTENT_MATCH_MAX_BYTES) {
            contentScanned += 1
            const buffer = await fs.promises.readFile(fullPath)
            if (!isBinary(buffer)) {
              contentHits = collectContentHits(buffer.toString('utf8'), contentTerm)
              contentMatched = contentHits.length > 0
            }
          }
        } catch {
          contentMatched = false
          contentHits = []
        }
      }

      if (nameMatched || contentMatched) {
        if (matches.length >= limit) {
          truncated = true
          break
        }

        matches.push({
          path: displayPath(target, fullPath),
          name: entry.name,
          matched: nameMatched ? 'name' : 'content',
          hits: contentMatched ? contentHits : []
        })
      }
    }

    if (truncated) break
  }

  return { matches, scanned, truncated, contentScanTruncated }
}

export async function searchAction({ action, params, target, relativePath, limit }) {
  const pattern = typeof params.pattern === 'string' ? params.pattern.trim() : ''
  const contentMatch = typeof params.content_match === 'string' ? params.content_match.trim() : ''
  if (!pattern && !contentMatch) {
    return {
      success: false,
      error: 'search 需要非空的 pattern（文件名关键字）或 content_match（文件内容关键字），至少提供一个'
    }
  }

  const stat = await fs.promises.stat(target)
  if (!stat.isDirectory()) {
    return { success: false, error: `搜索起点不是目录：${relativePath}` }
  }

  const result = await searchDirectory(target, pattern, contentMatch, limit)

  const queryLabel = [pattern ? `"${pattern}"` : '', contentMatch ? `内容 "${contentMatch}"` : '']
    .filter(Boolean)
    .join(' + ')
  let content = `搜索 ${queryLabel}：命中 ${result.matches.length} 项，扫描 ${result.scanned} 项\n`
  content += result.matches
    .map((item) => {
      if (item.matched === 'name') return `- ${item.path}（文件名）`
      const hits = Array.isArray(item.hits) ? item.hits : []
      const first = hits[0]
      const extra = hits.length > 1 ? `（另有 ${hits.length - 1} 处）` : ''
      return first ? `- ${item.path}:${first.line}（内容）${first.snippet}${extra}` : `- ${item.path}（内容）`
    })
    .join('\n')
  if (result.truncated) content += '\n... 结果已截断，请缩小范围或提高 limit'
  if (result.contentScanTruncated) content += '\n注意：内容匹配达到扫描上限，部分文件未检查内容'

  return {
    success: true,
    content,
    metadata: {
      action,
      path: relativePath,
      pattern,
      content_match: contentMatch,
      scanned: result.scanned,
      returned: result.matches.length,
      truncated: result.truncated,
      content_scan_truncated: result.contentScanTruncated,
      matches: result.matches
    }
  }
}
