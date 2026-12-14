import { API_UNAVAILABLE } from '../core.js'
import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    profilesList: 'profiles-list',
    profilesSaveProject: 'profiles-save-project',
    profilesDeleteProject: 'profiles-delete-project',
    profilesActivateProject: 'profiles-activate-project',
    profilesActiveEnvironment: 'profiles-active-environment',
    profilesSaveCredential: 'profiles-save-credential',
    profilesDeleteCredential: 'profiles-delete-credential'
  },
  methods: [
    [
      'profilesList',
      {
        success: false,
        projects: [],
        activeProjectId: '',
        credentials: [],
        vaultLocked: true,
        error: 'API not available'
      }
    ],
    ['profilesSaveProject', API_UNAVAILABLE],
    ['profilesDeleteProject', API_UNAVAILABLE],
    ['profilesActivateProject', API_UNAVAILABLE],
    ['profilesActiveEnvironment', { success: false, projectId: '', project: null, environment: null }],
    ['profilesSaveCredential', API_UNAVAILABLE],
    ['profilesDeleteCredential', API_UNAVAILABLE]
  ]
}
