import { randomUUID } from 'crypto'
import os from 'os'
import path from 'path'
import { spawn } from 'node-pty'
import { log } from '../../utils'
import { t } from '../i18n'
import { IPC_EVENTS } from '../../../shared/ipc'
import { clampTerminalCols, clampTerminalRows, normalizeTerminalShell } from '../../../shared/terminalSettings'
import { buildTerminalEnv } from './env'
import { listAvailableShells } from './shells'

const sessions = new Map<string, any>()
const watchedWebContents = new Set<number>()

export function listTerminalShells() {
  return listAvailableShells()
}

function killTerminalsForWebContents(wcId) {
  for (const [id, session] of [...sessions.entries()]) {
    if (session.wcId !== wcId) continue
    sessions.delete(id)
    try {
      session.proc.kill()
    } catch (error) {
      log.warn('关闭终端进程失败:', error?.message)
    }
  }
}

function watchWebContents(wc) {
  if (watchedWebContents.has(wc.id)) return
  watchedWebContents.add(wc.id)
  wc.once('destroyed', () => {
    watchedWebContents.delete(wc.id)
    killTerminalsForWebContents(wc.id)
  })
}

export async function createTerminal(wc, { cols, rows, shell }: any = {}) {
  const { shells, defaultShell } = await listAvailableShells()
  const allowed = shells.map((item) => item.path)
  const shellPath = normalizeTerminalShell(shell, allowed) || defaultShell
  if (!shellPath) throw new Error(t('未找到可用的 Shell'))
  const colsValue = clampTerminalCols(cols)
  const rowsValue = clampTerminalRows(rows)

  const proc = spawn(shellPath, [], {
    name: 'xterm-256color',
    cols: colsValue,
    rows: rowsValue,
    cwd: os.homedir(),
    env: buildTerminalEnv(process.env)
  })
  const id = randomUUID()
  sessions.set(id, { id, proc, wcId: wc.id, shell: shellPath })
  watchWebContents(wc)

  proc.onData((data) => {
    if (wc.isDestroyed()) return
    wc.send(IPC_EVENTS.terminalData, { id, data })
  })
  proc.onExit(({ exitCode, signal }) => {
    sessions.delete(id)
    if (wc.isDestroyed()) return
    wc.send(IPC_EVENTS.terminalExit, { id, exitCode, signal })
  })

  log.info(`终端已创建: ${path.basename(shellPath)} (${colsValue}x${rowsValue})`)
  return { success: true, id, shell: shellPath, label: path.basename(shellPath), cols: colsValue, rows: rowsValue }
}

function requireSession(wc, id) {
  const session = sessions.get(id)
  if (!session || session.wcId !== wc.id) throw new Error(t('终端会话不存在'))
  return session
}

export function writeTerminal(wc, id, data) {
  const session = requireSession(wc, id)
  session.proc.write(String(data ?? ''))
  return true
}

export function resizeTerminal(wc, id, cols, rows) {
  const session = requireSession(wc, id)
  session.proc.resize(clampTerminalCols(cols), clampTerminalRows(rows))
  return true
}

export function killTerminal(wc, id) {
  const session = sessions.get(id)
  if (!session || session.wcId !== wc.id) return false
  sessions.delete(id)
  try {
    session.proc.kill()
  } catch (error) {
    log.warn('关闭终端进程失败:', error?.message)
  }
  return true
}

export function closeAllTerminals(wc) {
  killTerminalsForWebContents(wc.id)
  return true
}

export function killAllTerminals() {
  for (const [id, session] of [...sessions.entries()]) {
    sessions.delete(id)
    try {
      session.proc.kill()
    } catch {
      // ignore
    }
  }
}
