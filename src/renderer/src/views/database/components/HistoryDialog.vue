<template>
  <div
    v-if="historyDialog.show"
    v-modal-shell="closeHistoryDialog"
    class="dialog-overlay"
    @click.self="closeHistoryDialog"
  >
    <div class="dialog dialog-wide">
      <div class="dialog-header">
        <h3>{{ t('查询历史与片段') }}</h3>
        <AppButton icon size="sm" :title="t('关闭')" @click="closeHistoryDialog">
          <AppIcon name="close" />
        </AppButton>
      </div>
      <div class="dialog-tabs">
        <div
          :class="['dialog-tab', { active: historyDialog.section === 'history' }]"
          @click="historyDialog.section = 'history'"
        >
          {{ t('查询历史 (') }}{{ historyTotal }})
        </div>
        <div
          :class="['dialog-tab', { active: historyDialog.section === 'snippets' }]"
          @click="historyDialog.section = 'snippets'"
        >
          {{ t('SQL 片段 (') }}{{ querySnippets.length }})
        </div>
      </div>
      <div class="dialog-content history-dialog-content">
        <AppInput v-model="historyDialog.keyword" type="text" :placeholder="t('筛选 SQL、注释或数据库名')" />
        <div v-if="historyDialog.section === 'history'" class="history-list">
          <div v-if="filteredHistory.length === 0" class="history-empty">{{ t('暂无查询历史') }}</div>
          <div v-for="item in filteredHistory" :key="item.id" class="history-item">
            <pre class="history-sql" @click="loadSqlIntoEditor(item.sql)">{{ item.sql }}</pre>
            <div class="history-meta">
              <span :class="['history-status', item.success ? 'success' : 'error']">
                {{ item.success ? t('成功') : t('失败') }}
              </span>
              <span>{{ item.database || '-' }}</span>
              <span>{{ item.duration }}ms</span>
              <span>{{ formatTime(item.createdAt) }}</span>
            </div>
            <div class="history-actions">
              <AppButton size="xs" @click="loadSqlIntoEditor(item.sql)">
                {{ t('载入编辑器') }}
              </AppButton>
              <AppButton size="xs" @click="copySql(item.sql)">{{ t('复制') }}</AppButton>
              <AppButton size="xs" @click="saveSnippetSql(item.sql)">{{ t('存为片段') }}</AppButton>
              <AppButton size="xs" class="danger" @click="removeHistoryItem(item.id)">
                {{ t('删除') }}
              </AppButton>
            </div>
          </div>
          <AppButton v-if="historyHasMore" class="history-more" :disabled="historyLoading" @click="loadMoreHistory">
            {{ historyLoading ? t('加载中…') : t('加载更多') }}
          </AppButton>
        </div>
        <div v-else class="history-list">
          <div class="snippet-folder-bar">
            <button :class="['folder-chip', { active: !activeFolder }]" @click="selectFolder('')">
              {{ t('全部 (') }}{{ querySnippets.length }})
            </button>
            <button
              v-for="folder in snippetFolders"
              :key="folder"
              :class="['folder-chip', { active: activeFolder === folder }]"
              @click="selectFolder(folder)"
            >
              {{ folder }} ({{ folderCounts[folder] }})
            </button>
            <AppButton size="xs" class="snippet-folder-create" @click="createSnippetFolder">
              {{ t('新建收藏夹') }}
            </AppButton>
          </div>
          <div v-if="activeFolder" class="snippet-folder-hint">{{ t('新保存的片段将归入「') }}{{ activeFolder }}」</div>
          <div v-if="filteredSnippets.length === 0" class="history-empty">{{ t('暂无 SQL 片段') }}</div>
          <div v-for="item in filteredSnippets" :key="item.id" class="history-item">
            <div class="snippet-head">
              <div class="snippet-name">{{ item.name }}</div>
              <AppSelect
                size="sm"
                :model-value="item.folder || ''"
                :title="t('移动到收藏夹')"
                :options="[{ value: '', label: t('未分组') }, ...snippetFolders]"
                @change="(value) => changeFolder(item, value)"
              />
            </div>
            <pre class="history-sql" @click="loadSqlIntoEditor(item.sql)">{{ item.sql }}</pre>
            <div class="history-meta">
              <span v-if="item.folder" class="snippet-folder-tag">{{ item.folder }}</span>
              <span>{{ formatTime(item.createdAt) }}</span>
            </div>
            <div class="history-actions">
              <AppButton size="xs" @click="loadSqlIntoEditor(item.sql)">
                {{ t('载入编辑器') }}
              </AppButton>
              <AppButton size="xs" @click="copySql(item.sql)">{{ t('复制') }}</AppButton>
              <AppButton size="xs" class="danger" @click="deleteSnippet(item.id)">{{ t('删除') }}</AppButton>
            </div>
          </div>
        </div>
      </div>
      <div class="dialog-footer">
        <div class="dialog-footer-left">
          <AppButton v-if="historyDialog.section === 'history'" :disabled="historyTotal === 0" @click="clearHistory">
            {{ t('清空历史') }}
          </AppButton>
        </div>
        <AppButton variant="primary" @click="closeHistoryDialog">{{ t('关闭') }}</AppButton>
      </div>
    </div>
  </div>
</template>

<script setup>
import { t } from '@/i18n'
import { computed, inject } from 'vue'

import AppIcon from '@/components/AppIcon.vue'
import AppButton from '@/components/AppButton.vue'
import AppInput from '@/components/AppInput.vue'
import AppSelect from '@/components/AppSelect.vue'
const databaseStore = inject('database')
const {
  clearHistory,
  closeHistoryDialog,
  copySql,
  createSnippetFolder,
  deleteSnippet,
  historyDialog,
  historyHasMore,
  historyLoading,
  historyTotal,
  loadMoreHistory,
  loadSqlIntoEditor,
  queryHistory,
  querySnippets,
  snippetFolders: snippetFolderList,
  removeHistoryItem,
  saveSnippetSql,
  setSnippetFolder
} = databaseStore

const filteredHistory = computed(() => {
  const keyword = historyDialog.value.keyword.trim().toLowerCase()
  if (!keyword) return queryHistory.value
  return queryHistory.value.filter(
    (item) =>
      String(item.sql || '')
        .toLowerCase()
        .includes(keyword) ||
      String(item.database || '')
        .toLowerCase()
        .includes(keyword) ||
      String(item.connectionName || '')
        .toLowerCase()
        .includes(keyword)
  )
})

const activeFolder = computed(() => historyDialog.value.folder || '')

const snippetFolders = computed(() => {
  const folders = []
  const push = (value) => {
    const folder = String(value || '').trim()
    if (folder && !folders.includes(folder)) folders.push(folder)
  }
  for (const folder of snippetFolderList.value || []) push(folder)
  for (const item of querySnippets.value) push(item.folder)
  return folders
})

const folderCounts = computed(() => {
  const counts = {}
  for (const item of querySnippets.value) {
    const folder = String(item.folder || '').trim()
    if (!folder) continue
    counts[folder] = (counts[folder] || 0) + 1
  }
  return counts
})

const filteredSnippets = computed(() => {
  const keyword = historyDialog.value.keyword.trim().toLowerCase()
  const folder = activeFolder.value
  return querySnippets.value.filter((item) => {
    if (folder && String(item.folder || '').trim() !== folder) return false
    if (!keyword) return true
    return (
      String(item.name || '')
        .toLowerCase()
        .includes(keyword) ||
      String(item.sql || '')
        .toLowerCase()
        .includes(keyword) ||
      String(item.folder || '')
        .toLowerCase()
        .includes(keyword)
    )
  })
})

function selectFolder(folder) {
  historyDialog.value.folder = folder
}

function changeFolder(item, folder) {
  setSnippetFolder(item.id, folder)
  if (activeFolder.value && activeFolder.value !== folder) {
    historyDialog.value.folder = folder
  }
}

function formatTime(timestamp) {
  if (!timestamp) return ''
  return new Date(timestamp).toLocaleString('zh-CN', { hour12: false })
}
</script>
