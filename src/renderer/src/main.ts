import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { pinia, useToastStore } from './stores'
import './styles/global.css'
import './styles/main.css'
import './styles/password.css'
import { initTheme } from './utils/theme'
import { initLocale, t } from './i18n'
import { clampViewportDirective } from './utils/clampViewport'
import { modalShellDirective } from './utils/modalShell'
import { createGlobalErrorReporter, installGlobalErrorHandlers } from './utils/globalErrors'

initTheme()
initLocale()

const app = createApp(App)
app.directive('clamp-viewport', clampViewportDirective)
app.directive('modal-shell', modalShellDirective)
app.use(pinia)
app.use(router)

const errorReporter = createGlobalErrorReporter({
  notify: (message) => {
    useToastStore(pinia).showToast(t('页面发生异常：{message}', { message }), 'error', 4000)
  }
})
installGlobalErrorHandlers({ app, router, reporter: errorReporter })

app.mount('#app')
