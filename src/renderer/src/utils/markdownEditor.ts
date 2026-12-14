const SANITIZE_CONFIG = {
  USE_PROFILES: { html: true },
  FORBID_TAGS: [
    'script',
    'style',
    'iframe',
    'frame',
    'frameset',
    'object',
    'embed',
    'link',
    'meta',
    'base',
    'form',
    'textarea',
    'select',
    'option',
    'button'
  ],
  FORBID_ATTR: ['style', 'srcdoc', 'formaction'],
  ALLOW_DATA_ATTR: false
}

let hooksInstalled = false
let markdownRendererPromise = null
let highlightModulePromise = null

function installHooks(purify) {
  if (hooksInstalled) return
  hooksInstalled = true

  purify.addHook('afterSanitizeAttributes', (node) => {
    if (!node.tagName) return

    if (node.tagName === 'A') {
      node.setAttribute('target', '_blank')
      node.setAttribute('rel', 'noopener noreferrer')
    }

    if (node.tagName === 'INPUT') {
      const type = (node.getAttribute('type') || '').toLowerCase()
      if (type !== 'checkbox') {
        node.remove()
        return
      }
      node.setAttribute('disabled', '')
    }
  })
}

// marked 与 DOMPurify 只在首次真正渲染预览时加载；失败时清空缓存以便下次重试。
function loadMarkdownRenderer() {
  if (!markdownRendererPromise) {
    markdownRendererPromise = Promise.all([import('marked'), import('dompurify')])
      .then(([markedModule, purifyModule]) => {
        const marked = markedModule.marked
        const purify = purifyModule.default
        marked.setOptions({ gfm: true, breaks: true })
        installHooks(purify)
        return { marked, purify }
      })
      .catch((error) => {
        markdownRendererPromise = null
        throw error
      })
  }
  return markdownRendererPromise
}

// highlight.js 只在预览里确实出现待高亮代码块时加载；失败同样允许下次重试。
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

export async function renderMarkdownPreview(source) {
  const { marked, purify } = await loadMarkdownRenderer()
  const html = marked.parse(String(source || ''), { async: false, gfm: true, breaks: true })
  return purify.sanitize(html, SANITIZE_CONFIG)
}

function slugify(text) {
  return (
    text
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .replace(/\s+/g, '-') || 'section'
  )
}

export async function decorateMarkdownPreview(root: Element | null) {
  if (!root) return

  const usedIds = new Set()
  for (const heading of root.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
    if (heading.id) continue
    const base = slugify(heading.textContent || '')
    let id = base
    let suffix = 2
    while (usedIds.has(id)) {
      id = `${base}-${suffix}`
      suffix += 1
    }
    usedIds.add(id)
    heading.id = id
  }

  const codeBlocks = Array.from(root.querySelectorAll<HTMLElement>('pre code')).filter(
    (block) => block.dataset.highlighted !== 'yes'
  )
  if (codeBlocks.length === 0) return

  const hljs = await loadHighlight()
  for (const block of codeBlocks) {
    if (block.dataset.highlighted === 'yes') continue
    try {
      hljs.highlightElement(block)
    } catch {
      // 未知语言保持纯文本展示
    }
  }
}
