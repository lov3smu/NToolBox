<template>
  <Teleport to="body">
    <div
      v-if="center.visible"
      v-modal-shell="{ onClose: closeUpdateCenter }"
      class="update-overlay"
      @click.self="closeUpdateCenter"
    >
      <section class="update-dialog" role="dialog" aria-modal="true" aria-labelledby="update-dialog-title">
        <header class="update-header">
          <div class="update-header-title">
            <h2 id="update-dialog-title">{{ t('更新中心') }}</h2>
            <span v-if="badgeText" class="update-badge" :class="`update-badge-${badgeTone}`">{{ badgeText }}</span>
          </div>
          <button type="button" class="update-close" :aria-label="t('关闭')" @click="closeUpdateCenter">
            <AppIcon name="close" />
          </button>
        </header>

        <nav class="update-tabs" role="tablist" :aria-label="t('更新中心视图')">
          <button
            id="update-tab-app"
            type="button"
            role="tab"
            class="update-tab"
            :class="{ active: activeTab === 'app' }"
            :aria-selected="activeTab === 'app'"
            aria-controls="update-panel-app"
            @click="activeTab = 'app'"
          >
            {{ center.appName }}
          </button>
          <button
            id="update-tab-changelog"
            type="button"
            role="tab"
            class="update-tab"
            :class="{ active: activeTab === 'changelog' }"
            :aria-selected="activeTab === 'changelog'"
            aria-controls="update-panel-changelog"
            @click="activeTab = 'changelog'"
          >
            {{ t('更新日志') }}
          </button>
        </nav>

        <div
          v-if="activeTab === 'app'"
          id="update-panel-app"
          class="update-body"
          role="tabpanel"
          aria-labelledby="update-tab-app"
        >
          <div v-if="center.phase === 'checking'" class="update-state">
            <span class="update-spinner" aria-hidden="true" />
            <div>
              <p class="update-state-title">{{ t('正在检查更新') }}</p>
              <p class="update-state-text">{{ t('正在连接更新服务器，请稍候...') }}</p>
            </div>
          </div>

          <div v-else-if="center.phase === 'dev-environment'" class="update-state">
            <AppIcon name="info" class="update-state-icon" />
            <div>
              <p class="update-state-title">{{ t('开发环境无法检查更新') }}</p>
              <p class="update-state-text">
                {{ t('请在打包后的应用中测试更新功能，下方仍可查看历史版本。') }}
              </p>
            </div>
          </div>

          <div v-else-if="center.phase === 'not-available'" class="update-state">
            <AppIcon name="check-circle" class="update-state-icon update-state-icon-success" />
            <div>
              <p class="update-state-title">
                {{ latestVersionText }}
              </p>
              <p class="update-state-text">{{ t('已是最新正式版本，历史版本可在下方展开查看。') }}</p>
            </div>
          </div>

          <div v-else-if="center.phase === 'error'" class="update-state">
            <AppIcon name="x-circle" class="update-state-icon update-state-icon-error" />
            <div>
              <p class="update-state-title">{{ t('检查更新失败') }}</p>
              <p class="update-state-text">{{ center.error || t('无法连接更新服务器，请稍后重试。') }}</p>
            </div>
          </div>

          <template v-else-if="hasUpdate">
            <p class="update-version-line">
              <span>{{ t('发现新版本') }}</span>
              <strong class="update-version-latest">v{{ center.latestVersion }}</strong>
              <span v-if="center.currentVersion" class="update-version-current">{{
                t('当前 v{version}', { version: center.currentVersion })
              }}</span>
            </p>
            <p v-if="center.phase === 'available'" class="update-state-text">
              {{ t('完整更新内容可在「更新日志」中查看。') }}
            </p>

            <div v-if="center.phase === 'downloading'" class="update-progress">
              <div class="update-progress-track">
                <div class="update-progress-bar" :style="{ width: `${progressValue}%` }" />
              </div>
              <div class="update-progress-meta">
                <span>{{ t('正在下载更新') }}</span>
                <span class="update-progress-value">{{ progressValue }}%</span>
              </div>
              <p class="update-state-text">{{ t('可以关闭此窗口，下载会在后台继续。') }}</p>
            </div>

            <div v-else-if="center.phase === 'downloaded'" class="update-ready">
              <AppIcon name="check-circle" class="update-state-icon update-state-icon-success" />
              <span>{{ t('更新已下载完成，重启应用即可安装。') }}</span>
            </div>

            <div v-else-if="center.phase === 'installing'" class="update-state">
              <span class="update-spinner" aria-hidden="true" />
              <span class="update-state-text">{{ t('正在准备安装，应用即将重启...') }}</span>
            </div>
          </template>

          <div v-else class="update-state">
            <span class="update-spinner" aria-hidden="true" />
            <span class="update-state-text">{{ t('正在准备更新...') }}</span>
          </div>

          <section class="update-history">
            <button
              type="button"
              class="update-history-toggle"
              :class="{ open: historyOpen }"
              :aria-expanded="historyOpen"
              aria-controls="update-history-panel"
              @click="historyOpen = !historyOpen"
            >
              <span class="update-history-toggle-title">{{ t('历史版本') }}</span>
              <span v-if="historyReleases.length" class="update-history-count">{{ historyReleases.length }}</span>
              <AppIcon name="chevron-down" class="update-chevron" />
            </button>

            <div id="update-history-panel" class="update-history-collapse" :class="{ open: historyOpen }">
              <div class="update-history-inner">
                <p class="update-history-hint">
                  {{ t('回退到旧版本前请先备份数据，旧版本可能无法读取新版本创建的数据或凭据。') }}
                </p>

                <div v-if="center.historyLoading" class="update-history-state">
                  <span class="update-spinner" aria-hidden="true" />
                  <span>{{ t('正在加载历史版本...') }}</span>
                </div>

                <div v-else-if="center.historyError" class="update-history-state">
                  <span>{{ t(center.historyError) }}</span>
                  <button type="button" class="update-history-retry" @click="loadUpdateReleases(true)">
                    {{ t('重试') }}
                  </button>
                </div>

                <p v-else-if="historyReleases.length === 0" class="update-history-state">
                  {{ t('暂无历史版本。') }}
                </p>

                <template v-else>
                  <ul class="update-history-list">
                    <li
                      v-for="release in visibleHistory"
                      :key="release.tag || release.version"
                      class="update-history-item"
                    >
                      <span class="update-history-version">v{{ release.version }}</span>
                      <span class="update-history-date">{{ formatReleaseDate(release.publishedAt) }}</span>
                      <button
                        type="button"
                        class="update-history-link"
                        :disabled="!release.htmlUrl"
                        @click="openRelease(release.htmlUrl)"
                      >
                        {{ t('打开下载页') }}
                      </button>
                    </li>
                  </ul>

                  <div v-if="hasMoreHistory" class="update-load-more">
                    <AppButton size="xs" variant="ghost" @click="loadMoreHistory">
                      {{ t('加载更多') }}
                      <span class="update-load-more-count">{{
                        t('剩余 {count}', { count: historyReleases.length - visibleHistory.length })
                      }}</span>
                    </AppButton>
                  </div>
                </template>
              </div>
            </div>
          </section>
        </div>

        <div
          v-else
          id="update-panel-changelog"
          class="update-body update-changelog"
          role="tabpanel"
          aria-labelledby="update-tab-changelog"
        >
          <div v-if="center.historyLoading" class="update-history-state">
            <span class="update-spinner" aria-hidden="true" />
            <span>{{ t('正在加载更新日志...') }}</span>
          </div>

          <div v-else-if="center.historyError" class="update-history-state">
            <span>{{ t(center.historyError) }}</span>
            <button type="button" class="update-history-retry" @click="loadUpdateReleases(true)">
              {{ t('重试') }}
            </button>
          </div>

          <template v-else-if="changelogEntries.length">
            <article v-for="entry in visibleChangelogEntries" :key="entry.key" class="update-changelog-entry">
              <header class="update-changelog-head">
                <span class="update-changelog-version">v{{ entry.version }}</span>
                <span v-if="entry.isLatest" class="update-changelog-new">NEW</span>
                <span v-if="entry.publishedLabel" class="update-changelog-date">{{ entry.publishedLabel }}</span>
              </header>
              <div v-if="entry.html" class="update-notes-content" @click="handleNotesClick" v-html="entry.html" />
              <p v-else class="update-state-text">{{ t('该版本暂无更新说明。') }}</p>
            </article>

            <div v-if="hasMoreChangelog" class="update-load-more">
              <AppButton size="xs" variant="ghost" @click="loadMoreChangelog">
                {{ t('加载更多') }}
                <span class="update-load-more-count">{{
                  t('剩余 {count}', { count: changelogEntries.length - visibleChangelogEntries.length })
                }}</span>
              </AppButton>
            </div>
          </template>

          <p v-else class="update-state-text">{{ t('暂无更新日志。') }}</p>
        </div>

        <footer class="update-footer">
          <AppButton type="button" size="sm" @click="openUpdateReleasePage">
            {{ t('打开下载页') }}
          </AppButton>
          <span class="update-footer-spacer" />

          <template v-if="center.phase === 'available'">
            <AppButton
              type="button"
              size="sm"
              :title="t('跳过本次更新后，该版本不再自动提醒，发布下一个版本时会再次提示')"
              @click="handleSkipUpdate"
            >
              {{ t('跳过本次更新') }}
            </AppButton>
            <AppButton type="button" size="sm" @click="closeUpdateCenter">
              {{ t('稍后') }}
            </AppButton>
            <AppButton type="button" variant="primary" size="sm" @click="startUpdateDownload">
              {{ t('立即下载') }}
            </AppButton>
          </template>

          <template v-else-if="center.phase === 'downloading'">
            <AppButton type="button" size="sm" @click="cancelUpdateDownloadNow">
              {{ t('取消下载') }}
            </AppButton>
            <AppButton type="button" variant="primary" size="sm" disabled>
              {{ t('下载中 {percent}%', { percent: progressValue }) }}
            </AppButton>
          </template>

          <template v-else-if="center.phase === 'downloaded'">
            <AppButton type="button" size="sm" @click="closeUpdateCenter">
              {{ t('稍后') }}
            </AppButton>
            <AppButton type="button" variant="primary" size="sm" @click="installUpdateNow">
              {{ t('立即重启安装') }}
            </AppButton>
          </template>

          <AppButton v-else-if="center.phase === 'installing'" type="button" variant="primary" size="sm" disabled>
            {{ t('正在安装...') }}
          </AppButton>

          <template v-else-if="center.phase === 'error' || center.phase === 'not-available'">
            <AppButton type="button" size="sm" @click="closeUpdateCenter">
              {{ t('关闭') }}
            </AppButton>
            <AppButton type="button" variant="primary" size="sm" @click="openUpdateCenter">
              {{ t('重新检查') }}
            </AppButton>
          </template>

          <AppButton
            v-else-if="center.phase === 'dev-environment'"
            type="button"
            variant="primary"
            size="sm"
            @click="closeUpdateCenter"
          >
            {{ t('知道了') }}
          </AppButton>
          <AppButton v-else type="button" size="sm" @click="closeUpdateCenter">
            {{ t('取消') }}
          </AppButton>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { t } from '@/i18n'

import AppIcon from '@/components/base/AppIcon/AppIcon.vue'
import AppButton from '@/components/base/AppButton/AppButton.vue'

import { useUpdateDialog } from './useUpdateDialog'

const {
  center,
  activeTab,
  historyOpen,
  progressValue,
  hasUpdate,
  latestVersionText,
  badgeText,
  badgeTone,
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
  handleSkipUpdate,
  startUpdateDownload,
  cancelUpdateDownloadNow,
  installUpdateNow,
  openUpdateCenter,
  closeUpdateCenter,
  openUpdateReleasePage
} = useUpdateDialog()
</script>

<style scoped lang="scss" src="./styles/update-dialog.scss"></style>
