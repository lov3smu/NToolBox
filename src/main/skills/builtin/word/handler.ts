import fs from 'node:fs'
import path from 'node:path'
import { Document, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow } from 'docx'

function resolveOutput(context, rawPath, extension) {
  const root = typeof context?.workspacePath === 'string' ? context.workspacePath.trim() : ''
  if (!root) throw new Error('请先绑定工作区，Office 产物必须写入工作区')
  const relative = String(rawPath || '')
    .trim()
    .replace(/\\/g, '/')
  if (!relative || relative.startsWith('/') || /^[a-zA-Z]:/.test(relative))
    throw new Error('file_path 必须是工作区内的相对路径')
  const normalized = relative.toLowerCase().endsWith(extension) ? relative : relative + extension
  const target = path.resolve(root, normalized)
  const inside =
    typeof context?.isPathWithinBase === 'function'
      ? context.isPathWithinBase(target, root)
      : target.startsWith(root + path.sep)
  if (!inside) throw new Error('file_path 超出工作区范围')
  return { root, target, relative: path.relative(root, target).split(path.sep).join('/') }
}

function text(value) {
  return String(value ?? '').trim()
}

function tableFromData(table) {
  const headers = Array.isArray(table?.headers) ? table.headers.map(text) : []
  const rows = Array.isArray(table?.rows) ? table.rows : []
  if (!headers.length && !rows.length) return null
  const allRows = headers.length ? [headers, ...rows] : rows
  return new Table({
    rows: allRows.map(
      (row) =>
        new TableRow({
          children: (Array.isArray(row) ? row : [row]).map(
            (cell) => new TableCell({ children: [new Paragraph(text(cell))] })
          )
        })
    )
  })
}

function sectionChildren(section) {
  const children = []
  const heading = text(section?.heading)
  if (heading) children.push(new Paragraph({ text: heading, heading: HeadingLevel.HEADING_1 }))
  for (const paragraph of Array.isArray(section?.paragraphs) ? section.paragraphs : []) {
    if (text(paragraph)) children.push(new Paragraph(text(paragraph)))
  }
  for (const bullet of Array.isArray(section?.bullets) ? section.bullets : []) {
    if (text(bullet)) children.push(new Paragraph({ text: text(bullet), bullet: { level: 0 } }))
  }
  const table = tableFromData(section?.table)
  if (table) children.push(table)
  return children
}

export default async function handler(params, context) {
  try {
    const { target, relative } = resolveOutput(context, params.file_path, '.docx')
    const children = []
    const title = text(params.title)
    if (title) children.push(new Paragraph({ text: title, heading: HeadingLevel.TITLE }))
    for (const section of Array.isArray(params.sections) ? params.sections : []) {
      children.push(...sectionChildren(section))
    }
    if (!children.length && text(params.content)) {
      for (const line of String(params.content).split(/\r?\n/)) {
        if (text(line)) children.push(new Paragraph(text(line)))
      }
    }
    if (!children.length) return { success: false, error: '请提供 title、sections 或 content' }
    const document = new Document({ sections: [{ children }] })
    const buffer = await Packer.toBuffer(document)
    await fs.promises.mkdir(path.dirname(target), { recursive: true })
    await fs.promises.writeFile(target, buffer)
    return {
      success: true,
      content: `Word 文档已生成：${relative}`,
      metadata: { files: [relative], bytes: buffer.length, format: 'docx' }
    }
  } catch (error) {
    return { success: false, error: error?.message || String(error) }
  }
}
