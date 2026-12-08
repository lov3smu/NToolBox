import path from 'path'
import fs from 'fs'
import log from 'electron-log'
import sudo from 'sudo-prompt'
import { getLogDir } from './path'
import { buildElevatedMkdirCommand } from './elevate/command'

let initialized = false

export async function initLogger() {
  if (initialized) return
  initialized = true

  const logDir = getLogDir()

  try {
    if (!fs.existsSync(logDir)) {
      await fs.promises.mkdir(logDir, { recursive: true })
    }
  } catch (err) {
    if (err.code === 'EPERM' || err.code === 'EACCES') {
      await elevateMkdir(logDir)
    } else {
      throw err
    }
  }

  log.transports.file.resolvePathFn = () => path.join(logDir, 'main.log')
  applyLogLevel()
}

export function applyLogLevel(level = 'info') {
  const value = ['error', 'warn', 'info', 'debug'].includes(level) ? level : 'info'
  log.transports.file.level = value as any
  log.transports.console.level = value as any
  return value
}

function elevateMkdir(targetPath) {
  return new Promise<void>((resolve, reject) => {
    const command = buildElevatedMkdirCommand(targetPath)
    const options = {
      name: 'NToolBox'
    }

    sudo.exec(command, options, (error) => {
      if (error) {
        reject(new Error(`创建日志目录需要管理员权限: ${error.message}`))
      } else {
        resolve()
      }
    })
  })
}

export default log
