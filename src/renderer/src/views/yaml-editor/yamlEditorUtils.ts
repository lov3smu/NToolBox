// YAML 编辑器纯工具：highlight.js 语法高亮与树形视图 HTML 渲染，均与 Vue 无关。

let highlightModulePromise = null

// highlight.js 只在首次请求语法高亮时加载；失败后允许后续重试。
function loadHighlight() {
  if (!highlightModulePromise) {
    highlightModulePromise = import('highlight.js/lib/common')
      .then((module) => module.default)
      .catch((error) => {
        highlightModulePromise = null
        throw error
      })
  }
  return highlightModulePromise
}

export async function highlight(code, language) {
  if (!code) return ''
  const hljs = await loadHighlight()
  try {
    return `${hljs.highlight(code, { language }).value}\n`
  } catch {
    return ''
  }
}

const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}

// YAML 内容完全来自用户文件，拼入 innerHTML 前必须转义，避免存储型 XSS
export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => HTML_ESCAPES[char])
}

export function renderTree(data, indent = 0) {
  if (data === null) {
    return `<span class="tree-null" style="padding-left:${indent}px">null</span>`
  }

  if (typeof data !== 'object') {
    const typeClass =
      typeof data === 'string'
        ? 'tree-string'
        : typeof data === 'number'
          ? 'tree-number'
          : typeof data === 'boolean'
            ? 'tree-boolean'
            : 'tree-value'
    const display = typeof data === 'string' ? `"${data}"` : String(data)
    return `<span class="${typeClass}" style="padding-left:${indent}px">${escapeHtml(display)}</span>`
  }

  const isArray = Array.isArray(data)
  const entries = isArray ? data.map((v, i) => [i, v]) : Object.entries(data)

  let html = ''
  for (const [key, val] of entries) {
    const keyDisplay = isArray ? `[${key}]` : `${key}:`
    html += `<div class="tree-item" style="padding-left:${indent}px">`
    html += `<span class="tree-key">${escapeHtml(keyDisplay)}</span>`
    if (val !== null && typeof val === 'object') {
      html += renderTree(val, indent + 16)
    } else {
      html += renderValueInline(val)
    }
    html += '</div>'
  }
  return html
}

export function renderValueInline(val) {
  if (val === null) return '<span class="tree-null">null</span>'
  const typeClass =
    typeof val === 'string'
      ? 'tree-string'
      : typeof val === 'number'
        ? 'tree-number'
        : typeof val === 'boolean'
          ? 'tree-boolean'
          : 'tree-value'
  const display = typeof val === 'string' ? `"${val}"` : String(val)
  return `<span class="${typeClass}">${escapeHtml(display)}</span>`
}
