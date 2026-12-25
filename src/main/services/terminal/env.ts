// PTY 环境变量：统一 UTF-8 locale 与终端能力声明，避免非 ASCII 输出乱码

const UTF8_PATTERN = /utf-?8/i

function isUtf8(value: string | undefined) {
  return typeof value === 'string' && UTF8_PATTERN.test(value)
}

export function buildTerminalEnv(
  source: Record<string, string | undefined>,
  platform: NodeJS.Platform = process.platform
): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(source)) {
    if (typeof value === 'string') env[key] = value
  }
  env.TERM = 'xterm-256color'
  env.COLORTERM = 'truecolor'
  // Windows 由 ConPTY 处理编码；POSIX 侧 LC_ALL 优先级最高，非 UTF-8 时移除后按 LC_CTYPE/LANG 兜底
  if (platform !== 'win32' && !isUtf8(env.LC_ALL)) {
    delete env.LC_ALL
    const effective = env.LC_CTYPE || env.LANG
    if (!isUtf8(effective)) {
      env.LC_CTYPE = platform === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8'
    }
  }
  return env
}
