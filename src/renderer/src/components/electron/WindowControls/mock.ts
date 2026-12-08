export function mockWindowControlsApi(overrides: Record<string, any> = {}) {
  const api = {
    platform: 'linux',
    windowIsMaximized: async () => false,
    windowMinimize: async () => true,
    windowMaximize: async () => true,
    windowClose: async () => true,
    onWindowMaximized: (callback: (_value: boolean) => void) => {
      callback(false)
      return () => {}
    },
    ...overrides
  }
  ;(window as any).electronAPI = api
  return api
}
