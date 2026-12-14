import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    notificationsList: 'notifications-list',
    notificationsUnread: 'notifications-unread',
    notificationsMarkRead: 'notifications-mark-read',
    notificationsClear: 'notifications-clear'
  },
  methods: [
    ['notificationsList', { items: [], total: 0, unread: 0, hasMore: false }],
    ['notificationsUnread', 0],
    ['notificationsMarkRead', false],
    ['notificationsClear', false]
  ],
  events: {
    notificationCreated: 'notification-created'
  },
  listeners: [['onNotificationCreated', 'notificationCreated']]
}
