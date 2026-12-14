import { API_UNAVAILABLE } from '../core.js'
import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    imageOpenDialog: 'image-open-dialog',
    imageOpenFolder: 'image-open-folder',
    imageListDir: 'image-list-dir',
    imageRead: 'image-read',
    imageThumbnail: 'image-thumbnail',
    imageDownload: 'image-download',
    imageAcceptDropped: 'image-accept-dropped'
  },
  methods: [
    ['imageOpenDialog', { canceled: true }],
    ['imageOpenFolder', { canceled: true }],
    ['imageListDir', { success: false, error: 'API not available', files: [] }],
    ['imageRead', API_UNAVAILABLE],
    ['imageThumbnail', { success: false }],
    ['imageDownload', { success: false, error: 'API not available' }],
    ['imageAcceptDropped', { success: false, error: 'API not available' }]
  ]
}
