import { API_UNAVAILABLE } from '../core.js'
import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    passwordVaultState: 'password-vault-state',
    passwordVaultSetMasterPassword: 'password-vault-set-master-password',
    passwordVaultUnlock: 'password-vault-unlock',
    passwordVaultLock: 'password-vault-lock',
    passwordGroupSave: 'password-group-save',
    passwordGroupDelete: 'password-group-delete',
    passwordEntrySave: 'password-entry-save',
    passwordEntryDelete: 'password-entry-delete',
    passwordEntryReveal: 'password-entry-reveal'
  },
  methods: [
    ['passwordVaultState', { success: false, groups: [], entries: [], error: 'API not available' }],
    ['passwordVaultSetMasterPassword', API_UNAVAILABLE],
    ['passwordVaultUnlock', API_UNAVAILABLE],
    ['passwordVaultLock', { success: false }],
    ['passwordGroupSave', API_UNAVAILABLE],
    ['passwordGroupDelete', API_UNAVAILABLE],
    ['passwordEntrySave', API_UNAVAILABLE],
    ['passwordEntryDelete', API_UNAVAILABLE],
    ['passwordEntryReveal', { success: false, password: '', error: 'API not available' }]
  ]
}
