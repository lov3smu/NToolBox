<template>
  <Teleport to="body">
    <div v-if="visible" class="plugin-dialog-overlay" :class="`is-${sizeClass}`">
      <section class="plugin-dialog" role="dialog" aria-modal="true" aria-labelledby="plugin-install-title">
        <header class="plugin-dialog-header">
          <div class="plugin-dialog-heading">
            <h2 id="plugin-install-title">{{ t('安装{kind}', { kind: installNoun }) }}</h2>
            <p>{{ installDescription }}</p>
          </div>
          <button
            type="button"
            class="plugin-dialog-close"
            :title="t('关闭')"
            :disabled="submitting"
            @click="requestClose"
          >
            <AppIcon name="close" />
          </button>
        </header>

        <div class="plugin-dialog-body">
          <AppInput
            ref="inputRef"
            v-model="query"
            class="plugin-dialog-input"
            plain
            type="text"
            spellcheck="false"
            autocomplete="off"
            :placeholder="inputPlaceholder"
            :disabled="submitting"
            @keydown.enter.prevent="submit"
          />

          <div class="plugin-dialog-row">
            <button
              type="button"
              class="plugin-guide-toggle"
              :aria-expanded="guideOpen"
              @click="guideOpen = !guideOpen"
            >
              <AppIcon name="chevron-right" class="plugin-guide-chevron" :class="{ open: guideOpen }" />
              {{ t('安装引导和示例') }}
            </button>

            <div class="plugin-source">
              <button
                type="button"
                class="plugin-source-trigger"
                :class="{ open: sourceOpen }"
                aria-haspopup="true"
                :aria-expanded="sourceOpen"
                @click="sourceOpen = !sourceOpen"
              >
                <span class="plugin-source-label">{{ t('安装源') }}</span>
                <span class="plugin-source-current">{{ t(sourceLabel) }}</span>
                <AppIcon name="chevron-down" class="plugin-source-caret" :class="{ open: sourceOpen }" />
              </button>
            </div>
          </div>

          <Transition name="plugin-source-pop">
            <div v-if="sourceOpen" class="plugin-source-menu" role="radiogroup" :aria-label="t('选择安装源')">
              <RadioOption
                v-model="sourceMode"
                class="plugin-source-option"
                variant="block"
                name="plugin-source"
                value="default"
                @change="sourceOpen = false"
              >
                <span class="plugin-source-option-body">
                  <span class="plugin-source-option-title">{{ t('默认安装源') }}</span>
                  <code>registry.npmjs.org</code>
                </span>
              </RadioOption>
              <RadioOption
                v-model="sourceMode"
                class="plugin-source-option"
                variant="block"
                name="plugin-source"
                value="mirror"
                @change="sourceOpen = false"
              >
                <span class="plugin-source-option-body">
                  <span class="plugin-source-option-title">{{ t('中国大陆镜像源') }}</span>
                  <code>registry.npmmirror.com</code>
                </span>
              </RadioOption>
              <RadioOption
                v-model="sourceMode"
                class="plugin-source-option"
                :class="{ active: sourceMode === 'custom' }"
                variant="block"
                name="plugin-source"
                value="custom"
              >
                <span class="plugin-source-option-body">
                  <span class="plugin-source-option-title">{{ t('自定义地址') }}</span>
                  <AppInput
                    v-model="customRegistry"
                    class="plugin-source-custom"
                    plain
                    type="url"
                    spellcheck="false"
                    autocomplete="off"
                    placeholder="https://npm.example.com/"
                    @focus="sourceMode = 'custom'"
                    @click.stop
                  />
                </span>
              </RadioOption>
              <p class="plugin-source-hint">
                {{
                  t(
                    '填写内网或私有 npm 源地址，以 http:// 或 https:// 开头。若为需要登录的源，请把凭据放在本机的 ~/.npmrc 里。'
                  )
                }}
              </p>
              <p v-if="customRegistryError" class="plugin-source-error">{{ t(customRegistryError) }}</p>
            </div>
          </Transition>

          <div v-if="guideOpen" class="plugin-guide">
            <button
              v-for="example in examples"
              :key="example.value"
              type="button"
              class="plugin-guide-example"
              @click="useExample(example.value)"
            >
              <code>{{ example.value }}</code>
              <span>{{ t(example.hint) }}</span>
            </button>
            <p class="plugin-guide-note">{{ t(guideNote) }}</p>
          </div>

          <p v-if="error" class="plugin-dialog-error" role="alert">{{ error }}</p>
          <div v-if="preview" class="plugin-preview">
            <div class="plugin-preview-head">
              <span>{{ t('插件预览') }}</span>
              <strong>{{ preview.manifest.name }} · v{{ preview.manifest.version }}</strong>
            </div>
            <p v-if="preview.manifest.description" class="plugin-preview-desc">
              {{ preview.manifest.description }}
            </p>
            <div class="plugin-preview-permissions">
              <span class="plugin-preview-label">{{ t('声明权限') }}</span>
              <span v-if="!preview.manifest.permissions.length">{{ t('未声明权限') }}</span>
              <span
                v-for="permission in preview.manifest.permissions"
                :key="permission.id"
                class="plugin-preview-permission"
                :class="`is-${permission.risk}`"
              >
                {{ t(permission.label) }}
              </span>
            </div>
            <p class="plugin-preview-counts">
              {{
                t(
                  '包含 {skills} 个技能、{connectors} 个连接器、{commands} 个命令、{templates} 个模板、{panels} 个面板、{modules} 个模块、{providers} 个 Provider、{sandbox} 个沙箱动作',
                  {
                    skills: preview.manifest.counts.skills,
                    connectors: preview.manifest.counts.connectors,
                    commands: preview.manifest.counts.commands,
                    templates: preview.manifest.counts.templates,
                    panels: preview.manifest.counts.panels,
                    modules: preview.manifest.counts.modules,
                    providers: preview.manifest.counts.providers,
                    sandbox: preview.manifest.counts.sandboxActions
                  }
                )
              }}
            </p>
          </div>
        </div>

        <footer class="plugin-dialog-footer">
          <AppButton type="button" :disabled="submitting" @click="requestClose">
            {{ t('取消') }}
          </AppButton>
          <AppButton v-if="isPlugin" type="button" :disabled="!canSubmit" @click="previewSource">
            {{ previewing ? t('预览中…') : t('预览权限') }}
          </AppButton>
          <AppButton type="button" variant="primary" :disabled="!canSubmit" @click="submit">
            {{ submitting ? t('安装中…') : t('安装') }}
          </AppButton>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { normalizeComponentSize } from '@/constants/ui'
import type { PluginInstallDialogProps, PluginInstallDialogEmits } from './types'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { extensionsInstallSource, pluginsInstallSource, pluginsPreviewSource } from '@/ipc'
import { t } from '@/i18n'
import RadioOption from '@/components/base/RadioOption/RadioOption.vue'

import AppIcon from '@/components/base/AppIcon/AppIcon.vue'
import AppButton from '@/components/base/AppButton/AppButton.vue'
import AppInput from '@/components/base/AppInput/AppInput.vue'
const DEFAULT_REGISTRY = 'https://registry.npmjs.org'
const MIRROR_REGISTRY = 'https://registry.npmmirror.com'

const props = withDefaults(defineProps<PluginInstallDialogProps>(), {
  visible: false,
  kind: 'skill',
  size: 'md'
})

const sizeClass = computed(() => normalizeComponentSize(props.size))

const emit = defineEmits<PluginInstallDialogEmits>()

const query = ref('')
const error = ref('')
const submitting = ref(false)
const previewing = ref(false)
const preview = ref(null)
const guideOpen = ref(false)
const sourceOpen = ref(false)
const sourceMode = ref('default')
const customRegistry = ref('')
const inputRef = ref(null)

const isPlugin = computed(() => props.kind === 'plugin')

const examples = computed(() =>
  isPlugin.value
    ? [
        {
          value: 'plugin-name',
          get hint() {
            return t('npm 上的插件包名，可追加 @版本 或 @标签')
          }
        },
        {
          value: '@scope/plugin-name',
          get hint() {
            return t('带命名空间的 npm 插件包')
          }
        },
        {
          value: 'https://github.com/owner/repo',
          get hint() {
            return t('GitHub 仓库根地址，包内需包含 plugin.json')
          }
        },
        {
          value: '~/plugins/my-plugin',
          get hint() {
            return t('本机目录路径，目录内需包含 plugin.json')
          }
        }
      ]
    : [
        {
          value: 'skill-name',
          get hint() {
            return t('npm 上的技能包名，可追加 @版本 或 @标签')
          }
        },
        {
          value: '@scope/skill-name',
          get hint() {
            return t('带命名空间的 npm 技能包')
          }
        },
        {
          value: 'https://github.com/owner/repo',
          get hint() {
            return t('GitHub 仓库根地址，包内需包含 skill.json')
          }
        },
        {
          value: '~/skills/my-skill',
          get hint() {
            return t('本机目录路径，目录内需包含 skill.json')
          }
        }
      ]
)

const installNoun = computed(() => t(isPlugin.value ? '插件' : '技能'))

const installDescription = computed(() =>
  t(
    isPlugin.value
      ? t('输入插件包的 npm 包名、GitHub 仓库地址或本地目录路径。插件包内需包含 plugin.json。')
      : t('输入技能包的 npm 包名、GitHub 仓库地址或本地目录路径。')
  )
)

const inputPlaceholder = computed(() =>
  t(
    isPlugin.value
      ? t('例如 @scope/plugin-name 或 https://github.com/owner/repo')
      : t('例如 @scope/skill-name 或 https://github.com/owner/repo')
  )
)

const guideNote = computed(() =>
  t(
    isPlugin.value
      ? t('安装源仅用于 npm 包；插件可能包含技能与连接器，请只安装来自可信来源的插件。')
      : t('安装源仅用于 npm 包；技能可能包含脚本，请只安装来自可信来源的技能。')
  )
)

const sourceLabel = computed(() => {
  if (sourceMode.value === 'mirror') return t('中国大陆镜像源')
  if (sourceMode.value === 'custom') return t('自定义地址')
  return t('默认安装源')
})

const resolvedRegistry = computed(() => {
  if (sourceMode.value === 'mirror') return MIRROR_REGISTRY
  if (sourceMode.value === 'custom') return customRegistry.value.trim()
  return DEFAULT_REGISTRY
})

const customRegistryError = computed(() => {
  if (sourceMode.value !== 'custom') return ''
  const value = customRegistry.value.trim()
  if (!value) return t('请输入自定义安装源地址')
  if (!/^https?:\/\/[^\s/]+/i.test(value)) return t('安装源地址需以 http:// 或 https:// 开头')
  return ''
})

const canSubmit = computed(() => {
  if (submitting.value || previewing.value) return false
  if (!query.value.trim()) return false
  return !customRegistryError.value
})

watch([query, sourceMode, customRegistry], () => {
  preview.value = null
})

watch(
  () => props.visible,
  (visible, wasVisible) => {
    if (!visible || wasVisible) return
    error.value = ''
    sourceOpen.value = false
    sourceMode.value = 'default'
    guideOpen.value = false
    preview.value = null
    nextTick(() => inputRef.value?.focus())
  },
  { immediate: true }
)

function requestClose() {
  if (submitting.value || previewing.value) return
  emit('close')
}

function useExample(value) {
  query.value = value
  guideOpen.value = false
  nextTick(() => inputRef.value?.focus())
}

async function submit() {
  if (!canSubmit.value) return
  submitting.value = true
  error.value = ''
  try {
    const install = isPlugin.value ? pluginsInstallSource : extensionsInstallSource
    const result = await install({
      input: query.value.trim(),
      registry: resolvedRegistry.value
    })
    if (result?.success) {
      emit('installed', result)
      emit('close')
      query.value = ''
    } else {
      error.value = result?.error || t('安装{kind}失败', { kind: installNoun.value })
    }
  } finally {
    submitting.value = false
  }
}

async function previewSource() {
  if (!isPlugin.value || !canSubmit.value) return
  previewing.value = true
  error.value = ''
  preview.value = null
  try {
    const result = await pluginsPreviewSource({
      input: query.value.trim(),
      registry: resolvedRegistry.value
    })
    if (result?.success) preview.value = result
    else error.value = result?.error || t('预览插件失败')
  } finally {
    previewing.value = false
  }
}

function onDocumentKeyDown(event) {
  if (!props.visible || event.key !== 'Escape') return
  if (sourceOpen.value) {
    sourceOpen.value = false
    return
  }
  if (submitting.value) return
  event.preventDefault()
  emit('close')
}

onMounted(() => document.addEventListener('keydown', onDocumentKeyDown))
onUnmounted(() => document.removeEventListener('keydown', onDocumentKeyDown))
</script>

<style scoped lang="scss">
.plugin-dialog-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--overlay-bg);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
}

.plugin-dialog {
  width: min(560px, 100%);
  max-height: min(760px, calc(100vh - 48px));
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  animation: plugin-dialog-in var(--motion-panel) var(--motion-ease);
}

.plugin-dialog-overlay.is-xl .plugin-dialog {
  width: min(640px, 100%);
}

.plugin-dialog-overlay.is-xl .plugin-dialog-heading h2 {
  font-size: var(--font-size-lg);
}

.plugin-dialog-overlay.is-xl .plugin-dialog-input {
  height: var(--control-height-xl);
}

.plugin-dialog-overlay.is-lg .plugin-dialog {
  width: min(600px, 100%);
}

.plugin-dialog-overlay.is-lg .plugin-dialog-input {
  height: var(--control-height-lg);
}

.plugin-dialog-overlay.is-sm .plugin-dialog {
  width: min(500px, 100%);
}

.plugin-dialog-overlay.is-sm .plugin-dialog-header {
  padding: 14px 16px 10px;
}

.plugin-dialog-overlay.is-sm .plugin-dialog-body {
  padding: 0 16px;
}

.plugin-dialog-overlay.is-sm .plugin-dialog-input {
  height: var(--control-height);
}

.plugin-dialog-overlay.is-xs .plugin-dialog {
  width: min(440px, 100%);
}

.plugin-dialog-overlay.is-xs .plugin-dialog-header {
  padding: 10px 12px 8px;
}

.plugin-dialog-overlay.is-xs .plugin-dialog-heading h2 {
  font-size: var(--font-size-base);
}

.plugin-dialog-overlay.is-xs .plugin-dialog-body {
  padding: 0 12px;
}

.plugin-dialog-overlay.is-xs .plugin-dialog-input {
  height: var(--control-height-sm);
  font-size: var(--font-size-sm);
}

.plugin-dialog-header {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 20px 22px 14px;
}

.plugin-dialog-heading {
  flex: 1;
  min-width: 0;
}

.plugin-dialog-heading h2 {
  margin: 0;
  font-size: var(--font-size-md);
  font-weight: 650;
  color: var(--text-primary);
}

.plugin-dialog-heading p {
  margin: 6px 0 0;
  font-size: var(--font-size-sm);
  line-height: 1.55;
  color: var(--text-secondary);
}

.plugin-dialog-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;
  transition:
    background var(--motion-fast),
    color var(--motion-fast);
}

.plugin-dialog-close svg {
  width: 15px;
  height: 15px;
}

.plugin-dialog-close:hover {
  background: var(--shell-hover-bg);
  color: var(--text-primary);
}

.plugin-dialog-close:disabled {
  opacity: 0.45;
  cursor: default;
}

.plugin-dialog-body {
  padding: 0 22px;
  overflow-y: auto;
}

.plugin-dialog-input {
  width: 100%;
  height: 38px;
  padding: 0 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--text-primary);
  font-family: inherit;
  font-size: var(--font-size-sm);
  transition:
    border-color var(--motion-base),
    box-shadow var(--motion-base);
  box-sizing: border-box;
}

.plugin-dialog-input::placeholder {
  color: var(--text-tertiary);
}

.plugin-dialog-input:focus {
  outline: none;
  border-color: var(--accent-color);
  box-shadow: var(--shadow-glow);
}

.plugin-dialog-input:disabled {
  opacity: 0.65;
}

.plugin-dialog-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 10px;
}

.plugin-guide-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 0;
  border: none;
  background: transparent;
  color: var(--text-tertiary);
  font: inherit;
  font-size: var(--font-size-xs);
  cursor: pointer;
  transition: color var(--motion-fast);
}

.plugin-guide-toggle:hover {
  color: var(--text-primary);
}

.plugin-guide-chevron {
  width: 12px;
  height: 12px;
  transition: transform var(--motion-panel);
}

.plugin-guide-chevron.open {
  transform: rotate(90deg);
}

.plugin-source {
  position: relative;
}

.plugin-source-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: var(--font-size-xs);
  cursor: pointer;
  transition:
    background var(--motion-fast),
    border-color var(--motion-fast),
    color var(--motion-fast);
}

.plugin-source-trigger:hover,
.plugin-source-trigger.open {
  border-color: var(--border-color);
  background: var(--surface-muted);
  color: var(--text-primary);
}

.plugin-source-label {
  color: var(--text-tertiary);
}

.plugin-source-current {
  font-weight: 600;
}

.plugin-source-caret {
  width: 11px;
  height: 11px;
  transition: transform var(--motion-panel);
}

.plugin-source-caret.open {
  transform: rotate(180deg);
}

.plugin-source-menu {
  margin-top: 8px;
  padding: 6px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--surface-muted);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.plugin-source-option {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 8px 9px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: background var(--motion-fast);
}

.plugin-source-option:hover,
.plugin-source-option.active {
  background: var(--surface-hover);
}

.plugin-source-option-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.plugin-source-option-title {
  font-size: var(--font-size-sm);
  color: var(--text-primary);
}

.plugin-source-option-body code {
  font-family: var(--font-mono, monospace);
  font-size: var(--font-size-xs);
  color: var(--text-tertiary);
}

.plugin-source-custom {
  width: 100%;
  height: 30px;
  margin-top: 2px;
  padding: 0 8px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-primary);
  font-family: var(--font-mono, monospace);
  font-size: var(--font-size-xs);
  box-sizing: border-box;
}

.plugin-source-custom:focus {
  outline: none;
  border-color: var(--accent-color);
}

.plugin-source-hint {
  margin: 4px 9px 6px;
  font-size: var(--font-size-xs);
  line-height: 1.55;
  color: var(--text-tertiary);
}

.plugin-source-error {
  margin: 0 9px 6px;
  font-size: var(--font-size-xs);
  color: var(--error-dark);
}

.plugin-guide {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 10px;
  padding: 10px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--surface-muted);
}

.plugin-guide-example {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 7px 9px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  text-align: left;
  font: inherit;
  cursor: pointer;
  transition: background var(--motion-fast);
}

.plugin-guide-example:hover {
  background: var(--surface-hover);
}

.plugin-guide-example code {
  font-family: var(--font-mono, monospace);
  font-size: var(--font-size-xs);
  color: var(--text-primary);
  overflow-wrap: anywhere;
}

.plugin-guide-example span {
  font-size: var(--font-size-xs);
  color: var(--text-tertiary);
}

.plugin-guide-note {
  margin: 6px 1px 0;
  font-size: var(--font-size-xs);
  line-height: 1.55;
  color: var(--text-tertiary);
}

.plugin-dialog-error {
  margin: 10px 0 0;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: rgba(var(--error-rgb), 0.1);
  color: var(--error-dark);
  font-size: var(--font-size-xs);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.plugin-preview {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
  padding: 10px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--surface-muted);
  font-size: var(--font-size-xs);
}

.plugin-preview-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  color: var(--text-secondary);
}

.plugin-preview-head strong {
  color: var(--text-primary);
  overflow-wrap: anywhere;
}

.plugin-preview-desc,
.plugin-preview-counts {
  margin: 0;
  color: var(--text-tertiary);
  line-height: 1.5;
}

.plugin-preview-permissions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.plugin-preview-label {
  color: var(--text-secondary);
}

.plugin-preview-permission {
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-secondary);
}

.plugin-preview-permission.is-high {
  color: var(--error-dark);
}

.plugin-dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 16px 22px 18px;
}

.plugin-dialog-footer .btn {
  min-width: 76px;
}

.plugin-source-pop-enter-active,
.plugin-source-pop-leave-active {
  transition:
    opacity var(--motion-base) ease,
    transform var(--motion-base) ease;
  transform-origin: top;
}

.plugin-source-pop-enter-from,
.plugin-source-pop-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

/* 入场动画只作用于卡片：遮罩层始终不透明，动画帧被节流时也不会留下不可见却拦截点击的全屏层 */
@keyframes plugin-dialog-in {
  from {
    transform: scale(0.97) translateY(4px);
    opacity: 0.85;
  }
}

@media (prefers-reduced-motion: reduce) {
  .plugin-dialog {
    animation: none;
  }
}
</style>
