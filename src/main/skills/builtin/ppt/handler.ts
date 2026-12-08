import fs from 'node:fs'
import path from 'node:path'
import pptxgen from 'pptxgenjs'

function resolveOutput(context, rawPath) {
  const root = typeof context?.workspacePath === 'string' ? context.workspacePath.trim() : ''
  if (!root) throw new Error('请先绑定工作区，Office 产物必须写入工作区')
  const relative = String(rawPath || '')
    .trim()
    .replace(/\\/g, '/')
  if (!relative || relative.startsWith('/') || /^[a-zA-Z]:/.test(relative))
    throw new Error('file_path 必须是工作区内的相对路径')
  const normalized = relative.toLowerCase().endsWith('.pptx') ? relative : relative + '.pptx'
  const target = path.resolve(root, normalized)
  const inside =
    typeof context?.isPathWithinBase === 'function'
      ? context.isPathWithinBase(target, root)
      : target.startsWith(root + path.sep)
  if (!inside) throw new Error('file_path 超出工作区范围')
  return { target, relative: path.relative(root, target).split(path.sep).join('/') }
}

function text(value) {
  return String(value ?? '').trim()
}

export default async function handler(params, context) {
  try {
    const { target, relative } = resolveOutput(context, params.file_path)
    const slides = Array.isArray(params.slides) ? params.slides : []
    if (!slides.length) return { success: false, error: '请提供至少一页 slides' }
    const pptx = new pptxgen()
    pptx.layout = 'LAYOUT_WIDE'
    pptx.author = 'NToolBox'
    pptx.subject = text(params.title)
    pptx.title = text(params.title)

    const cover = pptx.addSlide()
    cover.background = { color: 'F4F5F7' }
    cover.addText(text(params.title) || 'NToolBox', {
      x: 0.8,
      y: 1.5,
      w: 8.5,
      h: 1.2,
      fontSize: 34,
      bold: true,
      color: '1F2328',
      breakLine: false
    })
    if (text(params.subtitle)) {
      cover.addText(text(params.subtitle), { x: 0.8, y: 2.8, w: 8.5, h: 0.6, fontSize: 18, color: '4B5563' })
    }

    for (const item of slides) {
      const slide = pptx.addSlide()
      slide.background = { color: 'FFFFFF' }
      slide.addText(text(item?.title) || '未命名', {
        x: 0.7,
        y: 0.5,
        w: 11.5,
        h: 0.7,
        fontSize: 26,
        bold: true,
        color: '1F2328'
      })
      const bullets = (Array.isArray(item?.bullets) ? item.bullets : []).map(text).filter(Boolean)
      if (bullets.length) {
        slide.addText(
          bullets.map((line) => ({ text: line, options: { bullet: true, breakLine: true } })),
          {
            x: 0.9,
            y: 1.5,
            w: 11,
            h: 4.8,
            fontSize: 18,
            color: '374151',
            breakLine: false
          }
        )
      }
      if (text(item?.notes)) slide.addNotes(text(item.notes))
    }

    await fs.promises.mkdir(path.dirname(target), { recursive: true })
    await pptx.writeFile({ fileName: target })
    const stat = await fs.promises.stat(target)
    return {
      success: true,
      content: `PowerPoint 已生成：${relative}`,
      metadata: { files: [relative], bytes: stat.size, format: 'pptx' }
    }
  } catch (error) {
    return { success: false, error: error?.message || String(error) }
  }
}
