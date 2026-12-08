// 掩码预设的本地持久化：导出对话框与数据传输共用，规则本身来自 @shared/dataMasking
import { normalizeMaskPresetKeys } from '@shared/dataMasking'

export const MASK_STORAGE_KEY = 'ntb_db_mask_presets'

export function loadStoredMaskPresets() {
  try {
    return normalizeMaskPresetKeys(JSON.parse(localStorage.getItem(MASK_STORAGE_KEY) || '[]'))
  } catch {
    return []
  }
}

export function storeMaskPresets(presets) {
  try {
    localStorage.setItem(MASK_STORAGE_KEY, JSON.stringify(normalizeMaskPresetKeys(presets)))
  } catch {
    /* storage unavailable */
  }
}
