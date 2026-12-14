<template>
  <div class="collection-editor">
    <div class="editor-toolbar">
      <span class="editor-hint"
        >{{ redisTypeLabel(type) }} · {{ t('共 {count} 项', { count: value.total ?? 0 }) }}</span
      >
      <div v-if="matchable" class="match-input">
        <AppInput
          v-model="matchDraft"
          size="sm"
          prefix-icon="search"
          clearable
          mono
          :placeholder="t('匹配模式')"
          @keydown.enter="applyMatch"
        />
      </div>
      <div class="toolbar-spacer" />
      <AppButton v-if="type !== 'stream'" size="sm" variant="secondary" :disabled="page.readOnly" @click="toggleAdd">
        <AppIcon name="plus" />
        <span>{{ t('添加') }}</span>
      </AppButton>
      <AppButton icon size="sm" :title="t('刷新')" @click="page.browser.reloadSelection()">
        <AppIcon name="refresh" />
      </AppButton>
    </div>

    <div v-if="addOpen" class="add-form">
      <AppInput v-if="type === 'hash'" v-model="addField" size="sm" mono :placeholder="t('字段名')" />
      <AppInput v-model="addValue" size="sm" mono :placeholder="t('值')" @keydown.enter="submitAdd" />
      <AppInput v-if="type === 'zset'" v-model="addScore" size="sm" mono type="number" :placeholder="t('分数')" />
      <AppSelect
        v-if="type === 'list'"
        :model-value="addSide"
        :options="sideOptions"
        size="sm"
        class="side-select"
        @update:model-value="addSide = $event"
      />
      <AppButton size="sm" variant="primary" @click="submitAdd">{{ t('保存') }}</AppButton>
      <AppButton size="sm" variant="ghost" @click="addOpen = false">{{ t('取消') }}</AppButton>
    </div>

    <div class="collection-rows">
      <template v-for="(item, index) in value.items" :key="entryKey(item)">
        <div class="collection-row" :class="{ editing: editingKey === entryKey(item) }">
          <template v-if="editingKey === entryKey(item)">
            <span v-if="type === 'hash'" class="row-primary mono">{{ item.field }}</span>
            <span v-else-if="type === 'list'" class="row-index">{{ item.index }}</span>
            <span v-else-if="type === 'zset'" class="row-score">
              <AppInput v-model="editScore" size="xs" mono type="number" class="score-input" />
            </span>
            <AppInput v-model="editValue" size="xs" mono class="row-value-input" @keydown.enter="saveEdit(item)" />
            <div class="row-actions">
              <AppButton icon size="xs" variant="primary" :title="t('保存')" @click="saveEdit(item)">
                <AppIcon name="check" />
              </AppButton>
              <AppButton icon size="xs" variant="ghost" :title="t('取消')" @click="editingKey = ''">
                <AppIcon name="close" />
              </AppButton>
            </div>
          </template>

          <template v-else-if="type === 'hash'">
            <span class="row-primary mono" :title="item.field">{{ item.field }}</span>
            <span class="row-value mono" :title="item.value">{{ item.value }}</span>
            <div class="row-actions">
              <AppButton icon size="xs" :title="t('编辑')" :disabled="page.readOnly" @click="beginEdit(item)">
                <AppIcon name="edit" />
              </AppButton>
              <AppButton icon size="xs" :title="t('删除字段')" :disabled="page.readOnly" @click="removeItem(item)">
                <AppIcon name="trash" />
              </AppButton>
            </div>
          </template>

          <template v-else-if="type === 'list'">
            <span class="row-index">{{ item.index }}</span>
            <span class="row-value mono" :title="item.value">{{ item.value }}</span>
            <div class="row-actions">
              <AppButton icon size="xs" :title="t('编辑')" :disabled="page.readOnly" @click="beginEdit(item)">
                <AppIcon name="edit" />
              </AppButton>
              <AppButton
                icon
                size="xs"
                :title="t('删除元素')"
                :disabled="page.readOnly"
                @click="removeItem(item, index)"
              >
                <AppIcon name="trash" />
              </AppButton>
            </div>
          </template>

          <template v-else-if="type === 'set'">
            <span class="row-value mono" :title="item.value">{{ item.value }}</span>
            <div class="row-actions">
              <AppButton icon size="xs" :title="t('删除元素')" :disabled="page.readOnly" @click="removeItem(item)">
                <AppIcon name="trash" />
              </AppButton>
            </div>
          </template>

          <template v-else-if="type === 'zset'">
            <span class="row-score mono">{{ item.score }}</span>
            <span class="row-value mono" :title="item.value">{{ item.value }}</span>
            <div class="row-actions">
              <AppButton icon size="xs" :title="t('编辑分数')" :disabled="page.readOnly" @click="beginEdit(item)">
                <AppIcon name="edit" />
              </AppButton>
              <AppButton icon size="xs" :title="t('删除成员')" :disabled="page.readOnly" @click="removeItem(item)">
                <AppIcon name="trash" />
              </AppButton>
            </div>
          </template>

          <template v-else-if="type === 'stream'">
            <span class="stream-id mono">{{ item.id }}</span>
            <div class="stream-fields">
              <span v-for="pair in item.fields" :key="pair.field" class="stream-field">
                <em>{{ pair.field }}</em>
                <b class="mono">{{ pair.value }}</b>
              </span>
            </div>
          </template>
        </div>
      </template>

      <div v-if="!value.items.length && !page.browser.valueLoading" class="rows-empty">
        {{ t('暂无元素') }}
      </div>
    </div>

    <div class="collection-footer">
      <AppButton
        v-if="value.cursor && value.cursor !== '0'"
        size="sm"
        variant="secondary"
        :disabled="page.browser.valueLoading"
        @click="loadMore"
      >
        {{ page.browser.valueLoading ? t('加载中…') : t('加载更多') }}
      </AppButton>
      <span v-else-if="value.items.length" class="footer-hint">{{
        t('已加载全部 {count} 项', { count: value.items.length })
      }}</span>
      <span class="toolbar-spacer" />
      <span v-if="matchApplied" class="footer-hint">{{ t('已按模式过滤') }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue'
import { t } from '@/i18n'
import { AppButton, AppIcon, AppInput, AppSelect } from '@/components'
import { REDIS_PAGE_KEY } from '../redisState'
import { redisTypeLabel } from '../redisFormat'

const props = defineProps({
  type: { type: String, required: true }
})

const page: any = inject(REDIS_PAGE_KEY)

const value = computed(() => page.browser.value)
const matchable = computed(() => ['hash', 'set', 'zset'].includes(props.type))
const matchDraft = ref(page.browser.valueMatch || '')
const matchApplied = computed(() => Boolean(page.browser.valueMatch))

const editingKey = ref('')
const editValue = ref('')
const editScore = ref('')
const addOpen = ref(false)
const addField = ref('')
const addValue = ref('')
const addScore = ref('0')
const addSide = ref('right')

const sideOptions = [
  { value: 'right', label: t('尾部插入') },
  { value: 'left', label: t('头部插入') }
]

watch(
  () => page.browser.selectedKey,
  () => {
    editingKey.value = ''
    addOpen.value = false
    matchDraft.value = ''
  }
)

function entryKey(item, index = 0) {
  if (props.type === 'hash') return `h:${item.field}`
  if (props.type === 'list') return `l:${item.index}`
  if (props.type === 'set') return `s:${item.value}`
  if (props.type === 'zset') return `z:${item.value}`
  if (props.type === 'stream') return `x:${item.id}`
  return `i:${index}`
}

function beginEdit(item) {
  editingKey.value = entryKey(item)
  editValue.value = String(item.value ?? '')
  editScore.value = String(item.score ?? '0')
}

async function saveEdit(item) {
  let payload = null
  if (props.type === 'hash') payload = { action: 'hashSet', field: item.field, value: editValue.value }
  else if (props.type === 'list') payload = { action: 'listSet', index: item.index, value: editValue.value }
  else if (props.type === 'zset') payload = { action: 'zsetAdd', value: item.value, score: editScore.value }
  if (!payload) return
  const success = await page.browser.mutate(payload, { message: t('已保存') })
  if (success) {
    editingKey.value = ''
    await page.browser.reloadSelection()
  }
}

async function removeItem(item, index?) {
  let payload = null
  if (props.type === 'hash') payload = { action: 'hashDel', field: item.field }
  else if (props.type === 'list') payload = { action: 'listRemove', index: item.index ?? index }
  else if (props.type === 'set') payload = { action: 'setRemove', value: item.value }
  else if (props.type === 'zset') payload = { action: 'zsetRemove', value: item.value }
  if (!payload) return
  const success = await page.browser.mutate(payload, { message: t('已删除') })
  if (success) await page.browser.reloadSelection()
}

function toggleAdd() {
  addOpen.value = !addOpen.value
  addField.value = ''
  addValue.value = ''
  addScore.value = '0'
  addSide.value = 'right'
}

async function submitAdd() {
  let payload = null
  if (props.type === 'hash') {
    if (!addField.value.trim()) {
      page.showError(t('字段名不能为空'))
      return
    }
    payload = { action: 'hashSet', field: addField.value, value: addValue.value }
  } else if (props.type === 'list') {
    payload = { action: addSide.value === 'left' ? 'listPushLeft' : 'listPushRight', value: addValue.value }
  } else if (props.type === 'set') {
    payload = { action: 'setAdd', value: addValue.value }
  } else if (props.type === 'zset') {
    payload = { action: 'zsetAdd', value: addValue.value, score: addScore.value }
  }
  if (!payload) return
  const success = await page.browser.mutate(payload, { message: t('已添加') })
  if (success) {
    addOpen.value = false
    await page.browser.reloadSelection()
  }
}

function applyMatch() {
  page.browser.valueMatch = matchDraft.value.trim()
  void page.browser.loadValue({ reset: true })
}

function loadMore() {
  void page.browser.loadValue({ reset: false })
}
</script>
