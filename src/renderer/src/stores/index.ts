import { createPinia } from 'pinia'

export const pinia = createPinia()

export { useAppStore } from './app'
export { useConfigStore } from './config'
export { useToastStore } from './toast'
export { useUpdateCenterStore } from './updates'
