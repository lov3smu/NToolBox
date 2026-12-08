export const APP_BACKUP_KEEP_OPTIONS = [3, 5, 10]
export const APP_BACKUP_KEEP_DEFAULT = 5
export const APP_BACKUP_AUTO_INTERVAL_MS = 24 * 60 * 60 * 1000

export function normalizeAppBackupConfig(raw: any = {}) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const keep = Number(source.keep)
  return {
    auto_enabled: source.auto_enabled === true,
    directory: typeof source.directory === 'string' ? source.directory.trim() : '',
    keep: APP_BACKUP_KEEP_OPTIONS.includes(keep) ? keep : APP_BACKUP_KEEP_DEFAULT
  }
}
