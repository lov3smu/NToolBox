<template>
  <Teleport to="body">
    <div
      v-if="visible"
      class="search-overlay"
      :class="`is-${sizeClass}`"
      @click.self="close"
      @keydown="onOverlayKeydown"
    >
      <div ref="modalRef" class="search-modal" role="dialog" aria-modal="true" :aria-label="t('全局搜索')">
        <div class="search-input-wrapper">
          <AppIcon name="search" class="search-icon" />
          <AppInput
            ref="searchInput"
            v-model="searchQuery"
            plain
            type="text"
            class="search-input"
            :placeholder="t('搜索工具或命令...')"
            @input="onInput"
            @paste="onPaste"
            @keydown.down="navigateDown"
            @keydown.up="navigateUp"
            @keydown.enter="selectCurrent($event)"
          />
          <span class="search-shortcut">ESC</span>
        </div>
        <div v-if="quickFinding" class="quick-card">
          <div class="quick-head">
            <span class="quick-kind">{{ t(QUICK_KIND_LABELS[quickFinding.kind]) }}</span>
            <span class="quick-size">{{ t('{p0} 字符', { p0: quickFinding.size }) }}</span>
            <span class="quick-spacer" />
            <button type="button" class="quick-close" :title="t('清空')" @click="dismissQuick">×</button>
          </div>
          <div class="quick-body">
            <span
              v-if="quickFinding.kind === 'color'"
              class="quick-swatch"
              :style="{ background: quickFinding.payload.hex }"
            />
            <div class="quick-details">
              <div v-for="item in quickDetails" :key="item.label" class="quick-row">
                <span class="quick-row-label">{{ item.label }}</span>
                <span class="quick-row-value">{{ item.value }}</span>
              </div>
            </div>
            <pre v-if="quickPreview" class="quick-pre">{{ quickPreview }}</pre>
          </div>
          <div class="quick-actions">
            <AppButton v-if="quickFinding.send" type="button" variant="primary" size="sm" @click="openQuickTarget">
              {{ t('发送到 {p0}', { p0: quickTargetName }) }}
            </AppButton>
            <AppButton type="button" size="sm" @click="copyQuick">
              {{ quickCopied ? t('已复制') : t('复制') }}
            </AppButton>
          </div>
        </div>
        <div
          v-if="pendingAction"
          class="confirm-card"
          :class="`is-${pendingAction.risk}`"
          role="alertdialog"
          :aria-label="t('确认执行操作')"
        >
          <div class="confirm-head">
            <span class="confirm-risk" :class="`is-${pendingAction.risk}`">
              {{ riskLabel(pendingAction.risk) }}
            </span>
            <span class="confirm-title">{{ t(pendingAction.title) }}</span>
          </div>
          <div v-if="pendingAction.subtitle" class="confirm-desc">{{ t(pendingAction.subtitle) }}</div>
          <div class="confirm-hint">
            {{ pendingAction.confirmHint ? t(pendingAction.confirmHint) : t('该操作会修改配置或数据，请确认后执行') }}
          </div>
          <div class="confirm-actions">
            <AppButton type="button" size="sm" @click="cancelPending">
              {{ t('取消 (Esc)') }}
            </AppButton>
            <AppButton
              type="button"
              size="sm"
              :variant="pendingAction.risk === 'destructive' ? 'danger' : 'primary'"
              @click="confirmPending"
            >
              {{ t('确认执行 (Enter)') }}
            </AppButton>
          </div>
        </div>
        <div v-if="recentTools.length > 0 && !searchQuery.trim() && activeCategory === 'all'" class="recent-section">
          <div class="section-title">{{ t('最近使用') }}</div>
          <div class="recent-tools">
            <button
              v-for="tool in recentTools"
              :key="tool.path"
              type="button"
              class="recent-tool-item"
              :title="t(tool.description)"
              @click="selectTool(tool)"
            >
              <span class="tool-icon" v-html="tool.icon" />
              <span class="recent-tool-name">{{ t(tool.name) }}</span>
            </button>
          </div>
        </div>
        <div v-if="categoryTabs.length > 1" class="search-categories" role="tablist" :aria-label="t('搜索分类')">
          <button
            v-for="category in categoryTabs"
            :key="category.id"
            type="button"
            role="tab"
            class="search-category"
            :class="{ active: activeCategory === category.id }"
            :aria-selected="activeCategory === category.id"
            @click="setCategory(category.id)"
          >
            {{ t(category.label) }}
            <span class="search-category-count">{{ category.count }}</span>
          </button>
        </div>
        <div v-if="groupedActions.length > 0" class="all-tools-section">
          <div class="section-title">{{ resultsTitle }}</div>
          <div ref="resultsRef" class="search-results">
            <template v-for="group in groupedActions" :key="group.id">
              <div v-if="showGroupTitle(group)" class="search-group-title">
                {{ t(group.label) }}
                <span class="search-group-count">{{ group.items.length }}</span>
              </div>
              <div
                v-for="entry in group.items"
                :key="entry.action.id"
                class="search-result-item"
                :class="{ active: activeIndex === entry.index }"
                @click="selectEntry(entry.action)"
                @mouseenter="activeIndex = entry.index"
              >
                <div class="tool-icon" v-html="entry.action.icon" />
                <div class="tool-info">
                  <div class="tool-name">
                    {{ t(entry.action.title) }}
                    <span v-if="showKindBadge(entry.action)" class="action-kind">
                      {{ t(entry.action.categoryLabel || ACTION_GROUP_LABELS[entry.action.group]) }}
                    </span>
                    <span
                      v-if="entry.action.risk && entry.action.risk !== 'read'"
                      class="action-risk"
                      :class="`is-${entry.action.risk}`"
                    >
                      {{ riskLabel(entry.action.risk) }}
                    </span>
                  </div>
                  <div v-if="entry.action.subtitle" class="tool-desc">
                    {{ t(entry.action.subtitle) }}
                  </div>
                </div>
              </div>
            </template>
          </div>
        </div>
        <div v-else class="search-empty">
          <span>{{ t('未找到匹配的结果') }}</span>
        </div>
        <div v-if="matchedActions.length > 0 || pendingAction" class="search-footer">
          <span class="search-footer-count">{{ t('{p0} 项结果', { p0: matchedActions.length }) }}</span>
          <span v-if="pendingAction">{{ t('Enter 确认 · Esc 取消') }}</span>
          <span v-else-if="messageSearching">{{ t('正在搜索消息...') }}</span>
          <span v-else>{{ t('↑↓ 选择 · Enter 打开 · Esc 关闭') }}</span>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { normalizeComponentSize } from '@/constants/ui'
import type { SearchModalProps, SearchModalEmits } from './types'
import { computed } from 'vue'
import { t } from '@/i18n'
import { ACTION_RISK_LABELS } from '@shared/smartSearch'

import AppIcon from '@/components/base/AppIcon/AppIcon.vue'
import AppButton from '@/components/base/AppButton/AppButton.vue'
import AppInput from '@/components/base/AppInput/AppInput.vue'

import { useSearchModal } from './useSearchModal'

const props = withDefaults(defineProps<SearchModalProps>(), {
  visible: false,
  size: 'md'
})

const sizeClass = computed(() => normalizeComponentSize(props.size))

function riskLabel(risk) {
  return t(ACTION_RISK_LABELS[risk] || '写入')
}

const emit = defineEmits<SearchModalEmits>()

const {
  ACTION_GROUP_LABELS,
  QUICK_KIND_LABELS,
  activeCategory,
  activeIndex,
  categoryTabs,
  close,
  copyQuick,
  dismissQuick,
  groupedActions,
  matchedActions,
  messageSearching,
  modalRef,
  navigateDown,
  navigateUp,
  onInput,
  onOverlayKeydown,
  onPaste,
  openQuickTarget,
  pendingAction,
  quickCopied,
  quickDetails,
  quickFinding,
  quickPreview,
  quickTargetName,
  recentTools,
  resultsRef,
  resultsTitle,
  searchInput,
  searchQuery,
  selectCurrent,
  selectEntry,
  confirmPending,
  cancelPending,
  selectTool,
  setCategory,
  showGroupTitle,
  showKindBadge
} = useSearchModal(props, emit)
</script>

<style scoped lang="scss" src="./styles/search-modal.scss"></style>
