import { createPinia, setActivePinia } from 'pinia'

setActivePinia(createPinia())

import log from 'electron-log'

// 测试不经过 initLogger()，electron-log 会按包名写到 ~/.config/NToolBox/logs；这里直接关掉文件传输
log.transports.file.level = false

if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false
  })) as typeof window.matchMedia
}
