import path from 'node:path'
import fs from 'node:fs'

// 路径守卫：renderer/agent 传入的每个路径都必须先经过 resolveTarget 校验，再访问文件系统。

export function resolveBasePath(context) {
  const workspace = typeof context?.workspacePath === 'string' ? context.workspacePath.trim() : ''
  if (workspace && path.isAbsolute(workspace)) {
    try {
      if (fs.statSync(workspace).isDirectory()) return { basePath: path.resolve(workspace) }
    } catch {
      // 工作区不可用时回退到设置中的 base_path
    }
  }

  const config = typeof context.getConfig === 'function' ? context.getConfig() : context.config
  const basePath = typeof config?.sql_generator?.base_path === 'string' ? config.sql_generator.base_path.trim() : ''

  if (!basePath) {
    return { error: '未配置工作区或脚本基础目录（base_path），请先选择工作区或在设置中配置' }
  }

  return { basePath: path.resolve(basePath) }
}

export function resolveTarget(input, basePath, isPathWithinBase, label = 'path') {
  if (typeof input !== 'string' || !input.trim()) {
    return { error: `请提供 ${label} 参数` }
  }

  if (input.includes('\0')) {
    return { error: '路径包含非法字符' }
  }

  const target = path.isAbsolute(input) ? path.normalize(input) : path.resolve(basePath, input)

  if (!isPathWithinBase(target, basePath)) {
    return { error: '路径超出允许范围：仅允许访问当前工作区内的文件' }
  }

  return { target }
}

export function displayPath(basePath, target) {
  return path.relative(basePath, target) || '.'
}

export async function isBaseRoot(target, basePath) {
  const normalize = (value) => (process.platform === 'win32' ? value.toLowerCase() : value)
  const [targetReal, baseReal] = await Promise.all([
    fs.promises.realpath(target).catch(() => path.resolve(target)),
    fs.promises.realpath(basePath).catch(() => path.resolve(basePath))
  ])
  return normalize(targetReal) === normalize(baseReal)
}
