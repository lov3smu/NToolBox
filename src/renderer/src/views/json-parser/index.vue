<template>
  <PageLayout tool-path="/json-parser">
    <template #actions>
      <AppButton icon size="sm" :title="t('格式化')" @click="formatJson">
        <AppIcon name="unfold-vertical" />
      </AppButton>
      <AppButton icon size="sm" :title="t('折叠全部')" @click="collapseAll">
        <AppIcon name="chevrons-down-up" />
      </AppButton>
      <AppButton icon size="sm" :title="t('展开全部')" @click="expandAll">
        <AppIcon name="chevrons-up-down" />
      </AppButton>
      <span class="toolbar-sep" />
      <AppButton icon size="sm" :title="t('压缩 JSON 并复制')" @click="copyMinified">
        <AppIcon name="fold-vertical" />
      </AppButton>
      <AppButton icon size="sm" :title="t('压缩转义 JSON 并复制')" @click="copyEscaped">
        <AppIcon name="quote" />
      </AppButton>
      <AppButton icon size="sm" :title="t('JSON 转 XML')" @click="convertToXml">
        <AppIcon name="code" />
      </AppButton>
      <span class="toolbar-sep" />
      <AppButton icon size="sm" :title="t('清空')" @click="clearInput">
        <AppIcon name="close" />
      </AppButton>
    </template>

    <div ref="pageBodyRef" class="page-body">
      <div class="panel editor-panel" :style="{ height: `${editorHeight}px` }">
        <div class="panel-header">
          <span class="panel-title">JSON</span>
          <div class="status-area">
            <span :class="['status', validationStatus]">{{ validationMessage }}</span>
            <span class="size-info">
              {{ t('{chars} 字符 · {lines} 行', { chars: inputSize, lines: lineCount }) }}
              <template v-if="draftSavedTime"> · {{ t('已自动保存 {time}', { time: draftSavedTime }) }}</template>
            </span>
          </div>
        </div>
        <div class="editor-wrapper">
          <div ref="lineNumbersRef" class="line-numbers">
            <div v-for="n in displayLineCount" :key="n" class="line-number">
              {{ n }}
            </div>
          </div>
          <div
            ref="editorRef"
            class="json-editor"
            contenteditable="true"
            spellcheck="false"
            @input="onEditorInput"
            @keydown="onKeyDown"
            @paste="onPaste"
            @contextmenu.prevent="showContextMenu"
            @scroll="syncScroll"
          />
        </div>
      </div>

      <SplitHandle
        orientation="horizontal"
        :resizing="splitResizing"
        :label="t('拖动调整 JSON 编辑区高度')"
        @pointerdown="startSplitResize"
        @keydown="onSplitKeydown"
      />

      <div class="panel jsonpath-panel">
        <div class="panel-header">
          <span class="panel-title">{{ t('JSONPath 查询') }}</span>
          <div class="panel-actions">
            <AppButton v-if="jsonPathResult !== null" size="sm" @click="copyJsonPathResult">
              {{ t('复制结果') }}
            </AppButton>
          </div>
        </div>
        <div class="panel-body">
          <div class="jsonpath-input-row">
            <AppInput
              v-model="jsonPathInput"
              type="text"
              class="jsonpath-input"
              :placeholder="t('输入 JSONPath 表达式，如：$.data.items[0].name')"
              @keydown.enter="executeJsonPath"
            />
            <AppButton variant="primary" @click="executeJsonPath">{{ t('查询') }}</AppButton>
          </div>
          <div class="jsonpath-hint">
            <span>{{ t('示例：') }}</span>
            <code @click="setJsonPath('$.')">$. {{ t('(根对象)') }}</code>
            <code @click="setJsonPath('$.*')">$.* {{ t('(所有子元素)') }}</code>
            <code @click="setJsonPath('$.data')">$.data {{ t('(指定属性)') }}</code>
            <code @click="setJsonPath('$.items[*]')">$.items[*] {{ t('(数组所有元素)') }}</code>
          </div>
          <div v-if="jsonPathResult !== null" class="jsonpath-result">
            <div class="result-label">{{ t('查询结果') }}</div>
            <pre class="result-content">{{ jsonPathResultDisplay }}</pre>
          </div>
        </div>
      </div>

      <div class="panel help-panel">
        <button type="button" class="panel-header help-toggle" :aria-expanded="helpOpen" @click="helpOpen = !helpOpen">
          <span class="panel-title">{{ t('JSONPath 语法说明') }}</span>
          <AppIcon name="chevron-down" class="help-caret" :class="{ open: helpOpen }" />
        </button>
        <div v-show="helpOpen" class="panel-body">
          <table class="syntax-table">
            <thead>
              <tr>
                <th>{{ t('语法') }}</th>
                <th>{{ t('说明') }}</th>
                <th>{{ t('示例') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><code>$</code></td>
                <td>{{ t('根对象') }}</td>
                <td>$.name</td>
              </tr>
              <tr>
                <td><code>.</code></td>
                <td>{{ t('子属性访问') }}</td>
                <td>$.data.name</td>
              </tr>
              <tr>
                <td><code>[]</code></td>
                <td>{{ t('数组索引或属性访问') }}</td>
                <td>$[0]、$['name']</td>
              </tr>
              <tr>
                <td><code>*</code></td>
                <td>{{ t('通配符，所有元素') }}</td>
                <td>$.*、$.items[*]</td>
              </tr>
              <tr>
                <td><code>..</code></td>
                <td>{{ t('递归下降') }}</td>
                <td>$..name</td>
              </tr>
              <tr>
                <td><code>[start:end]</code></td>
                <td>{{ t('数组切片') }}</td>
                <td>$[0:2]</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div
      v-if="contextMenu.show"
      v-clamp-viewport
      class="context-menu"
      role="menu"
      :style="{ top: contextMenu.y + 'px', left: contextMenu.x + 'px' }"
    >
      <div v-if="contextMenu.path" role="menuitem" class="context-menu-item" @click="copySelectedPath">
        {{ t('复制 JSONPath: {path}', { path: contextMenu.path }) }}
      </div>
      <div role="menuitem" class="context-menu-item" @click="copySelectedText">{{ t('复制选中内容') }}</div>
      <div class="context-menu-separator" role="separator" />
      <div role="menuitem" class="context-menu-item" @click="openInlineAi">{{ t('AI 处理选中内容') }}</div>
      <div role="menuitem" class="context-menu-item" @click="openSendMenu">{{ t('发送到…') }}</div>
      <div class="context-menu-separator" role="separator" />
      <div role="menuitem" class="context-menu-item" @click="formatJson">{{ t('格式化 JSON') }}</div>
      <div role="menuitem" class="context-menu-item" @click="compressJson">{{ t('压缩 JSON') }}</div>
    </div>

    <SendToMenu
      :visible="sendMenu.show"
      :x="sendMenu.x"
      :y="sendMenu.y"
      :resource="sendResource"
      exclude-path="/json-parser"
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
defineOptions({ name: 'JsonParser' })
import { PageLayout, AppIcon, AppButton, AppInput, SplitHandle, InlineAiDialog, SendToMenu } from '@/components'
import { t } from '@/i18n'
import { useJsonParser } from './useJsonParser'

const {
  pageBodyRef,
  editorHeight,
  splitResizing,
  startSplitResize,
  onSplitKeydown,
  editorRef,
  lineNumbersRef,
  draftSavedTime,
  validationStatus,
  validationMessage,
  inputSize,
  lineCount,
  displayLineCount,
  helpOpen,
  contextMenu,
  sendMenu,
  sendResource,
  inlineAiVisible,
  inlineAiText,
  jsonPathInput,
  jsonPathResult,
  jsonPathResultDisplay,
  onEditorInput,
  onKeyDown,
  onPaste,
  syncScroll,
  showContextMenu,
  formatJson,
  compressJson,
  clearInput,
  collapseAll,
  expandAll,
  copyMinified,
  copyEscaped,
  convertToXml,
  copySelectedPath,
  copySelectedText,
  openSendMenu,
  onSendDone,
  openInlineAi,
  applyInlineAi,
  setJsonPath,
  executeJsonPath,
  copyJsonPathResult
} = useJsonParser()
</script>

<style scoped lang="scss" src="./styles/json-parser.scss"></style>

<style>
.json-editor .hl-key {
  color: var(--json-key);
}

.json-editor .hl-string {
  color: var(--json-string);
}

.json-editor .hl-number {
  color: var(--json-number);
}

.json-editor .hl-boolean {
  color: var(--json-boolean);
}

.json-editor .hl-null {
  color: var(--json-null);
}

.json-editor .hl-brace {
  color: var(--json-punct);
  font-weight: bold;
}

.json-editor .hl-bracket {
  color: var(--json-punct);
  font-weight: bold;
}

.json-editor .hl-colon {
  color: var(--json-punct);
}

.json-editor .hl-comma {
  color: var(--json-punct);
}

.json-editor .fold-toggle {
  position: absolute;
  left: -20px;
  width: 16px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--json-muted);
  cursor: pointer;
  user-select: none;
  font-size: var(--font-size-xs);
  border-radius: var(--radius-xs);
  opacity: 0;
  transition: opacity var(--motion-slow);
  z-index: 1;
}

.json-editor div:hover .fold-toggle {
  opacity: 1;
}

.json-editor .fold-toggle.visible {
  opacity: 1;
}

.json-editor .fold-toggle::before {
  display: block;
  width: 16px;
  height: 16px;
  line-height: 16px;
  text-align: center;
  content: '▶';
  font-size: var(--font-size-xs);
}

.json-editor .fold-toggle.fold-open::before {
  transform: rotate(90deg);
}

.json-editor .fold-toggle.fold-closed::before {
  transform: rotate(0deg);
}

.json-editor .fold-toggle:hover {
  background: rgba(var(--accent-rgb), 0.15);
  color: var(--accent-color);
}

.json-editor .fold-line {
  position: relative;
}

.json-editor .fold-line.collapsed {
  background: rgba(var(--primary-rgb), 0.05);
  border-radius: var(--radius-xs);
}

.json-editor .fold-ellipsis {
  color: var(--json-muted);
  font-style: italic;
  padding: 0 2px;
}

.json-editor div {
  white-space: pre;
  min-height: 1.6em;
  position: relative;
  margin-left: 24px;
}
</style>
