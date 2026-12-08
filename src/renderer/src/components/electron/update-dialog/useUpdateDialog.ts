import { onBeforeUnmount, onMounted, watch } from 'vue'
import { useUpdateStatus } from './useUpdateStatus'
import { useUpdateActions } from './useUpdateActions'
import { useUpdateNotes } from './useUpdateNotes'

// 更新中心总装配：状态/进度 + 下载安装操作 + 更新日志渲染，并统一对外暴露模板绑定
export function useUpdateDialog() {
  const status = useUpdateStatus()
  const actions = useUpdateActions()
  const notes = useUpdateNotes({ center: status.center })

  const { center, activeTab } = status
  const { closeUpdateCenter } = actions
  const { resetPagination } = notes

  watch(
    () => center.visible,
    (visible) => {
      if (visible) {
        activeTab.value = 'app'
        resetPagination()
      }
    }
  )

  function onKeydown(event) {
    if (event.key === 'Escape' && center.visible) closeUpdateCenter()
  }

  onMounted(() => document.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))

  return {
    center,
    activeTab,
    historyOpen: status.historyOpen,
    hasUpdate: status.hasUpdate,
    progressValue: status.progressValue,
    latestVersionText: status.latestVersionText,
    badgeText: status.badgeText,
    badgeTone: status.badgeTone,
    historyReleases: notes.historyReleases,
    visibleHistory: notes.visibleHistory,
    hasMoreHistory: notes.hasMoreHistory,
    loadMoreHistory: notes.loadMoreHistory,
    formatReleaseDate: notes.formatReleaseDate,
    openRelease: notes.openRelease,
    changelogEntries: notes.changelogEntries,
    visibleChangelogEntries: notes.visibleChangelogEntries,
    hasMoreChangelog: notes.hasMoreChangelog,
    loadMoreChangelog: notes.loadMoreChangelog,
    handleNotesClick: notes.handleNotesClick,
    loadUpdateReleases: notes.loadUpdateReleases,
    handleSkipUpdate: actions.handleSkipUpdate,
    startUpdateDownload: actions.startUpdateDownload,
    cancelUpdateDownloadNow: actions.cancelUpdateDownloadNow,
    installUpdateNow: actions.installUpdateNow,
    openUpdateCenter: actions.openUpdateCenter,
    closeUpdateCenter: actions.closeUpdateCenter,
    openUpdateReleasePage: actions.openUpdateReleasePage
  }
}
