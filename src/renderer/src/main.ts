import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { pinia } from './stores'
import './styles/global.css'
import './styles/main.css'
import './styles/password.css'
import { initTheme } from './utils/theme'
import { initLocale } from './i18n'
import { clampViewportDirective } from './utils/clampViewport'
import { modalShellDirective } from './utils/modalShell'

initTheme()
initLocale()

const app = createApp(App)
app.directive('clamp-viewport', clampViewportDirective)
app.directive('modal-shell', modalShellDirective)
app.use(pinia)
app.use(router)
app.mount('#app')
