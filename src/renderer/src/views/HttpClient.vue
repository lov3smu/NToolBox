<template>
  <PageLayout tool-path="/http-client">
    <div class="page-body http-workbench" @keydown="onWorkbenchKeydown">
      <aside class="panel http-side">
        <div class="panel-header http-side-head">
          <span class="panel-title">{{ t('工作区') }}</span>
          <div class="devt-tabs http-side-tabs">
            <button
              type="button"
              class="devt-tab"
              :class="{ 'is-active': sideTab === 'collections' }"
              :aria-pressed="sideTab === 'collections'"
              @click="sideTab = 'collections'"
            >
              {{ t('集合') }}
            </button>
            <button
              type="button"
              class="devt-tab"
              :class="{ 'is-active': sideTab === 'history' }"
              :aria-pressed="sideTab === 'history'"
              @click="sideTab = 'history'"
            >
              {{ t('历史') }}
            </button>
            <button
              type="button"
              class="devt-tab"
              :class="{ 'is-active': sideTab === 'environment' }"
              :aria-pressed="sideTab === 'environment'"
              @click="sideTab = 'environment'"
            >
              {{ t('环境') }}
            </button>
          </div>
        </div>
        <div class="http-side-body">
          <template v-if="sideTab === 'collections'">
            <div class="devt-toolbar">
              <AppInput
                v-model="newCollectionName"
                size="sm"
                class="http-request-name"
                :placeholder="t('新建集合名称')"
                spellcheck="false"
                @keyup.enter="createCollection"
              />
              <AppButton type="button" size="sm" :disabled="!newCollectionName.trim()" @click="createCollection">
                {{ t('添加') }}
              </AppButton>
            </div>
            <EmptyState
              v-if="!clientState.collections.length"
              size="sm"
              :description="t('还没有保存的请求；填写请求后点击「保存请求」会创建默认集合')"
            />
            <div v-else class="http-collections">
              <div v-for="collection in clientState.collections" :key="collection.id" class="http-collection">
                <div class="http-collection-head">
                  <AppIcon name="folder-open" size="14" />
                  <span class="http-collection-name">{{ collection.name }}</span>
                  <span class="devt-hint">{{ t('{p0} 个请求', { p0: collection.requests.length }) }}</span>
                  <AppButton
                    type="button"
                    icon
                    size="sm"
                    class="http-collection-delete"
                    :title="t('删除集合')"
                    @click="requestRemoveCollection(collection)"
                  >
                    <AppIcon name="trash" size="13" />
                  </AppButton>
                </div>
                <div v-if="!collection.requests.length" class="devt-hint http-collection-empty">
                  {{ t('集合为空') }}
                </div>
                <div
                  v-for="saved in collection.requests"
                  :key="saved.id"
                  class="http-saved-request"
                  role="button"
                  tabindex="0"
                  :title="saved.url"
                  @click="loadRequest(collection, saved)"
                  @keyup.enter="loadRequest(collection, saved)"
                >
                  <span class="http-method-tag">{{ saved.method }}</span>
                  <span class="http-saved-name">{{ saved.name }}</span>
                  <AppButton
                    type="button"
                    icon
                    size="sm"
                    :title="t('删除请求')"
                    @click.stop="removeRequest(collection, saved)"
                  >
                    <AppIcon name="trash" size="13" />
                  </AppButton>
                </div>
              </div>
            </div>
          </template>

          <template v-else-if="sideTab === 'history'">
            <div v-if="history.length" class="devt-toolbar">
              <span class="devt-hint">{{ t('最近请求') }}</span>
              <span class="devt-spacer" />
              <AppButton type="button" size="sm" @click="clearHistory">{{ t('清空历史') }}</AppButton>
            </div>
            <EmptyState v-if="!history.length" size="sm" :description="t('发送请求后会记录在这里')" />
            <div v-else class="http-history-list">
              <button
                v-for="(entry, index) in history"
                :key="`${entry.method}-${entry.url}-${index}`"
                type="button"
                class="http-history-row"
                :title="`${entry.method} ${entry.url}`"
                @click="applyHistory(entry)"
              >
                <span class="http-method-tag">{{ entry.method }}</span>
                <span class="http-history-url">{{ entry.url }}</span>
              </button>
            </div>
          </template>

          <template v-else>
            <div class="http-env-editor">
              <div class="devt-toolbar">
                <AppSelect
                  size="sm"
                  class="http-env-select"
                  :model-value="clientState.activeEnvironmentId"
                  :options="environmentOptions"
                  @update:model-value="setActiveEnvironment"
                />
                <AppButton type="button" size="sm" @click="addEnvironment">
                  {{ t('新建环境') }}
                </AppButton>
                <AppButton type="button" size="sm" :disabled="!activeEnvironment" @click="removeEnvironment">
                  {{ t('删除当前环境') }}
                </AppButton>
              </div>
              <div class="devt-toolbar">
                <AppInput
                  v-model="environmentName"
                  size="sm"
                  class="http-env-name"
                  :placeholder="t('环境名称')"
                  spellcheck="false"
                  :disabled="!activeEnvironment"
                />
                <AppButton type="button" size="sm" @click="importProjectEnvironment">
                  {{ t('从项目导入') }}
                </AppButton>
              </div>
              <AppTextarea
                v-model="variablesText"
                class="devt-textarea http-vars-textarea"
                :placeholder="activeEnvironment ? t('baseUrl=https://api.example.com') : t('先新建或选择一个环境')"
                :disabled="!activeEnvironment"
                spellcheck="false"
              />
              <div v-if="environmentLineError" class="devt-error">{{ environmentLineError }}</div>
              <span class="devt-hint">{{ envPanelHint }}</span>
            </div>
          </template>
        </div>
      </aside>

      <div class="http-main">
        <section class="panel http-request-panel">
          <div class="panel-header">
            <span class="panel-title">{{ t('请求') }}</span>
            <span class="panel-hint">{{ t('按 Ctrl/Cmd + Enter 发送') }}</span>
          </div>
          <div class="panel-body devt-stack">
            <div class="http-request-bar">
              <AppSelect
                class="http-method-select"
                size="sm"
                :model-value="method"
                :options="methodOptions"
                :disabled="sending"
                @update:model-value="method = $event"
              />
              <AppInput
                v-model="url"
                size="sm"
                class="devt-url-input"
                type="text"
                :placeholder="t('输入请求地址，例如 https://api.example.com/users')"
                spellcheck="false"
                @keyup.enter="send"
              />
              <AppButton
                type="button"
                variant="primary"
                size="sm"
                class="http-send-btn"
                :disabled="sending"
                @click="send"
              >
                {{ sending ? t('请求中…') : t('发送请求') }}
              </AppButton>
            </div>
            <div class="devt-toolbar">
              <span class="devt-op-label">{{ t('环境') }}</span>
              <AppSelect
                size="sm"
                class="http-env-select"
                :model-value="clientState.activeEnvironmentId"
                :options="environmentOptions"
                @update:model-value="setActiveEnvironment"
              />
              <label class="devt-timeout">
                {{ t('超时') }}
                <AppInput v-model.number="timeoutSeconds" size="sm" type="number" min="1" max="120" />
                <span>s</span>
              </label>
              <span class="devt-spacer" />
              <span class="devt-hint">{{ t('用 {p0} 引用环境变量', { p0: VARIABLE_SAMPLE }) }}</span>
              <CopyButton
                :text="curlCommand"
                :label="t('复制 cURL')"
                :success-message="t('已复制 cURL 命令')"
                variant="secondary"
                size="sm"
              />
              <AppButton type="button" size="sm" @click="saveOpen = !saveOpen">
                {{ t('保存请求') }}
              </AppButton>
            </div>
            <div v-if="saveOpen" class="devt-toolbar http-save-row">
              <AppInput
                v-model="requestName"
                size="sm"
                class="http-request-name"
                :placeholder="t('请求名称（默认取地址）')"
                spellcheck="false"
              />
              <AppSelect
                size="sm"
                class="http-collection-select"
                :model-value="targetCollectionId"
                :options="collectionOptions"
                @update:model-value="targetCollectionId = $event"
              />
              <AppButton type="button" variant="primary" size="sm" :disabled="!url.trim()" @click="saveRequest">
                {{ t('保存') }}
              </AppButton>
              <AppButton type="button" size="sm" @click="saveOpen = false">
                {{ t('取消') }}
              </AppButton>
            </div>
          </div>
        </section>

        <section class="panel http-options-panel">
          <div class="panel-header">
            <div class="devt-tabs">
              <button
                type="button"
                class="devt-tab"
                :class="{ 'is-active': requestTab === 'headers' }"
                :aria-pressed="requestTab === 'headers'"
                @click="requestTab = 'headers'"
              >
                {{ t('请求头') }}
                <span v-if="requestHeaderCount" class="http-tab-count">{{ requestHeaderCount }}</span>
              </button>
              <button
                type="button"
                class="devt-tab"
                :class="{ 'is-active': requestTab === 'body' }"
                :aria-pressed="requestTab === 'body'"
                @click="requestTab = 'body'"
              >
                {{ t('请求体') }}
              </button>
            </div>
            <span class="panel-hint http-options-hint">{{ optionsHint }}</span>
          </div>
          <div class="panel-body">
            <AppTextarea
              v-if="requestTab === 'headers'"
              v-model="headersText"
              class="devt-textarea http-options-textarea"
              spellcheck="false"
            />
            <AppTextarea
              v-else
              v-model="body"
              class="devt-textarea http-options-textarea"
              :disabled="bodyDisabled"
              :placeholder="bodyDisabled ? t('GET 与 HEAD 请求不包含请求体') : t('可选，支持 JSON、表单或纯文本')"
              spellcheck="false"
            />
          </div>
        </section>

        <section class="panel http-response-panel">
          <div class="panel-header">
            <span class="panel-title">{{ t('响应') }}</span>
            <span class="panel-hint">{{ responseHint }}</span>
          </div>
          <div class="panel-body">
            <div v-if="responseError" class="devt-error">{{ responseError }}</div>
            <EmptyState
              v-else-if="!response"
              size="sm"
              :description="sending ? t('正在等待响应…') : t('填写地址并发送请求后，这里会显示响应内容')"
            />
            <template v-else>
              <div class="devt-status">
                <span class="devt-status-badge" :class="statusClass">HTTP {{ response.status }}</span>
                <span class="devt-stats">
                  <span
                    >{{ t('用时') }} <strong>{{ response.elapsedMs }} ms</strong></span
                  >
                  <span
                    >{{ t('大小') }} <strong>{{ response.size }} B</strong></span
                  >
                  <span>{{ response.url }}</span>
                </span>
              </div>
              <div v-if="response.truncated" class="devt-note is-warning">{{ t('响应体超过 2 MB，已截断') }}</div>
              <div class="devt-toolbar">
                <div class="devt-tabs">
                  <button
                    type="button"
                    class="devt-tab"
                    :class="{ 'is-active': activeTab === 'body' }"
                    :aria-pressed="activeTab === 'body'"
                    @click="activeTab = 'body'"
                  >
                    {{ t('响应体') }}
                  </button>
                  <button
                    type="button"
                    class="devt-tab"
                    :class="{ 'is-active': activeTab === 'headers' }"
                    :aria-pressed="activeTab === 'headers'"
                    @click="activeTab = 'headers'"
                  >
                    {{ t('响应头') }}
                    <span v-if="headerEntries.length" class="http-tab-count">{{ headerEntries.length }}</span>
                  </button>
                </div>
                <span class="devt-spacer" />
                <template v-if="activeTab === 'body'">
                  <label class="devt-check">
                    <AppCheckbox v-model="pretty" />
                    {{ t('格式化 JSON') }}
                  </label>
                  <CopyButton :text="displayBody" :label="t('复制响应体')" variant="secondary" size="sm" />
                  <AppButton
                    type="button"
                    icon
                    size="sm"
                    :aria-label="t('AI 处理响应体')"
                    :title="t('AI 处理响应体')"
                    @click="openInlineAi"
                  >
                    <AppIcon name="bot" />
                  </AppButton>
                  <AppButton
                    type="button"
                    icon
                    size="sm"
                    :aria-label="t('发送到…')"
                    :title="t('发送到…')"
                    @click="openSendMenu($event)"
                  >
                    <AppIcon name="shuffle" />
                  </AppButton>
                </template>
              </div>
              <pre v-if="activeTab === 'body'" class="devt-code-block http-response-code">{{
                displayBody || t('响应体为空')
              }}</pre>
              <div v-else class="devt-headers http-response-headers">
                <div v-for="[name, value] in headerEntries" :key="name" class="devt-header-row">
                  <span class="devt-header-name">{{ name }}</span>
                  <span class="devt-header-value">{{ value }}</span>
                </div>
              </div>
            </template>
          </div>
        </section>
      </div>

      <MessageDialog
        :visible="Boolean(deletingCollection)"
        size="sm"
        type="confirm"
        :title="t('删除集合')"
        :message="t('将删除集合「{p0}」及其中的请求，此操作无法撤销。', { p0: deletingCollection?.name || '' })"
        @confirm="confirmRemoveCollection"
        @close="deletingCollection = null"
      />

      <SendToMenu
        :visible="sendMenu.show"
        :x="sendMenu.x"
        :y="sendMenu.y"
        :resource="sendResource"
        exclude-path="/http-client"
        @close="sendMenu.show = false"
        @sent="onSendDone"
      />

      <InlineAiDialog
        :visible="inlineAiVisible"
        :text="inlineAiText"
        context="code"
        :apply-label="t('用作请求体')"
        @apply="applyInlineAi"
        @close="inlineAiVisible = false"
      />
    </div>
  </PageLayout>
</template>

<script setup>
import AppIcon from '@/components/AppIcon.vue'
import AppButton from '@/components/AppButton.vue'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageLayout from '@/layouts/PageLayout.vue'
import { takeSendResource, useToast } from '@/composables'
import CopyButton from '@/components/CopyButton.vue'
import EmptyState from '@/components/EmptyState.vue'
import InlineAiDialog from '@/components/InlineAiDialog.vue'
import MessageDialog from '@/components/MessageDialog.vue'
import SendToMenu from '@/components/SendToMenu.vue'
import { t } from '@/i18n'
import { HTTP_HISTORY_KEY, HTTP_HISTORY_LIMIT, HTTP_METHODS, parseHeaderLines } from '@shared/httpClient'
import {
  HTTP_COLLECTION_LIMITS,
  createHttpItemId,
  findHttpEnvironment,
  formatHttpEnvironmentLines,
  normalizeHttpClientState,
  normalizeHttpRequest,
  parseHttpEnvironmentLines,
  substituteHttpVariables
} from '@shared/httpCollections'
import { httpRequest, profilesActiveEnvironment } from '@/api'
import '@/styles/dev-tools.css'
import AppCheckbox from '@/components/AppCheckbox.vue'
import AppInput from '@/components/AppInput.vue'
import AppSelect from '@/components/AppSelect.vue'
import AppTextarea from '@/components/AppTextarea.vue'

const HISTORY_KEY = HTTP_HISTORY_KEY
const HISTORY_LIMIT = HTTP_HISTORY_LIMIT
const STATE_KEY = 'ntb_http_client_state'
const DRAFT_KEY = 'ntb_http_draft'
const VARIABLE_SAMPLE = '{{变量名}}'
const DEFAULT_HEADERS = 'Accept: */*\nContent-Type: application/json'
const DEFAULT_TIMEOUT_SECONDS = 30

const { showError, showInfo, showSuccess, showWarning } = useToast()
const route = useRoute()
const router = useRouter()

const draft = loadDraft()
const method = ref(HTTP_METHODS.includes(draft?.method) ? draft.method : 'GET')
const url = ref(typeof draft?.url === 'string' ? draft.url : '')
const headersText = ref(typeof draft?.headersText === 'string' ? draft.headersText : DEFAULT_HEADERS)
const body = ref(typeof draft?.body === 'string' ? draft.body : '')
const timeoutSeconds = ref(clampTimeout(draft?.timeoutSeconds))
const sending = ref(false)
const response = ref(null)
const responseError = ref('')
const activeTab = ref('body')
const requestTab = ref('headers')
const sideTab = ref('collections')
const pretty = ref(true)
const history = ref(loadHistory())
const sendMenu = ref({ show: false, x: 0, y: 0 })
const sendResource = ref(null)
const inlineAiVisible = ref(false)
const inlineAiText = ref('')

const clientState = ref(loadClientState())
const environmentName = ref('')
const variablesText = ref('')
const environmentLineError = ref('')
const requestName = ref('')
const targetCollectionId = ref('')
const newCollectionName = ref('')
const saveOpen = ref(false)
const deletingCollection = ref(null)

const bodyDisabled = computed(() => method.value === 'GET' || method.value === 'HEAD')

const methodOptions = computed(() => HTTP_METHODS.map((item) => ({ value: item, label: item })))

const activeEnvironment = computed(() => findHttpEnvironment(clientState.value, clientState.value.activeEnvironmentId))

const environmentOptions = computed(() => [
  { value: '', label: t('无环境') },
  ...clientState.value.environments.map((environment) => ({ value: environment.id, label: environment.name }))
])

const envPanelHint = computed(() => t('每行一条 KEY=VALUE；{{secret:别名}} 由主进程在发送前替换'))

const collectionOptions = computed(() => [
  { value: '', label: t('默认集合') },
  ...clientState.value.collections.map((collection) => ({ value: collection.id, label: collection.name }))
])

const requestHeaderCount = computed(
  () =>
    headersText.value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#') && line.includes(':')).length
)

const optionsHint = computed(() =>
  requestTab.value === 'headers' ? t('请求头每行一条，格式为「名称: 值」') : t('可选，支持 JSON、表单或纯文本')
)

const responseHint = computed(() => {
  if (sending.value) return t('请求中…')
  if (responseError.value) return t('请求失败')
  if (!response.value) return t('等待请求')
  return `${response.value.contentType || t('未知类型')}`
})

const statusClass = computed(() => {
  const status = response.value?.status || 0
  if (status >= 200 && status < 300) return 'is-ok'
  if (status >= 400) return 'is-error'
  return 'is-warn'
})

const displayBody = computed(() => {
  if (!response.value) return ''
  const raw = response.value.body || ''
  if (!pretty.value) return raw
  try {
    return JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    return raw
  }
})

const headerEntries = computed(() => Object.entries(response.value?.headers || {}))

function clampTimeout(value) {
  const num = Number(value)
  if (!Number.isFinite(num) || num <= 0) return DEFAULT_TIMEOUT_SECONDS
  return Math.min(120, Math.max(1, Math.round(num)))
}

function loadDraft() {
  try {
    const parsed = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null')
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

let draftTimer = null

function persistDraft() {
  try {
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        method: method.value,
        url: url.value,
        headersText: headersText.value,
        body: body.value,
        timeoutSeconds: timeoutSeconds.value
      })
    )
  } catch {
    // 存储不可用时仅保留内存中的草稿
  }
}

watch([method, url, headersText, body, timeoutSeconds], () => {
  clearTimeout(draftTimer)
  draftTimer = setTimeout(persistDraft, 400)
})

function loadClientState() {
  try {
    return normalizeHttpClientState(JSON.parse(localStorage.getItem(STATE_KEY) || 'null'))
  } catch {
    return normalizeHttpClientState(null)
  }
}

function persistState() {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(clientState.value))
  } catch {
    // 存储不可用时仅保留内存状态
  }
}

function setActiveEnvironment(id) {
  clientState.value.activeEnvironmentId = typeof id === 'string' ? id : ''
  persistState()
}

watch(
  activeEnvironment,
  (environment) => {
    environmentName.value = environment?.name || ''
    variablesText.value = environment ? formatHttpEnvironmentLines(environment.variables) : ''
    environmentLineError.value = ''
  },
  { immediate: true }
)

watch([environmentName, variablesText], () => {
  const environment = activeEnvironment.value
  if (!environment) return
  const name = environmentName.value.trim()
  if (name) environment.name = name.slice(0, HTTP_COLLECTION_LIMITS.nameLength)
  const parsed = parseHttpEnvironmentLines(variablesText.value)
  if (parsed.ok) {
    environment.variables = parsed.variables
    environmentLineError.value = ''
  } else {
    environmentLineError.value = t('第 {p0} 行格式无效，应为 KEY=VALUE', { p0: parsed.errors.join('、') })
  }
  persistState()
})

function addEnvironment() {
  if (clientState.value.environments.length >= HTTP_COLLECTION_LIMITS.environments) {
    showWarning(t('最多保存 {p0} 个环境', { p0: HTTP_COLLECTION_LIMITS.environments }))
    return
  }
  const environment = {
    id: createHttpItemId('env'),
    name: t('环境 {p0}', { p0: clientState.value.environments.length + 1 }),
    variables: {}
  }
  clientState.value.environments.push(environment)
  clientState.value.activeEnvironmentId = environment.id
  sideTab.value = 'environment'
  persistState()
}

function removeEnvironment() {
  const environment = activeEnvironment.value
  if (!environment) return
  clientState.value.environments = clientState.value.environments.filter((item) => item.id !== environment.id)
  clientState.value.activeEnvironmentId = ''
  persistState()
  showInfo(t('已删除环境「{p0}」', { p0: environment.name }))
}

async function importProjectEnvironment() {
  const result = await profilesActiveEnvironment()
  if (!result?.success) {
    showWarning(result?.error || t('导入项目环境失败'))
    return
  }
  const environment = result.environment
  if (!environment) {
    showWarning(t('当前项目还没有可用环境，请先在项目与环境页面配置'))
    return
  }
  const name = (result.project?.name ? `${result.project.name} · ${environment.name}` : environment.name).slice(
    0,
    HTTP_COLLECTION_LIMITS.nameLength
  )
  let local = clientState.value.environments.find((item) => item.name === name)
  if (local) {
    local.variables = { ...environment.variables }
  } else {
    if (clientState.value.environments.length >= HTTP_COLLECTION_LIMITS.environments) {
      showWarning(t('最多保存 {p0} 个环境', { p0: HTTP_COLLECTION_LIMITS.environments }))
      return
    }
    local = { id: createHttpItemId('env'), name, variables: { ...environment.variables } }
    clientState.value.environments.push(local)
  }
  clientState.value.activeEnvironmentId = local.id
  sideTab.value = 'environment'
  persistState()
  showSuccess(t('已导入项目环境：{p0}', { p0: name }))
}

function createCollection() {
  const name = newCollectionName.value.trim()
  if (!name) return
  if (clientState.value.collections.some((collection) => collection.name === name)) {
    showWarning(t('已存在同名集合'))
    return
  }
  if (clientState.value.collections.length >= HTTP_COLLECTION_LIMITS.collections) {
    showWarning(t('最多保存 {p0} 个集合', { p0: HTTP_COLLECTION_LIMITS.collections }))
    return
  }
  const collection = {
    id: createHttpItemId('col'),
    name: name.slice(0, HTTP_COLLECTION_LIMITS.nameLength),
    requests: []
  }
  clientState.value.collections.push(collection)
  targetCollectionId.value = collection.id
  newCollectionName.value = ''
  persistState()
}

function requestRemoveCollection(collection) {
  deletingCollection.value = collection
}

function confirmRemoveCollection() {
  const collection = deletingCollection.value
  if (!collection) return
  clientState.value.collections = clientState.value.collections.filter((item) => item.id !== collection.id)
  if (targetCollectionId.value === collection.id) targetCollectionId.value = ''
  deletingCollection.value = null
  persistState()
  showInfo(t('已删除集合「{p0}」', { p0: collection.name }))
}

function ensureDefaultCollection() {
  const selected = clientState.value.collections.find((collection) => collection.id === targetCollectionId.value)
  if (selected) return selected
  const first = clientState.value.collections[0]
  if (first) {
    targetCollectionId.value = first.id
    return first
  }
  const collection = { id: createHttpItemId('col'), name: t('常用请求'), requests: [] }
  clientState.value.collections.push(collection)
  targetCollectionId.value = collection.id
  return collection
}

function saveRequest() {
  if (!url.value.trim()) {
    showWarning(t('请输入请求地址'))
    return
  }
  if (headersText.value.length > HTTP_COLLECTION_LIMITS.headersLength) {
    showWarning(t('请求头过长，最多保存 {p0} 字符', { p0: HTTP_COLLECTION_LIMITS.headersLength }))
    return
  }
  if (body.value.length > HTTP_COLLECTION_LIMITS.bodyLength) {
    showWarning(t('请求体过长，最多保存 {p0} 字符', { p0: HTTP_COLLECTION_LIMITS.bodyLength }))
    return
  }
  const collection = ensureDefaultCollection()
  const draftRequest = normalizeHttpRequest({
    name: requestName.value.trim() || url.value.trim(),
    method: method.value,
    url: url.value.trim(),
    headersText: headersText.value,
    body: body.value,
    timeoutSeconds: timeoutSeconds.value
  })
  if (!draftRequest) {
    showWarning(t('请输入请求地址'))
    return
  }
  const saved = { ...draftRequest }
  delete saved.id
  const existing = collection.requests.find((request) => request.name === saved.name)
  if (existing) {
    Object.assign(existing, saved)
  } else {
    if (collection.requests.length >= HTTP_COLLECTION_LIMITS.requestsPerCollection) {
      showWarning(t('每个集合最多保存 {p0} 个请求', { p0: HTTP_COLLECTION_LIMITS.requestsPerCollection }))
      return
    }
    collection.requests.push({ id: createHttpItemId('req'), ...saved })
  }
  persistState()
  saveOpen.value = false
  showSuccess(t('已保存到「{p0}」', { p0: collection.name }))
}

function loadRequest(collection, saved) {
  method.value = saved.method
  url.value = saved.url
  headersText.value = saved.headersText
  body.value = saved.body
  timeoutSeconds.value = saved.timeoutSeconds
  requestName.value = saved.name
  targetCollectionId.value = collection.id
  requestTab.value = bodyDisabled.value ? 'headers' : requestTab.value
}

function removeRequest(collection, saved) {
  collection.requests = collection.requests.filter((request) => request.id !== saved.id)
  persistState()
  showInfo(t('已删除请求「{p0}」', { p0: saved.name }))
}

function loadHistory() {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]')
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((entry) => entry && typeof entry.url === 'string' && typeof entry.method === 'string')
      .slice(0, HISTORY_LIMIT)
  } catch {
    return []
  }
}

function persistHistory() {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history.value))
  } catch {
    // 存储不可用时仅保留内存中的历史
  }
}

function remember(requestMethod, requestUrl) {
  history.value = [
    { method: requestMethod, url: requestUrl },
    ...history.value.filter((entry) => entry.method !== requestMethod || entry.url !== requestUrl)
  ].slice(0, HISTORY_LIMIT)
  persistHistory()
}

function applyHistory(entry) {
  method.value = entry.method
  url.value = entry.url
}

function clearHistory() {
  history.value = []
  try {
    localStorage.removeItem(HISTORY_KEY)
  } catch {
    // 忽略存储异常
  }
}

function onWorkbenchKeydown(event) {
  if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return
  event.preventDefault()
  send()
}

function prepareRequest() {
  const variables = activeEnvironment.value?.variables || {}
  const urlResult = substituteHttpVariables(url.value.trim(), variables)
  const headersResult = substituteHttpVariables(headersText.value, variables)
  const bodyResult = substituteHttpVariables(body.value, variables)
  const missing = [...new Set([...urlResult.missing, ...headersResult.missing, ...bodyResult.missing])]
  if (missing.length) {
    return { ok: false, error: t('缺少环境变量：{p0}', { p0: missing.join('、') }) }
  }
  const parsed = parseHeaderLines(headersResult.value)
  if (!parsed.ok) {
    return {
      ok: false,
      error: parsed.error === 'headers-too-many' ? t('请求头数量过多') : t('请求头格式无效，应为「名称: 值」')
    }
  }
  return {
    ok: true,
    url: urlResult.value,
    headers: parsed.headers,
    body: bodyDisabled.value ? '' : bodyResult.value,
    timeoutSeconds: clampTimeout(timeoutSeconds.value)
  }
}

function quoteShell(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`
}

const curlCommand = computed(() => {
  const target = url.value.trim()
  if (!target) return ''
  const variables = activeEnvironment.value?.variables || {}
  const resolvedUrl = substituteHttpVariables(target, variables).value
  const resolvedHeaders = substituteHttpVariables(headersText.value, variables).value
  const resolvedBody = bodyDisabled.value ? '' : substituteHttpVariables(body.value, variables).value
  const parsed = parseHeaderLines(resolvedHeaders)
  const parts = [`curl -X ${method.value}`, quoteShell(resolvedUrl)]
  if (parsed.ok) {
    for (const [name, value] of Object.entries(parsed.headers)) {
      parts.push(`-H ${quoteShell(`${name}: ${value}`)}`)
    }
  }
  if (resolvedBody) parts.push(`--data-raw ${quoteShell(resolvedBody)}`)
  parts.push(`--max-time ${clampTimeout(timeoutSeconds.value)}`)
  return parts.join(' \\\n  ')
})

async function send() {
  if (sending.value) return
  if (!url.value.trim()) {
    showWarning(t('请输入请求地址'))
    return
  }
  const prepared = prepareRequest()
  if (!prepared.ok) {
    showError(prepared.error)
    return
  }

  sending.value = true
  responseError.value = ''
  try {
    const result = await httpRequest({
      method: method.value,
      url: prepared.url,
      headers: prepared.headers,
      body: prepared.body,
      timeoutMs: prepared.timeoutSeconds * 1000
    })
    if (result?.success) {
      response.value = result
      activeTab.value = 'body'
      remember(method.value, result.url || prepared.url)
    } else {
      response.value = null
      responseError.value = result?.error || t('网络请求失败')
    }
  } finally {
    sending.value = false
  }
}

function openSendMenu(event) {
  const text = displayBody.value
  if (!text.trim()) {
    showWarning(t('当前结果没有可发送的数据'))
    return
  }
  sendResource.value = { kind: 'text', title: t('HTTP 响应'), text }
  const rect = event.currentTarget.getBoundingClientRect()
  sendMenu.value = { show: true, x: rect.right - 252, y: rect.bottom + 6 }
}

function onSendDone(target) {
  showSuccess(t('已发送到 {name}', { name: t(target.name) }))
}

function openInlineAi() {
  const text = displayBody.value
  if (!text.trim()) {
    showWarning(t('响应体为空'))
    return
  }
  inlineAiText.value = text
  inlineAiVisible.value = true
}

function applyInlineAi(result) {
  body.value = result
  if (bodyDisabled.value) method.value = 'POST'
  requestTab.value = 'body'
  showSuccess(t('已填入请求体'))
}

function consumeRouteRequest() {
  const incomingUrl = typeof route.query.url === 'string' ? route.query.url : ''
  if (!incomingUrl) return
  const incomingMethod = typeof route.query.method === 'string' ? route.query.method.toUpperCase() : ''
  url.value = incomingUrl
  if (HTTP_METHODS.includes(incomingMethod)) method.value = incomingMethod
  response.value = null
  responseError.value = ''
  router.replace({ path: route.path })
}

watch(
  () => [route.query.url, route.query.method],
  () => consumeRouteRequest()
)

onMounted(() => {
  consumeRouteRequest()
  const incoming = takeSendResource('/http-client')
  if (incoming?.kind === 'text') url.value = incoming.text.trim()
  const incomingBody = takeSendResource('/http-client', 'body')
  if (incomingBody?.kind === 'text') {
    body.value = incomingBody.text
    if (bodyDisabled.value) method.value = 'POST'
    requestTab.value = 'body'
    showInfo(t('已填入请求体'))
  }
})

onUnmounted(() => {
  clearTimeout(draftTimer)
})
</script>

<style scoped>
.http-workbench {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(260px, 300px) minmax(0, 1fr);
  gap: 12px;
  align-items: stretch;
}

.http-workbench .panel {
  margin-top: 0;
}

.http-side {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.http-side-head {
  flex-shrink: 0;
}

.http-side-tabs {
  flex-shrink: 0;
  gap: 2px;
}

.http-side-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
}

.http-main {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  min-height: 0;
}

.http-main > .panel {
  margin-top: 0;
}

.http-request-panel,
.http-options-panel {
  flex-shrink: 0;
}

.http-request-bar {
  display: flex;
  align-items: center;
  gap: 8px;
}

.http-method-select {
  flex: 0 0 104px;
  width: 104px;
}

.http-request-bar .devt-url-input {
  flex: 1 1 auto;
  min-width: 0;
}

.http-send-btn {
  flex-shrink: 0;
}

.http-options-textarea {
  min-height: 180px;
}

.http-side .http-request-name,
.http-side .http-env-name {
  flex: 1 1 0;
  min-width: 0;
}

.http-options-hint {
  overflow: hidden;
  text-overflow: ellipsis;
}

.http-tab-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 16px;
  margin-left: 5px;
  padding: 0 5px;
  font-size: var(--font-size-xs);
  font-variant-numeric: tabular-nums;
  color: var(--text-tertiary);
  background: var(--surface-muted);
  border-radius: var(--radius-pill);
}

.devt-tab.is-active .http-tab-count {
  color: var(--text-secondary);
}

.http-response-panel {
  flex: 1;
  min-height: 220px;
  display: flex;
  flex-direction: column;
}

.http-response-panel .panel-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.http-response-panel .devt-code-block,
.http-response-panel .devt-headers {
  flex: 1;
  min-height: 0;
  max-height: none;
}

.http-history-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.http-history-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
  padding: 5px 8px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  color: var(--text-secondary);
  text-align: left;
  cursor: pointer;
  transition: var(--transition-fast);
}

.http-history-row:hover,
.http-history-row:focus-visible {
  background: var(--surface-hover);
  border-color: var(--border-color);
  outline: none;
}

.http-history-url {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  font-family: var(--font-mono);
  font-size: var(--font-size-xs);
  color: var(--text-tertiary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.http-env-editor {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.http-collection-delete {
  margin-left: auto;
}

@media (max-width: 1080px) {
  .http-workbench {
    flex: none;
    grid-template-columns: minmax(0, 1fr);
  }

  .http-main {
    order: 1;
  }

  .http-side {
    order: 2;
  }

  .http-side-body {
    overflow: visible;
  }

  .http-response-panel {
    flex: none;
    min-height: 0;
  }

  .http-response-panel .panel-body {
    flex: none;
  }

  .http-response-panel .devt-code-block,
  .http-response-panel .devt-headers {
    flex: none;
    max-height: 46vh;
  }

  .http-options-hint {
    display: none;
  }
}
</style>
