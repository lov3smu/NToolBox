import { useUpdateCenterStore, UPDATE_RELEASE_URL } from '@/stores/updates'

export { UPDATE_RELEASE_URL }

export function useUpdateCenter() {
  const store = useUpdateCenterStore()
  store.initialize()
  return {
    updateCenter: store,
    openUpdateCenter: store.openUpdateCenter,
    closeUpdateCenter: store.closeUpdateCenter,
    startUpdateDownload: store.startUpdateDownload,
    skipUpdateAndClose: store.skipUpdateAndClose,
    cancelUpdateDownloadNow: store.cancelUpdateDownloadNow,
    installUpdateNow: store.installUpdateNow,
    openUpdateReleasePage: store.openUpdateReleasePage,
    loadUpdateReleases: store.loadUpdateReleases
  }
}

export const openUpdateCenter = () => useUpdateCenterStore().openUpdateCenter()
export const closeUpdateCenter = () => useUpdateCenterStore().closeUpdateCenter()
export const startUpdateDownload = () => useUpdateCenterStore().startUpdateDownload()
export const skipUpdateAndClose = () => useUpdateCenterStore().skipUpdateAndClose()
export const cancelUpdateDownloadNow = () => useUpdateCenterStore().cancelUpdateDownloadNow()
export const installUpdateNow = () => useUpdateCenterStore().installUpdateNow()
export const openUpdateReleasePage = () => useUpdateCenterStore().openUpdateReleasePage()
export const loadUpdateReleases = (force = false) => useUpdateCenterStore().loadUpdateReleases(force)
