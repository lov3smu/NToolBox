import fs from 'fs'
import path from 'path'

const UNIX_FALLBACKS = ['/bin/bash', '/bin/zsh', '/bin/sh']

export function parseShellsFile(content) {
  const result = []
  for (const rawLine of String(content || '').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    if (!path.isAbsolute(line)) continue
    if (!result.includes(line)) result.push(line)
  }
  return result
}

export function buildShellEntries(paths) {
  return (Array.isArray(paths) ? paths : []).map((shellPath) => ({
    path: shellPath,
    label: path.basename(shellPath)
  }))
}

export function pickDefaultShell(shells, preferred) {
  const list = Array.isArray(shells) ? shells : []
  const wanted = String(preferred || '')
  if (wanted && list.includes(wanted)) return wanted
  return list[0] || ''
}

function isFile(filePath) {
  try {
    return fs.statSync(filePath).isFile()
  } catch {
    return false
  }
}

function findOnPath(executable) {
  const dirs = String(process.env.PATH || '').split(path.delimiter)
  for (const dir of dirs) {
    if (!dir) continue
    const full = path.join(dir, executable)
    if (isFile(full)) return full
  }
  return ''
}

function listWindowsShells() {
  const paths = []
  const add = (candidate) => {
    if (candidate && !paths.includes(candidate)) paths.push(candidate)
  }
  const comspec = process.env.ComSpec || 'C:\\Windows\\System32\\cmd.exe'
  add(comspec)
  for (const executable of ['powershell.exe', 'pwsh.exe', 'bash.exe']) {
    const found = findOnPath(executable)
    if (found) add(found)
  }
  const shells = buildShellEntries(paths.filter(isFile))
  return {
    success: true,
    shells,
    defaultShell: pickDefaultShell(
      shells.map((item) => item.path),
      comspec
    )
  }
}

export async function listAvailableShells() {
  if (process.platform === 'win32') return listWindowsShells()
  let paths
  try {
    paths = parseShellsFile(await fs.promises.readFile('/etc/shells', 'utf8'))
  } catch {
    paths = []
  }
  paths = paths.filter(isFile)
  if (paths.length === 0) paths = UNIX_FALLBACKS.filter(isFile)
  const current = process.env.SHELL || ''
  if (current && !paths.includes(current) && isFile(current)) paths.unshift(current)
  const shells = buildShellEntries(paths)
  return {
    success: true,
    shells,
    defaultShell: pickDefaultShell(
      shells.map((item) => item.path),
      current
    )
  }
}
