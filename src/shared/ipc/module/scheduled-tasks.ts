import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    scheduledTasksList: 'scheduled-tasks-list',
    scheduledTasksSave: 'scheduled-task-save',
    scheduledTasksDelete: 'scheduled-task-delete',
    scheduledTasksRun: 'scheduled-task-run'
  },
  methods: [
    ['scheduledTasksList', { success: false, tasks: [], defaultDirectory: '', error: 'API not available' }],
    ['scheduledTasksSave', { success: false, error: 'API not available' }],
    ['scheduledTasksDelete', { success: false, error: 'API not available' }],
    ['scheduledTasksRun', { success: false, error: 'API not available' }]
  ]
}
