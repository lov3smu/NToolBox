import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, ref } from 'vue'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { Unicode11Addon } from '@xterm/addon-unicode11'
import { WebLinksAddon } from '@xterm/addon-web-links'
import {
  clipboardReadText,
  copyToClipboard,
  getConfig,
  getLastIpcError,
  onTerminalData,
  onTerminalExit,
  openExternal,
  patchConfig,
  terminalCreate,
  terminalKill,
  terminalListShells,
  terminalResize,
  terminalWrite
} from '@/ipc'
import {
  normalizeTerminalColor,
  normalizeTerminalSettings,
  TERMINAL_FONT_SIZES,
  TERMINAL_SCROLLBACK_OPTIONS
} from '@shared/terminalSettings'
import { resolveTerminalTheme, TERMINAL_BACKGROUND_PRESETS, TERMINAL_DEFAULT_BACKGROUND } from '@shared/terminalTheme'
import { t } from '@/i18n'

function readVar(name, fallback) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

// 等宽字体缺少 emoji/Nerd Font 字形时按字符回退，避免符号显示为方块
const TERMINAL_FONT_FALLBACKS = [
  'JetBrainsMono Nerd Font Mono',
  'JetBrainsMono Nerd Font',
  'MesloLGS NF',
  'Symbols Nerd Font Mono',
  'Noto Sans Mono CJK SC',
  'Noto Color Emoji',
  'Apple Color Emoji',
  'Segoe UI Emoji'
]

function terminalFontFamily() {
  const base = readVar('--font-mono', 'monospace').replace(/,\s*monospace\s*$/i, '')
  return `${base}, ${TERMINAL_FONT_FALLBACKS.map((name) => `'${name}'`).join(', ')}, monospace`
}

export function useTerminal() {
  const tabs = ref<any[]>([])
  const activeId = ref('')
  const settings = ref<any>(normalizeTerminalSettings())
  const shells = ref<any[]>([])
  const defaultShell = ref('')
  const settingsOpen = ref(false)

  const runtimes = new Map<string, any>()
  const earlyData = new Map<string, string[]>()
  let tabSeq = 0
  let disposed = false

  const activeTab = computed(() => tabs.value.find((tab) => tab.id === activeId.value) || null)
  const shellOptions = computed(() => {
    const fallback = defaultShell.value ? defaultShell.value.split(/[\\/]/).pop() : t('系统默认')
    return [
      { value: '', label: `${t('默认')} (${fallback})` },
      ...shells.value.map((shell) => ({ value: shell.path, label: shell.label || shell.path }))
    ]
  })
  const fontSizeOptions = computed(() =>
    TERMINAL_FONT_SIZES.map((size) => ({ value: String(size), label: `${size}px` }))
  )
  const scrollbackOptions = computed(() =>
    TERMINAL_SCROLLBACK_OPTIONS.map((size) => ({ value: String(size), label: `${size} ${t('行')}` }))
  )
  const themeModeOptions = computed(() => [
    { value: 'auto', label: t('跟随应用主题') },
    { value: 'custom', label: t('自定义背景色') }
  ])

  function buildTheme() {
    return resolveTerminalTheme(settings.value, {
      background: readVar('--editor-bg', TERMINAL_DEFAULT_BACKGROUND),
      foreground: readVar('--text-primary', '#d7dae0'),
      cursor: readVar('--accent-color', '#4f9cf9'),
      cursorAccent: readVar('--editor-bg', TERMINAL_DEFAULT_BACKGROUND),
      selectionBackground: readVar('--editor-selection', 'rgba(79, 156, 249, 0.3)')
    })
  }

  function applyTheme(id) {
    const rt = runtimes.get(id)
    if (!rt) return
    const theme = buildTheme()
    if (rt.term) rt.term.options.theme = theme
    if (rt.container) rt.container.style.background = theme.background
  }

  function termOptions() {
    return {
      fontFamily: terminalFontFamily(),
      fontSize: Number(settings.value.font_size) || 13,
      cursorBlink: settings.value.cursor_blink !== false,
      scrollback: Number(settings.value.scrollback) || 5000,
      theme: buildTheme(),
      allowProposedApi: true,
      allowTransparency: false,
      macOptionIsMeta: true
    }
  }

  async function pasteFromClipboard(term) {
    const result = await clipboardReadText()
    if (result?.success && result.text) term.paste(String(result.text))
  }

  function syncSize(id) {
    const rt = runtimes.get(id)
    const meta = tabs.value.find((tab) => tab.id === id)
    if (!rt?.term || !meta?.sessionId) return
    void terminalResize(meta.sessionId, rt.term.cols, rt.term.rows)
  }

  function fitTab(id) {
    const rt = runtimes.get(id)
    if (!rt?.fit || !rt.container?.offsetParent) return
    try {
      rt.fit.fit()
      syncSize(id)
    } catch {
      // 容器隐藏或尺寸为 0 时忽略
    }
  }

  function mountTerminal(id) {
    const rt = runtimes.get(id)
    const meta = tabs.value.find((tab) => tab.id === id)
    if (!rt || !meta || rt.term || !rt.container) return
    const term = new Terminal(termOptions())
    const fit = new FitAddon()
    term.loadAddon(fit)
    // Unicode 6 宽度表把 emoji/旗帜按 1 格计算，宽字形会压到相邻字符
    term.loadAddon(new Unicode11Addon())
    term.unicode.activeVersion = '11'
    term.loadAddon(
      new WebLinksAddon((event, uri) => {
        event.preventDefault()
        void openExternal(uri)
      })
    )
    term.open(rt.container)
    term.onData((data) => {
      if (meta.sessionId) void terminalWrite(meta.sessionId, data)
      else rt.pending.push(data)
    })
    term.onTitleChange((title) => {
      if (title) meta.title = title
    })
    term.onSelectionChange(() => {
      if (settings.value.copy_on_select && term.hasSelection()) void copyToClipboard(term.getSelection())
    })
    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== 'keydown') return true
      const key = String(event.key || '').toLowerCase()
      const withShift = (event.ctrlKey || event.metaKey) && event.shiftKey
      if (withShift && key === 'c' && term.hasSelection()) {
        void copyToClipboard(term.getSelection())
        return false
      }
      if (withShift && key === 'v') {
        void pasteFromClipboard(term)
        return false
      }
      if (event.metaKey && key === 'c' && term.hasSelection()) {
        void copyToClipboard(term.getSelection())
        return false
      }
      if (event.metaKey && key === 'v') {
        void pasteFromClipboard(term)
        return false
      }
      return true
    })
    rt.container.addEventListener('contextmenu', (event) => {
      event.preventDefault()
      void pasteFromClipboard(term)
    })
    rt.term = term
    rt.fit = fit
    applyTheme(id)
    const Observer = globalThis.ResizeObserver
    if (Observer) {
      rt.observer = new Observer(() => fitTab(id))
      rt.observer.observe(rt.container)
    }
    fitTab(id)
  }

  function attachContainer(id, el) {
    const rt = runtimes.get(id)
    if (!rt) return
    if (!el) {
      rt.container = null
      return
    }
    if (rt.container === el && rt.term) return
    rt.container = el
    mountTerminal(id)
    applyTheme(id)
    fitTab(id)
  }

  async function spawnSession(id) {
    const rt = runtimes.get(id)
    const meta = tabs.value.find((tab) => tab.id === id)
    if (disposed || !rt || !meta) return
    const generation = (rt.spawnGeneration = (rt.spawnGeneration || 0) + 1)
    meta.status = 'connecting'
    meta.exitCode = null
    try {
      const result = await terminalCreate({
        cols: rt.term?.cols || 80,
        rows: rt.term?.rows || 24,
        shell: settings.value.shell || ''
      })
      // 组件卸载、标签关闭或并发重启后不再接管迟到的会话
      if (disposed || generation !== rt.spawnGeneration || runtimes.get(id) !== rt || !tabs.value.includes(meta)) {
        if (result?.success && result.id) void terminalKill(result.id)
        return
      }
      if (!result?.success || !result.id) {
        const detail =
          result?.error && result.error !== 'API not available' ? result.error : getLastIpcError() || t('创建终端失败')
        throw new Error(detail)
      }
      meta.sessionId = result.id
      meta.shell = result.shell || ''
      meta.status = 'ready'
      if (!meta.lockedTitle) meta.title = result.label || meta.title
      const buffered = earlyData.get(result.id)
      if (buffered?.length && rt.term) {
        for (const chunk of buffered) rt.term.write(chunk)
        earlyData.delete(result.id)
      }
      if (rt.pending.length) {
        for (const chunk of rt.pending) void terminalWrite(result.id, chunk)
        rt.pending = []
      }
      fitTab(id)
      rt.term?.focus()
    } catch (error) {
      if (disposed || generation !== rt.spawnGeneration || runtimes.get(id) !== rt || !tabs.value.includes(meta)) {
        return
      }
      meta.status = 'error'
      meta.error = error?.message || t('创建终端失败')
    }
  }

  async function createTab() {
    if (disposed) return
    tabSeq += 1
    const id = `term-${Date.now()}-${tabSeq}`
    tabs.value.push({
      id,
      title: `${t('终端')} ${tabSeq}`,
      sessionId: '',
      status: 'connecting',
      exitCode: null,
      error: '',
      shell: '',
      lockedTitle: false
    })
    runtimes.set(id, { term: null, fit: null, container: null, observer: null, pending: [] })
    activeId.value = id
    await nextTick()
    mountTerminal(id)
    await spawnSession(id)
  }

  function activateTab(id, { focusTerminal = true } = {}) {
    if (!tabs.value.some((tab) => tab.id === id)) return
    activeId.value = id
    nextTick(() => {
      fitTab(id)
      if (focusTerminal) runtimes.get(id)?.term?.focus()
    })
  }

  function closeTab(id) {
    const index = tabs.value.findIndex((tab) => tab.id === id)
    if (index < 0) return
    const meta = tabs.value[index]
    if (meta.sessionId) void terminalKill(meta.sessionId)
    const rt = runtimes.get(id)
    if (rt) {
      rt.spawnGeneration = (rt.spawnGeneration || 0) + 1
      rt.observer?.disconnect()
      rt.term?.dispose()
      runtimes.delete(id)
    }
    tabs.value.splice(index, 1)
    if (activeId.value === id) {
      const next = tabs.value[Math.min(index, tabs.value.length - 1)]
      activeId.value = next ? next.id : ''
      if (next) activateTab(next.id)
    }
  }

  async function restartTab(id) {
    const meta = tabs.value.find((tab) => tab.id === id)
    const rt = runtimes.get(id)
    if (!meta || !rt) return
    meta.sessionId = ''
    meta.exitCode = null
    rt.term?.reset()
    await spawnSession(id)
  }

  function clearActive() {
    const rt = runtimes.get(activeId.value)
    rt?.term?.clear()
  }

  function updateSettings(partial) {
    const next = { ...settings.value, ...partial }
    // 切到自定义配色时以当前主题背景起步，避免色板从无关的默认色开始
    if (next.theme_mode === 'custom' && !normalizeTerminalColor(next.background)) {
      const themed = normalizeTerminalColor(readVar('--editor-bg', TERMINAL_DEFAULT_BACKGROUND))
      next.background = themed || TERMINAL_DEFAULT_BACKGROUND
    }
    settings.value = normalizeTerminalSettings(next)
    void patchConfig({ terminal: JSON.parse(JSON.stringify(settings.value)) })
    for (const [id, rt] of runtimes.entries()) {
      applyTheme(id)
      if (!rt.term) continue
      rt.term.options.fontSize = settings.value.font_size
      rt.term.options.scrollback = settings.value.scrollback
      rt.term.options.cursorBlink = settings.value.cursor_blink
      fitTab(id)
    }
  }

  const offData = onTerminalData((payload) => {
    if (!payload || typeof payload.id !== 'string') return
    const meta = tabs.value.find((tab) => tab.sessionId === payload.id)
    if (!meta) {
      const list = earlyData.get(payload.id) || []
      list.push(String(payload.data ?? ''))
      earlyData.set(payload.id, list)
      return
    }
    runtimes.get(meta.id)?.term?.write(String(payload.data ?? ''))
  })

  const offExit = onTerminalExit((payload) => {
    if (!payload || typeof payload.id !== 'string') return
    const meta = tabs.value.find((tab) => tab.sessionId === payload.id)
    if (!meta) return
    meta.status = 'exited'
    meta.exitCode = payload.exitCode ?? null
  })

  const themeObserver = new MutationObserver(() => {
    for (const id of runtimes.keys()) applyTheme(id)
  })
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'data-theme-style']
  })

  function onWindowResize() {
    if (activeId.value) fitTab(activeId.value)
  }

  onMounted(async () => {
    window.addEventListener('resize', onWindowResize)
    const [config, shellResult] = await Promise.all([getConfig(), terminalListShells()])
    if (disposed) return
    settings.value = normalizeTerminalSettings(config?.terminal)
    if (shellResult?.success) {
      shells.value = shellResult.shells || []
      defaultShell.value = shellResult.defaultShell || ''
    }
    await createTab()
  })

  onActivated(() => {
    nextTick(() => {
      if (!activeId.value) return
      fitTab(activeId.value)
      runtimes.get(activeId.value)?.term?.focus()
    })
  })

  onBeforeUnmount(() => {
    disposed = true
    window.removeEventListener('resize', onWindowResize)
    offData()
    offExit()
    themeObserver.disconnect()
    for (const [id, rt] of [...runtimes.entries()]) {
      rt.spawnGeneration = (rt.spawnGeneration || 0) + 1
      const meta = tabs.value.find((tab) => tab.id === id)
      if (meta?.sessionId) void terminalKill(meta.sessionId)
      rt.observer?.disconnect()
      rt.term?.dispose()
    }
    runtimes.clear()
  })

  return {
    tabs,
    activeId,
    activeTab,
    settings,
    settingsOpen,
    shells,
    defaultShell,
    shellOptions,
    fontSizeOptions,
    scrollbackOptions,
    themeModeOptions,
    backgroundPresets: TERMINAL_BACKGROUND_PRESETS,
    attachContainer,
    createTab,
    activateTab,
    closeTab,
    restartTab,
    clearActive,
    updateSettings
  }
}
