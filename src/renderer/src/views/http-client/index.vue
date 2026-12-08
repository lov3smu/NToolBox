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
            <div class="devt-toolbar">
              <AppButton type="button" size="sm" @click="triggerImport">{{ t('导入') }}</AppButton>
              <AppButton type="button" size="sm" :disabled="!clientState.collections.length" @click="exportPostman">
                {{ t('导出 Postman') }}
              </AppButton>
              <AppButton type="button" size="sm" :disabled="!clientState.collections.length" @click="exportOpenApi">
                {{ t('导出 OpenAPI') }}
              </AppButton>
              <span class="devt-spacer" />
              <AppFilePicker
                ref="importPicker"
                accept=".json,.txt,application/json,text/plain"
                class="http-hidden-input"
                @change="onImportFile"
              />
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
        <div v-if="storageWarning" class="http-storage-warning" role="alert">
          <span>
            {{ t('HTTP 工作区未能写入本地数据库，最新修改只保存在内存中，重启后会丢失。请立即导出备份。') }}
          </span>
          <span class="devt-spacer" />
          <AppButton type="button" size="sm" @click="exportHttpData">{{ t('导出数据') }}</AppButton>
        </div>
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
              <AppButton
                type="button"
                icon
                size="sm"
                :aria-label="t('导入 cURL')"
                :title="t('导入 cURL')"
                @click="openCurlImport"
              >
                <AppIcon name="file-code" />
              </AppButton>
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

      <MessageDialog
        :visible="Boolean(importPreview)"
        size="sm"
        type="confirm"
        :title="t('导入 HTTP 数据')"
        :message="importMessage"
        @confirm="confirmImport"
        @cancel="importPreview = null"
        @close="importPreview = null"
      />

      <div
        v-if="curlOpen"
        v-modal-shell="{ onClose: closeCurlImport, closeOnOutside: false }"
        class="http-curl-overlay"
      >
        <div class="http-curl-dialog">
          <div class="http-curl-head">
            <h3>{{ t('导入 cURL 命令') }}</h3>
            <AppButton icon size="sm" :title="t('关闭')" @click="closeCurlImport">
              <AppIcon name="close" />
            </AppButton>
          </div>
          <AppTextarea
            v-model="curlText"
            class="devt-textarea http-curl-textarea"
            :placeholder="t('粘贴从浏览器或终端复制的 curl 命令')"
            spellcheck="false"
          />
          <div class="http-curl-footer">
            <AppButton @click="closeCurlImport">{{ t('取消') }}</AppButton>
            <AppButton variant="primary" :disabled="!curlText.trim()" @click="applyCurlImport">
              {{ t('导入') }}
            </AppButton>
          </div>
        </div>
      </div>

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

<script setup lang="ts">
defineOptions({ name: 'HttpClient' })
import {
  AppIcon,
  AppButton,
  PageLayout,
  CopyButton,
  EmptyState,
  InlineAiDialog,
  MessageDialog,
  SendToMenu,
  AppCheckbox,
  AppFilePicker,
  AppInput,
  AppSelect,
  AppTextarea
} from '@/components'
import { t } from '@/i18n'
import { useHttpClient } from './useHttpClient'
import '@/styles/dev-tools.css'

const {
  VARIABLE_SAMPLE,
  storageWarning,
  // 工作区（集合 / 环境 / 导入导出）
  sideTab,
  clientState,
  newCollectionName,
  targetCollectionId,
  deletingCollection,
  importPicker,
  importPreview,
  importMessage,
  activeEnvironment,
  environmentOptions,
  environmentName,
  environmentLineError,
  variablesText,
  envPanelHint,
  collectionOptions,
  createCollection,
  exportPostman,
  exportOpenApi,
  exportHttpData,
  triggerImport,
  onImportFile,
  confirmImport,
  setActiveEnvironment,
  addEnvironment,
  removeEnvironment,
  importProjectEnvironment,
  requestRemoveCollection,
  confirmRemoveCollection,
  removeRequest,
  // 历史
  history,
  clearHistory,
  // 请求编辑
  method,
  methodOptions,
  url,
  timeoutSeconds,
  headersText,
  body,
  bodyDisabled,
  requestTab,
  requestHeaderCount,
  optionsHint,
  requestName,
  saveOpen,
  curlOpen,
  curlText,
  curlCommand,
  saveRequest,
  loadRequest,
  applyHistory,
  openCurlImport,
  closeCurlImport,
  applyCurlImport,
  // 响应
  sending,
  response,
  responseError,
  responseHint,
  statusClass,
  displayBody,
  headerEntries,
  activeTab,
  pretty,
  sendMenu,
  sendResource,
  inlineAiVisible,
  inlineAiText,
  send,
  onWorkbenchKeydown,
  openSendMenu,
  onSendDone,
  openInlineAi,
  applyInlineAi
} = useHttpClient()
</script>

<style scoped lang="scss" src="./styles/http-client.scss"></style>
