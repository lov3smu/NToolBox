import {
  cancelUpdateDownloadNow,
  closeUpdateCenter,
  installUpdateNow,
  openUpdateCenter,
  openUpdateReleasePage,
  skipUpdateAndClose,
  startUpdateDownload,
  useToast
} from '@/composables'
import { t } from '@/i18n'

// 更新中心操作：跳过本次更新、下载/取消/安装、打开下载页与开关窗口
export function useUpdateActions() {
  const { showSuccess, showError } = useToast()

  async function handleSkipUpdate() {
    const result = await skipUpdateAndClose()
    if (result?.success) {
      showSuccess(t('已跳过 v{version}，该版本不再自动提醒', { version: result.version }))
    } else {
      showError(result?.error || t('跳过版本失败'))
    }
  }

  return {
    handleSkipUpdate,
    startUpdateDownload,
    cancelUpdateDownloadNow,
    installUpdateNow,
    openUpdateCenter,
    closeUpdateCenter,
    openUpdateReleasePage
  }
}
