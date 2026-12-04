import path from 'node:path'
import fs from 'node:fs'
import { app } from 'electron'
import { GLOBAL_DIR_NAME, PROJECT_DIR_SEGMENTS } from './constants.js'

export function getMemoryDir() {
  try {
    const base = typeof app?.getPath === 'function' ? app.getPath('userData') : ''
    return base ? path.join(base, 'memory') : ''
  } catch {
    return ''
  }
}

export function memoryPath(name) {
  const dir = getMemoryDir()
  return dir ? path.join(dir, name) : ''
}

export function getGlobalMemoryDir() {
  const dir = getMemoryDir()
  return dir ? path.join(dir, GLOBAL_DIR_NAME) : ''
}

export function getProjectMemoryDir(workspacePath) {
  const raw = typeof workspacePath === 'string' ? workspacePath.trim() : ''
  if (!raw) return ''
  return path.join(path.resolve(raw), ...PROJECT_DIR_SEGMENTS)
}

export async function isDirectory(target) {
  try {
    const stat = await fs.promises.stat(target)
    return stat.isDirectory()
  } catch {
    return false
  }
}

export async function pathAvailable(target) {
  try {
    await fs.promises.stat(target)
    return true
  } catch {
    return false
  }
}

export async function removeDirIfEmpty(dir) {
  try {
    const names = await fs.promises.readdir(dir)
    if (names.length === 0) await fs.promises.rmdir(dir)
  } catch {
    // directory missing or not empty
  }
}

function isWindows() {
  return process.platform === 'win32'
}

export function normalizePathKey(target) {
  const resolved = path.resolve(target)
  return isWindows() ? resolved.toLowerCase() : resolved
}
