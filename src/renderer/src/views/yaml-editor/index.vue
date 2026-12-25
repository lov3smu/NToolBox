<template>
  <PageLayout tool-path="/yaml-editor">
    <template #actions>
      <AppButton variant="primary" size="sm" @click="formatYaml">{{ t('格式化') }}</AppButton>
      <AppButton size="sm" @click="compressYaml">{{ t('压缩') }}</AppButton>
      <AppButton size="sm" @click="validateYaml">{{ t('校验') }}</AppButton>
      <AppButton size="sm" @click="yamlToJson">{{ t('转 JSON') }}</AppButton>
    </template>

    <div class="page-body">
      <div ref="editorLayoutRef" class="editor-layout" :style="{ '--split-ratio': `${splitRatio}%` }">
        <div class="panel editor-panel">
          <div class="panel-header">
            <span class="panel-title">{{ t('YAML 输入') }}</span>
            <div class="panel-actions">
              <AppButton size="sm" @click="clearInput">{{ t('清空') }}</AppButton>
              <AppButton size="sm" @click="loadExample">{{ t('示例') }}</AppButton>
              <AppButton size="sm" @click="loadFromFile">{{ t('文件') }}</AppButton>
              <AppButton
                icon
                size="sm"
                type="button"
                :aria-label="t('AI 处理选中内容')"
                :title="t('AI 处理选中内容')"
                @click="openInlineAi"
              >
                <AppIcon name="bot" />
              </AppButton>
              <AppButton
                icon
                size="sm"
                type="button"
                :aria-label="t('发送到…')"
                :title="t('发送到…')"
                @click="openSendMenu($event, inputResource())"
              >
                <AppIcon name="shuffle" />
              </AppButton>
            </div>
          </div>
          <div class="editor-wrapper">
            <div class="editor-with-lines">
              <div ref="lineNumbersRef" class="line-numbers">
                <div v-for="n in inputLines" :key="n" class="line-number">
                  {{ n }}
                </div>
              </div>
              <div class="code-stage">
                <pre
                  ref="highlightRef"
                  class="code-highlight"
                  aria-hidden="true"
                ><code v-html="highlightedInput"></code></pre>
                <AppTextarea
                  ref="textareaRef"
                  v-model="yamlInput"
                  plain
                  class="code-editor"
                  :class="{ 'is-composing': composing }"
                  :placeholder="t('请输入 YAML 代码...')"
                  spellcheck="false"
                  wrap="off"
                  @input="onInputChange"
                  @compositionstart="composing = true"
                  @compositionend="composing = false"
                  @scroll="syncScroll"
                />
              </div>
            </div>
          </div>
          <div class="input-stats">
            <span>{{ t('行数') }}: {{ inputLines }}</span>
            <span>{{ t('字符') }}: {{ inputChars }}</span>
            <span v-if="draftSavedTime">{{ t('已自动保存 {time}', { time: draftSavedTime }) }}</span>
          </div>
        </div>

        <SplitHandle
          orientation="vertical"
          :resizing="splitResizing"
          :label="t('拖动调整输入与输出宽度')"
          @pointerdown="startSplitResize"
          @keydown="onSplitKeydown"
        />

        <div class="panel editor-panel">
          <div class="panel-header">
            <span class="panel-title">{{ t('结果输出') }}</span>
            <div class="segmented">
              <button class="segmented-item" :class="{ active: outputType === 'yaml' }" @click="outputType = 'yaml'">
                YAML
              </button>
              <button class="segmented-item" :class="{ active: outputType === 'json' }" @click="outputType = 'json'">
                JSON
              </button>
              <button class="segmented-item" :class="{ active: outputType === 'tree' }" @click="outputType = 'tree'">
                {{ t('树形') }}
              </button>
            </div>
            <div class="panel-actions">
              <AppButton size="sm" @click="copyOutput">{{ t('复制') }}</AppButton>
              <AppButton
                icon
                size="sm"
                type="button"
                :aria-label="t('发送到…')"
                :title="t('发送到…')"
                @click="openSendMenu($event, outputResource())"
              >
                <AppIcon name="shuffle" />
              </AppButton>
            </div>
          </div>
          <div class="editor-wrapper">
            <div v-if="outputType === 'yaml' || outputType === 'json'" class="editor-with-lines">
              <div ref="outputLineNumbersRef" class="line-numbers">
                <div v-for="n in outputLines" :key="n" class="line-number">
                  {{ n }}
                </div>
              </div>
              <div class="code-stage">
                <pre
                  ref="outputHighlightRef"
                  class="code-highlight"
                  aria-hidden="true"
                ><code v-html="highlightedOutput"></code></pre>
                <AppTextarea
                  ref="outputTextareaRef"
                  v-model="outputContent"
                  plain
                  class="code-editor output-editor"
                  readonly
                  spellcheck="false"
                  wrap="off"
                  @scroll="syncOutputScroll"
                />
              </div>
            </div>
            <div v-else-if="outputType === 'tree'" class="tree-view">
              <EmptyState v-if="!parsedData" size="xs" :title="t('请输入有效的 YAML 内容')" />
              <div v-else class="tree-content" v-html="treeHtml" />
            </div>
          </div>
          <div class="output-stats">
            <span v-if="outputType === 'yaml' || outputType === 'json'">{{ t('行数') }}: {{ outputLines }}</span>
            <span v-if="outputType === 'yaml' || outputType === 'json'">{{ t('字符') }}: {{ outputChars }}</span>
          </div>
        </div>
      </div>

      <div class="status-bar">
        <div class="status-item" :class="statusClass">
          <span class="status-icon">{{ statusIcon }}</span>
          <span class="status-text">{{ statusText }}</span>
        </div>
        <div v-if="errorDetail" class="status-detail">
          {{ errorDetail }}
        </div>
        <div v-if="highlightError" class="status-item status-error">
          <span class="status-text">{{ t('加载失败') }}</span>
          <AppButton size="sm" @click="retryHighlight">{{ t('重试') }}</AppButton>
        </div>
        <div v-else-if="highlightLoading" class="status-item">
          <span class="status-text">{{ t('正在加载…') }}</span>
        </div>
      </div>

      <div class="panel">
        <button type="button" class="panel-header help-toggle" :aria-expanded="helpOpen" @click="helpOpen = !helpOpen">
          <span class="panel-title">{{ t('YAML 语法说明') }}</span>
          <AppIcon name="chevron-down" class="help-caret" :class="{ open: helpOpen }" />
        </button>
        <div v-show="helpOpen" class="panel-body help-content">
          <p>
            <strong>{{ t('基本语法：') }}</strong>
          </p>
          <ul>
            <li>{{ t('使用缩进表示层级关系，缩进空格数不限（通常 2 或 4 个空格）') }}</li>
            <li>{{ t('键值对使用 {example} 格式，冒号后必须有空格', { example: 'key: value' }) }}</li>
            <li>{{ t('列表项使用 {dash} 开头，后面有空格', { dash: '-' }) }}</li>
            <li>{{ t('注释使用 {hash} 开头', { hash: '#' }) }}</li>
          </ul>
          <p>
            <strong>{{ t('数据类型：') }}</strong>
          </p>
          <ul>
            <li>{{ t('字符串：可以直接写，或用引号包裹') }}</li>
            <li>{{ t('数字：直接写数字') }}</li>
            <li>{{ t('布尔值：{example}', { example: 'true / false' }) }}</li>
            <li>{{ t('空值：{example} 或留空', { example: 'null' }) }}</li>
            <li>{{ t('日期：ISO 格式，如 {example}', { example: '2024-01-01' }) }}</li>
          </ul>
          <p>
            <strong>{{ t('多行字符串：') }}</strong>
          </p>
          <ul>
            <li>{{ t('{symbol} 保留换行符', { symbol: '|' }) }}</li>
            <li>{{ t('{symbol} 将换行符替换为空格', { symbol: '>' }) }}</li>
          </ul>
        </div>
      </div>
    </div>

    <SendToMenu
      :visible="sendMenu.show"
      :x="sendMenu.x"
      :y="sendMenu.y"
      :resource="sendResource"
      exclude-path="/yaml-editor"
      @close="sendMenu.show = false"
      @sent="onSendDone"
    />

    <InlineAiDialog
      :visible="inlineAiVisible"
      :text="inlineAiText"
      context="code"
      :apply-label="t('替换选中内容')"
      @apply="applyInlineAi"
      @close="inlineAiVisible = false"
    />
  </PageLayout>
</template>

<script setup lang="ts">
defineOptions({ name: 'YamlEditor' })
import {
  SplitHandle,
  PageLayout,
  AppIcon,
  AppButton,
  AppTextarea,
  EmptyState,
  InlineAiDialog,
  SendToMenu
} from '@/components'
import { t } from '@/i18n'
import { useYamlEditor } from './useYamlEditor'

const {
  sendMenu,
  sendResource,
  inlineAiVisible,
  inlineAiText,
  textareaRef,
  lineNumbersRef,
  highlightRef,
  outputTextareaRef,
  outputLineNumbersRef,
  outputHighlightRef,
  editorLayoutRef,
  splitRatio,
  splitResizing,
  startSplitResize,
  onSplitKeydown,
  yamlInput,
  helpOpen,
  composing,
  draftSavedTime,
  outputContent,
  outputType,
  parsedData,
  statusText,
  statusClass,
  statusIcon,
  errorDetail,
  treeHtml,
  inputLines,
  inputChars,
  highlightedInput,
  highlightedOutput,
  highlightError,
  highlightLoading,
  retryHighlight,
  syncScroll,
  syncOutputScroll,
  outputLines,
  outputChars,
  onInputChange,
  formatYaml,
  compressYaml,
  validateYaml,
  yamlToJson,
  clearInput,
  loadExample,
  loadFromFile,
  copyOutput,
  inputResource,
  outputResource,
  openSendMenu,
  onSendDone,
  openInlineAi,
  applyInlineAi
} = useYamlEditor()
</script>

<style scoped lang="scss" src="./styles/yaml-editor.scss"></style>
