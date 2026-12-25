import { logError, logWarn } from '@/utils/log'

const CACHE_LIMIT = 300
const cache = new Map()

let mathRuntimePromise = null

function escapeHtml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

// MathJax 只在首次转换公式时加载；加载或初始化失败后清空缓存，下一次调用可以重试。
function loadMathRuntime() {
  if (!mathRuntimePromise) {
    mathRuntimePromise = Promise.all([
      import('mathjax-full/js/mathjax.js'),
      import('mathjax-full/js/input/tex.js'),
      import('mathjax-full/js/output/svg.js'),
      import('mathjax-full/js/adaptors/liteAdaptor.js'),
      import('mathjax-full/js/handlers/html.js'),
      import('mathjax-full/js/input/tex/AllPackages.js')
    ])
      .then(([mathjaxModule, texModule, svgModule, adaptorModule, htmlModule, packagesModule]) => {
        const adaptor = adaptorModule.liteAdaptor()
        htmlModule.RegisterHTMLHandler(adaptor)
        const tex = new texModule.TeX({ packages: packagesModule.AllPackages })
        const svg = new svgModule.SVG({ fontCache: 'none' })
        return {
          adaptor,
          document: mathjaxModule.mathjax.document('', { InputJax: tex, OutputJax: svg })
        }
      })
      .catch((error) => {
        mathRuntimePromise = null
        logError('[wechat] MathJax 加载失败:', error)
        throw error
      })
  }
  return mathRuntimePromise
}

function decorateSvg(html) {
  return html.replace(/<svg([^>]*)>/, (match, attributes) => {
    const extra = 'max-width:100%;height:auto;'
    if (/\sstyle="/.test(attributes)) {
      return `<svg${attributes.replace(/\sstyle="([^"]*)"/, (styleMatch, style) => ` style="${extra}${style}"`)}>`
    }
    return `<svg style="${extra}"${attributes}>`
  })
}

function buildMathFallback(source) {
  return `<code style="font-family:monospace;background:#f3f4f6;padding:2px 5px;border-radius:4px;">${escapeHtml(source)}</code>`
}

export function buildMathFallbackHtml(tex) {
  return buildMathFallback(String(tex || '').trim())
}

export async function renderMathToSvg(tex, display = false) {
  const source = String(tex || '').trim()
  if (!source) return ''
  const key = `${display ? '1' : '0'}\u0000${source}`
  const cached = cache.get(key)
  if (cached !== undefined) return cached

  const renderer = await loadMathRuntime()
  let html = ''
  try {
    const node = renderer.document.convert(source, { display })
    html = decorateSvg(renderer.adaptor.outerHTML(node))
  } catch (error) {
    logWarn('[wechat] 公式渲染失败:', error)
  }

  if (!html) {
    html = buildMathFallback(source)
  }

  if (cache.size >= CACHE_LIMIT) {
    const firstKey = cache.keys().next().value
    cache.delete(firstKey)
  }
  cache.set(key, html)
  return html
}

export function clearMathCache() {
  cache.clear()
}
