import { computed, ref, watch } from 'vue'
import { loadUpdateReleases } from '@/composables'
import { openExternal } from '@/api'
import { renderMarkdown } from '@/utils/markdown'
import { getLocale, t } from '@/i18n'

// 更新日志与历史版本：版本比较、发布时间、分页切片与说明中的外链处理
export function useUpdateNotes({ center }) {
  const PAGE_SIZE = 10
  const historyVisibleCount = ref(PAGE_SIZE)
  const changelogVisibleCount = ref(PAGE_SIZE)

  function formatReleaseDate(value) {
    if (!value) return ''
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return ''
    if (getLocale() === 'en-US') {
      return `Released ${new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric' }).format(date)}`
    }
    return t('发布于 {p0}年{p1}月{p2}日', { p0: date.getFullYear(), p1: date.getMonth() + 1, p2: date.getDate() })
  }

  function normalizeVersion(value) {
    return String(value || '')
      .trim()
      .replace(/^v/i, '')
  }

  function compareVersions(left, right) {
    const partsA = normalizeVersion(left).split('.')
    const partsB = normalizeVersion(right).split('.')
    const length = Math.max(partsA.length, partsB.length)
    for (let i = 0; i < length; i++) {
      const numA = Number.parseInt(partsA[i], 10)
      const numB = Number.parseInt(partsB[i], 10)
      if (Number.isNaN(numA) || Number.isNaN(numB)) {
        const result = String(partsA[i] || '').localeCompare(String(partsB[i] || ''), undefined, { numeric: true })
        if (result) return result
        continue
      }
      if (numA !== numB) return numA - numB
    }
    return 0
  }

  const historyReleases = computed(() => {
    const currentKey = normalizeVersion(center.currentVersion)
    return center.history.filter((release) => normalizeVersion(release.version) !== currentKey)
  })

  const visibleHistory = computed(() => historyReleases.value.slice(0, historyVisibleCount.value))

  const hasMoreHistory = computed(() => historyVisibleCount.value < historyReleases.value.length)

  function loadMoreHistory() {
    historyVisibleCount.value += PAGE_SIZE
  }

  watch(historyReleases, () => {
    historyVisibleCount.value = PAGE_SIZE
  })

  const latestReleaseVersion = computed(() => {
    let latest = normalizeVersion(center.latestVersion)
    for (const release of center.history) {
      const version = normalizeVersion(release.version)
      if (version && compareVersions(version, latest) > 0) latest = version
    }
    return latest
  })

  const changelogEntries = computed(() => {
    if (center.history.length) {
      return center.history.map((release) => ({
        key: release.tag || release.version,
        version: release.version,
        publishedLabel: formatReleaseDate(release.publishedAt),
        isLatest: normalizeVersion(release.version) === latestReleaseVersion.value,
        html: renderMarkdown(release.notes || '')
      }))
    }

    if (center.releaseNotes) {
      return [
        {
          key: 'latest',
          version: center.latestVersion || center.currentVersion,
          publishedLabel: formatReleaseDate(center.releaseDate),
          isLatest: true,
          html: renderMarkdown(center.releaseNotes)
        }
      ]
    }

    return []
  })

  const visibleChangelogEntries = computed(() => changelogEntries.value.slice(0, changelogVisibleCount.value))

  const hasMoreChangelog = computed(() => changelogVisibleCount.value < changelogEntries.value.length)

  function loadMoreChangelog() {
    changelogVisibleCount.value += PAGE_SIZE
  }

  watch(changelogEntries, () => {
    changelogVisibleCount.value = PAGE_SIZE
  })

  function handleNotesClick(event) {
    const link = event.target.closest?.('a')
    if (!link) return
    const href = link.getAttribute('href') || ''
    if (!/^https?:\/\//i.test(href)) return
    event.preventDefault()
    openExternal(href)
  }

  function openRelease(url) {
    if (/^https?:\/\//i.test(url || '')) openExternal(url)
  }

  function resetPagination() {
    historyVisibleCount.value = PAGE_SIZE
    changelogVisibleCount.value = PAGE_SIZE
  }

  return {
    historyReleases,
    visibleHistory,
    hasMoreHistory,
    loadMoreHistory,
    formatReleaseDate,
    openRelease,
    changelogEntries,
    visibleChangelogEntries,
    hasMoreChangelog,
    loadMoreChangelog,
    handleNotesClick,
    loadUpdateReleases,
    resetPagination
  }
}
