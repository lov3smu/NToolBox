export function mockNotificationCenterApi(overrides: Record<string, any> = {}) {
  const api = {
    platform: 'linux',
    notificationsList: async () => ({
      items: [
        {
          id: 'n1',
          title: 'Build done',
          body: 'The build finished',
          level: 'success',
          read: false,
          createdAt: Date.now()
        }
      ],
      unread: 1
    }),
    notificationsMarkRead: async () => true,
    notificationsClear: async () => true,
    onNotificationCreated: () => () => {},
    ...overrides
  }
  ;(window as any).electronAPI = api
  return api
}
