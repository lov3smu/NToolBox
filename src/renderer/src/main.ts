import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { pinia, useConfigStore, useToastStore } from './stores'
import './styles/global.css'
import './styles/main.css'
import './styles/password.css'
import { initTheme } from './utils/theme'
import { initLocale, t } from './i18n'
import { clampViewportDirective } from './utils/clampViewport'
import { modalShellDirective } from './utils/modalShell'
import { createGlobalErrorReporter, installGlobalErrorHandlers } from './utils/globalErrors'

function markStartup(name: string) {
  try {
    performance.mark(`ntb:startup:${name}`)
  } catch {
    // performance 不可用时仍保留 DOM 标记
  }
  const marker = `ntbStartup${name
    .split(/[-:]/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('')}`
  if (name === 'mounted' || name === 'route-ready' || name === 'interactive') {
    document.documentElement.dataset[marker] = '1'
  }
}

markStartup('module-load')
initTheme()
initLocale()

const app = createApp(App)
app.directive('clamp-viewport', clampViewportDirective)
app.directive('modal-shell', modalShellDirective)
app.use(pinia)

async function bootstrap() {
  markStartup('bootstrap-start')
  try {
    await useConfigStore(pinia).loadConfig()
  } catch {
    // 配置读取失败时保持默认启用，由应用内的错误状态呈现问题
  }
  markStartup('config-ready')
  app.use(router)
  markStartup('router-installed')

  const errorReporter = createGlobalErrorReporter({
    notify: (message) => {
      useToastStore(pinia).showToast(t('页面发生异常：{message}', { message }), 'error', 4000)
    }
  })
  installGlobalErrorHandlers({ app, router, reporter: errorReporter })

  app.mount('#app')
  markStartup('mounted')
  void router
    .isReady()
    .then(async () => {
      markStartup('route-ready')
      await Promise.race([
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        }),
        // 隐藏窗口不产生帧；后台/预热模式仍需一个可观察的就绪标记
        new Promise<void>((resolve) => setTimeout(resolve, 250))
      ])
      markStartup('interactive')
    })
    .catch(() => {})
}

void bootstrap()
