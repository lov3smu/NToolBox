export function mockUpdateDialogApi(overrides: Record<string, any> = {}) {
  const api = {
    platform: 'linux',
    getPackageInfo: async () => ({ name: 'NToolBox', version: '1.0.0' }),
    onUpdateState: () => () => {},
    getUpdateReleases: async () => ({ success: true, releases: [] }),
    checkForUpdates: async () => ({ status: 'not-available' }),
    downloadUpdate: async () => true,
    cancelUpdateDownload: async () => true,
    installUpdate: async () => true,
    skipUpdateVersion: async () => ({ success: true }),
    openExternal: async () => true,
    ...overrides
  }
  ;(window as any).electronAPI = api
  return api
}
