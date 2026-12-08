/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>
  export default component
}

declare module '*.module.scss' {
  const classes: Record<string, string>
  export default classes
}

declare module '*.scss' {
  const content: string
  export default content
}

interface Window {
  // preload 通过 contextBridge 注入；渲染层只在 api/index.ts 中统一访问
  electronAPI?: Record<string, any>
}
