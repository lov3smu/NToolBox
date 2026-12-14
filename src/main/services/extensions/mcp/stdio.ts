import path from 'path'
import fs from 'fs'
import os from 'os'
import { spawn } from 'child_process'
import { t } from '../../i18n'
import { log } from '../../../utils'
import { getNetworkEnv } from '../../network'
import { getDataDir } from '../../../utils/path'
import { MEMORY_SERVER_PACKAGE } from './constants'

// 官方 memory 服务默认把知识图谱写进 npx 缓存目录，清缓存会连带删除；未显式配置时落到数据目录
export function buildServerEnv(server) {
  const env = { ...process.env, ...getNetworkEnv(), ...server.env }
  const commandLine = [server.command, ...(server.args || [])].join(' ')
  if (!env.MEMORY_FILE_PATH && commandLine.includes(MEMORY_SERVER_PACKAGE)) {
    try {
      const memoryDir = path.join(getDataDir(), 'mcp')
      fs.mkdirSync(memoryDir, { recursive: true, mode: 0o700 })
      const memoryFile = path.join(memoryDir, 'memory.jsonl')
      migrateLegacyMemoryFile(memoryFile, server)
      env.MEMORY_FILE_PATH = memoryFile
    } catch (error) {
      log.warn(`MCP ${server.name} 记忆文件目录创建失败: ${error.message}`)
    }
  }
  return env
}

function npxCacheRoots() {
  const roots: any[] = []
  if (process.env.npm_config_cache) roots.push(path.join(process.env.npm_config_cache, '_npx'))
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    roots.push(path.join(process.env.LOCALAPPDATA, 'npm-cache', '_npx'))
  }
  roots.push(path.join(os.homedir(), '.npm', '_npx'))
  return roots
}

function migrateLegacyMemoryFile(target, server) {
  if (fs.existsSync(target)) return
  let newest = null
  for (const cacheRoot of npxCacheRoots()) {
    let entries
    try {
      entries = fs.readdirSync(cacheRoot, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const legacy = path.join(cacheRoot, entry.name, 'node_modules', MEMORY_SERVER_PACKAGE, 'dist', 'memory.jsonl')
      try {
        const stat = fs.statSync(legacy)
        if (!newest || stat.mtimeMs > newest.mtimeMs) newest = { file: legacy, mtimeMs: stat.mtimeMs }
      } catch {
        // 未命中该 npx 缓存条目
      }
    }
  }
  if (!newest) return
  try {
    fs.copyFileSync(newest.file, target)
    if (process.platform !== 'win32') fs.chmodSync(target, 0o600)
    log.info(`MCP ${server.name} 旧记忆文件已迁移到 ${target}`)
  } catch (error) {
    log.warn(`MCP ${server.name} 旧记忆文件迁移失败: ${error.message}`)
  }
}

export function spawnServer(server) {
  return new Promise((resolve, reject) => {
    const attempt = (command, overrideArgs?: any) => {
      let child
      try {
        child = spawn(command, overrideArgs ?? server.args, {
          cwd: server.cwd || undefined,
          // MCP 子进程（npx/uvx）只认代理环境变量；server.env 优先于全局网络配置
          env: buildServerEnv(server),
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
          // POSIX 下让子进程成为独立进程组，停止时可按进程组回收 npx/uvx 派生的孙进程
          detached: process.platform !== 'win32'
        })
      } catch (error) {
        reject(error)
        return
      }

      const onError = (error) => {
        child.removeListener('spawn', onSpawn)
        // Windows 下 npx/pnpm 等脚本需要带 .cmd 后缀才能被 spawn 解析
        if (process.platform === 'win32' && error.code === 'ENOENT' && !path.extname(server.command)) {
          attempt(`${server.command}.cmd`, server.args)
          return
        }
        if (error.code === 'ENOENT') {
          reject(
            new Error(t('启动命令 {p0} 不存在，请先安装该命令并确认它在 PATH 中', { p0: server.command }), {
              cause: error
            })
          )
          return
        }
        reject(error)
      }
      const onSpawn = () => {
        child.removeListener('error', onError)
        resolve(child)
      }

      child.once('error', onError)
      child.once('spawn', onSpawn)
    }

    attempt(server.command)
  })
}
