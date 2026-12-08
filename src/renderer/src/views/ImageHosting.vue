<template>
  <PageLayout tool-path="/image-hosting">
    <div class="page-body">
      <div class="image-host-grid">
        <section class="panel upload-panel">
          <div class="panel-header">
            <span class="panel-title">{{ t('上传图片') }}</span>
            <span class="panel-hint">{{ t('拖拽、粘贴或选择本地图片') }}</span>
            <div class="panel-actions upload-actions">
              <label class="provider-select">
                <span>{{ t('图床') }}</span>
                <AppSelect
                  size="sm"
                  :model-value="settings.active"
                  :options="providerOptions"
                  :disabled="uploading || saving"
                  @update:model-value="onProviderSelect"
                />
              </label>
            </div>
          </div>
          <div class="panel-body upload-body">
            <div v-if="!activeConfigured" class="setup-callout">
              <span class="setup-icon">!</span>
              <div class="setup-text">
                <strong>{{ t('{name} 尚未配置完整', { name: activeMeta.name }) }}</strong>
                <span>{{ t('补全 {fields} 后即可上传图片。', { fields: missingLabels }) }}</span>
              </div>
              <AppButton size="sm" @click="openConfig">{{ t('前往配置') }}</AppButton>
            </div>

            <div
              class="drop-zone"
              :class="{ dragging, uploading }"
              role="button"
              tabindex="0"
              @click="chooseFiles"
              @keydown.enter.prevent="chooseFiles"
              @keydown.space.prevent="chooseFiles"
              @dragenter.prevent="onDragEnter"
              @dragover.prevent
              @dragleave.prevent="onDragLeave"
              @drop.prevent="onDrop"
            >
              <div class="drop-icon">
                <AppIcon name="upload" :stroke-width="1.6" />
              </div>
              <div class="drop-title">
                {{ dragging ? t('松开即可上传') : uploading ? t('正在上传图片…') : t('拖拽图片到这里，或点击选择') }}
              </div>
              <div class="drop-sub">
                {{ t('支持 PNG / JPG / GIF / WebP / SVG / AVIF，单张不超过 {size}', { size: maxSizeLabel }) }}
              </div>
              <div class="drop-actions">
                <AppButton variant="primary" :disabled="uploading || loading" @click.stop="chooseFiles">
                  {{ t('选择图片') }}
                </AppButton>
                <AppButton :disabled="uploading || loading" @click.stop="uploadClipboard">
                  {{ t('从剪贴板上传') }}
                </AppButton>
              </div>
              <div class="drop-hint">{{ t('也可以直接按 Ctrl / Cmd + V 上传剪贴板中的图片') }}</div>
            </div>

            <div class="upload-options">
              <label class="option-switch" :class="{ active: settings.rename }">
                <AppSwitch v-model="settings.rename" @change="onRenameChange" />
                <span>{{ t('重命名文件') }}</span>
              </label>
              <span class="option-hint">{{ t('自动追加时间戳，避免同名文件覆盖') }}</span>
            </div>

            <div v-if="tasks.length" class="task-section">
              <div class="task-header">
                <span class="task-title">{{ t('本次上传') }}</span>
                <span class="task-count">{{ tasks.length }}</span>
              </div>
              <div class="task-list">
                <div v-for="task in tasks" :key="task.id" class="task-item" :class="task.status">
                  <button
                    type="button"
                    class="task-thumb"
                    :disabled="!task.url || task.broken"
                    :title="task.url && !task.broken ? t('点击预览') : ''"
                    :aria-label="task.url && !task.broken ? t('点击预览') : undefined"
                    @click="previewImage(task.url, task.name)"
                  >
                    <img v-if="task.url && !task.broken" :src="task.url" alt="" @error="task.broken = true" />
                    <AppIcon v-else name="image" :stroke-width="1.6" />
                  </button>
                  <div class="task-info">
                    <span class="task-name" :title="task.name">{{ task.name }}</span>
                    <span class="task-meta" :title="task.error || task.url">
                      {{
                        task.status === 'uploading'
                          ? t('正在上传到 {name}', { name: activeMeta.name })
                          : task.status === 'success'
                            ? task.url
                            : task.error
                      }}
                    </span>
                  </div>
                  <span class="task-status" :class="task.status">
                    <span v-if="task.status === 'uploading'" class="mini-spinner" />
                    {{ taskStatusLabel(task) }}
                  </span>
                  <AppButton
                    v-if="task.url"
                    icon
                    size="sm"
                    :class="{ active: copiedId === task.id }"
                    :title="t('复制链接')"
                    @click="copyTask(task)"
                  >
                    <AppIcon name="copy" :size="14" />
                  </AppButton>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section class="panel history-panel">
          <div class="panel-header">
            <span class="panel-title">{{ t('上传记录') }}</span>
            <span class="history-count">{{ historyTotal }}</span>
            <div class="panel-actions history-actions">
              <div class="segmented link-format">
                <button
                  v-for="format in linkFormats"
                  :key="format.value"
                  type="button"
                  class="segmented-item"
                  :class="{ active: settings.linkFormat === format.value }"
                  @click="setLinkFormat(format.value)"
                >
                  {{ format.label }}
                </button>
              </div>
              <AppButton v-if="historyTotal" variant="danger" size="sm" @click="requestClearHistory">
                {{ t('清空') }}
              </AppButton>
            </div>
          </div>
          <div class="panel-body history-body">
            <EmptyState
              v-if="!history.length"
              bordered
              class="history-empty"
              icon="image"
              :title="t('暂无上传记录')"
              :description="t('上传成功的图片会显示在这里，点击复制按钮即可获取链接')"
            />
            <div v-else class="history-list">
              <article v-for="record in history" :key="record.id" class="history-item">
                <button
                  type="button"
                  class="history-thumb"
                  :disabled="!record.url || record.broken"
                  :title="record.url && !record.broken ? t('点击预览') : ''"
                  :aria-label="record.url && !record.broken ? t('点击预览') : undefined"
                  @click="previewImage(record.url, record.name)"
                >
                  <img
                    v-if="record.url && !record.broken"
                    :src="record.url"
                    :alt="record.name"
                    loading="lazy"
                    @error="record.broken = true"
                  />
                  <AppIcon v-else name="image" :stroke-width="1.6" />
                </button>
                <div class="history-info">
                  <span class="history-name" :title="record.name">{{ record.name }}</span>
                  <span class="history-meta">
                    {{ record.providerName || record.provider }} · {{ formatBytes(record.size) }} ·
                    {{ record.uploadedAt ? formatRelativeTime(record.uploadedAt) : t('未知时间') }}
                  </span>
                </div>
                <div class="history-item-actions">
                  <AppButton
                    icon
                    size="sm"
                    :class="{ active: copiedId === record.id }"
                    :title="t('复制链接')"
                    @click="copyRecord(record)"
                  >
                    <AppIcon name="copy" :size="14" />
                  </AppButton>
                  <AppButton icon size="sm" :title="t('打开链接')" @click="openRecord(record)">
                    <AppIcon name="external-link" size="14" />
                  </AppButton>
                  <AppButton
                    icon
                    variant="danger"
                    size="sm"
                    :title="t('删除记录')"
                    @click="requestRemoveRecord(record)"
                  >
                    <AppIcon name="trash" :size="14" />
                  </AppButton>
                </div>
              </article>
              <AppButton
                v-if="historyHasMore"
                size="sm"
                class="history-more"
                :disabled="historyLoading"
                @click="loadMoreHistory"
              >
                {{ historyLoading ? t('加载中…') : t('加载更多') }}
              </AppButton>
            </div>
          </div>
        </section>
      </div>
    </div>
    <MessageDialog
      :visible="confirmVisible"
      type="confirm"
      :title="confirmTitle"
      :message="confirmMessage"
      @confirm="handleConfirm"
      @cancel="pendingConfirm = null"
      @close="pendingConfirm = null"
    />
  </PageLayout>
</template>

<script setup lang="ts">
import { PageLayout, MessageDialog, AppSelect, AppIcon, AppButton, AppSwitch, EmptyState } from '@/components'
import { previewImage } from '@/composables'
import { t } from '@/i18n'
import { formatBytes } from '@shared/format'
import { formatRelativeTime } from '@/utils/format'
import { useImageHostHistory } from './image-hosting/useImageHostHistory'
import { useImageHostSettings } from './image-hosting/useImageHostSettings'
import { useImageLinkCopy } from './image-hosting/useImageLinkCopy'
import { useImageHostUpload } from './image-hosting/useImageHostUpload'

const {
  history,
  historyTotal,
  historyHasMore,
  historyLoading,
  pendingConfirm,
  confirmVisible,
  confirmTitle,
  confirmMessage,
  applyHistoryPage,
  loadMoreHistory,
  requestRemoveRecord,
  requestClearHistory,
  handleConfirm
} = useImageHostHistory()

const {
  settings,
  saving,
  loading,
  activeMeta,
  providerOptions,
  activeConfigured,
  missingLabels,
  persistSettings,
  onProviderSelect,
  onRenameChange,
  openConfig
} = useImageHostSettings({ applyHistoryPage })

const { linkFormats, copiedId, setLinkFormat, copyTask, copyRecord, openRecord } = useImageLinkCopy({
  settings,
  persistSettings
})

const {
  tasks,
  uploading,
  dragging,
  maxSizeLabel,
  taskStatusLabel,
  uploadClipboard,
  chooseFiles,
  onDragEnter,
  onDragLeave,
  onDrop
} = useImageHostUpload({ settings, activeMeta, activeConfigured, missingLabels, applyHistoryPage, loading })
</script>

<style scoped lang="scss" src="./image-hosting/styles/image-hosting.scss"></style>
