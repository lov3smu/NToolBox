import { platform } from '@/ipc'

const isMac = platform === 'darwin'

export function acceleratorTokens(accelerator) {
  if (!accelerator) return []
  return accelerator
    .split('+')
    .map((token) => {
      if (!isMac) return token === 'CmdOrCtrl' ? 'Ctrl' : token
      return token
        .replace('CmdOrCtrl', '⌘')
        .replace('Command', '⌘')
        .replace('Alt', '⌥')
        .replace('Shift', '⇧')
        .replace('Ctrl', '⌃')
    })
    .filter(Boolean)
}

export function formatAccelerator(accelerator) {
  const tokens = acceleratorTokens(accelerator)
  return tokens.join(isMac ? '' : '+')
}
