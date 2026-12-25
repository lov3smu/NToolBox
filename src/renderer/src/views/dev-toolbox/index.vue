<template>
  <PageLayout tool-path="/dev-toolbox">
    <div class="page-body devt-page">
      <section class="panel">
        <div class="panel-header">
          <span class="panel-title">{{ t('开发小工具') }}</span>
          <span class="panel-hint">{{ t('解析、计算与代码生成均在本地完成') }}</span>
        </div>
        <div class="panel-body devt-stack">
          <div class="devt-tabs" role="tablist" :aria-label="t('开发小工具')">
            <button
              v-for="tab in DEV_TOOLBOX_TABS"
              :key="tab.id"
              type="button"
              role="tab"
              class="devt-tab"
              :class="{ 'is-active': activeTab === tab.id }"
              :aria-selected="activeTab === tab.id"
              @click="selectTab(tab.id)"
            >
              {{ t(tab.label) }}
            </button>
          </div>
          <p class="devt-hint">{{ t(activeTabMeta.hint) }}</p>
        </div>
      </section>

      <template v-if="activeTab === 'jwt'">
        <div class="devt-grid">
          <section class="panel">
            <div class="panel-header">
              <span class="panel-title">{{ t('JWT Token') }}</span>
              <span class="panel-hint">{{ t('本地解析，不会上传') }}</span>
            </div>
            <div class="panel-body devt-stack">
              <div class="devt-field">
                <AppTextarea
                  v-model="jwtToken"
                  class="devt-textarea devt-textarea-sm"
                  mono
                  :placeholder="t('粘贴 header.payload.signature')"
                  spellcheck="false"
                />
              </div>
              <div class="devt-field">
                <span class="devt-field-label">{{ t('校验密钥（可选）') }}</span>
                <AppInput
                  v-model="jwtSecret"
                  class="devt-input"
                  type="password"
                  autocomplete="off"
                  mono
                  clearable
                  :placeholder="t('HS256 / HS384 / HS512 密钥')"
                />
                <span class="devt-hint">{{ t('仅用于本机校验 HMAC 签名，不会保存到配置') }}</span>
              </div>
              <div class="devt-actions">
                <AppButton size="sm" :disabled="!jwtResult?.ok || !jwtSecret" @click="verifyJwt">
                  {{ t('校验签名') }}
                </AppButton>
                <CopyButton :text="jwtSummary" :label="t('复制结果')" variant="primary" size="sm" />
              </div>
              <div v-if="jwtVerify.state !== 'idle'" class="devt-status">
                <span
                  class="devt-status-badge"
                  :class="
                    jwtVerify.state === 'valid'
                      ? 'is-ok'
                      : jwtVerify.state === 'invalid' || jwtVerify.state === 'error'
                        ? 'is-error'
                        : 'is-warn'
                  "
                >
                  {{ jwtVerify.message }}
                </span>
              </div>
            </div>
          </section>

          <section class="panel">
            <div class="panel-header">
              <span class="panel-title">{{ t('解析结果') }}</span>
              <span v-if="jwtResult?.ok" class="panel-hint">{{ t('{p0} 个声明', { p0: jwtResult.claimCount }) }}</span>
            </div>
            <div class="panel-body devt-stack">
              <div v-if="jwtError" class="devt-error">{{ jwtError }}</div>
              <template v-else-if="jwtResult?.ok">
                <div class="devt-status">
                  <span class="devt-status-badge is-ok">{{ jwtResult.algorithm }}</span>
                  <span v-if="jwtResult.type" class="devt-status-badge">{{ jwtResult.type }}</span>
                  <span class="devt-status-badge" :class="jwtStatusClass">{{ jwtStatusLabel }}</span>
                  <span v-if="jwtResult.unsigned" class="devt-status-badge is-warn">{{ t('未签名') }}</span>
                </div>
                <div v-if="jwtResult.expiresAt || jwtResult.issuedAt || jwtResult.notBefore" class="devt-time-list">
                  <span v-if="jwtResult.expiresAt">{{ t('过期时间') }}：{{ jwtResult.expiresAt }}</span>
                  <span v-if="jwtResult.issuedAt">{{ t('签发时间') }}：{{ jwtResult.issuedAt }}</span>
                  <span v-if="jwtResult.notBefore">{{ t('生效时间') }}：{{ jwtResult.notBefore }}</span>
                </div>
                <pre class="devt-code-block devt-code-tall">{{ jwtSummary }}</pre>
              </template>
              <div v-else class="devt-hint">{{ t('输入 JWT 后会实时显示 Header 与 Payload') }}</div>
            </div>
          </section>
        </div>
      </template>

      <template v-else-if="activeTab === 'hash'">
        <div class="devt-grid">
          <section class="panel">
            <div class="panel-header">
              <span class="panel-title">{{ t('输入内容') }}</span>
              <span class="panel-hint">{{ t('{p0} 字符', { p0: hashText.length }) }}</span>
            </div>
            <div class="panel-body devt-stack">
              <AppTextarea
                v-model="hashText"
                class="devt-textarea devt-textarea-sm"
                mono
                :placeholder="t('输入要计算哈希的文本')"
                spellcheck="false"
              />
              <div class="devt-field-grid">
                <div class="devt-field">
                  <span class="devt-field-label">{{ t('算法') }}</span>
                  <AppSelect v-model="hashAlgorithm" :options="hashAlgorithmOptions" size="sm" />
                </div>
                <div class="devt-field">
                  <span class="devt-field-label">{{ t('输出格式') }}</span>
                  <div class="devt-toolbar">
                    <button
                      v-for="item in HASH_OUTPUT_ENCODINGS"
                      :key="item"
                      type="button"
                      class="devt-chip"
                      :class="{ 'is-active': hashOutput === item }"
                      :aria-pressed="hashOutput === item"
                      @click="hashOutput = item"
                    >
                      {{ item === 'hex' ? 'HEX' : 'Base64' }}
                    </button>
                  </div>
                </div>
              </div>
              <div class="devt-field">
                <span class="devt-field-label">{{ t('HMAC 密钥（可选）') }}</span>
                <AppInput
                  v-model="hashSecret"
                  class="devt-input"
                  type="password"
                  autocomplete="off"
                  mono
                  clearable
                  :placeholder="t('填写后改为计算 HMAC')"
                />
              </div>
            </div>
          </section>

          <section class="panel">
            <div class="panel-header">
              <span class="panel-title">{{ t('计算结果') }}</span>
              <span v-if="hashState.mode" class="panel-hint">
                {{ hashState.mode === 'hmac' ? t('HMAC') : t('摘要') }}
              </span>
            </div>
            <div class="panel-body devt-stack">
              <div v-if="hashState.error" class="devt-error">{{ hashState.error }}</div>
              <template v-else>
                <pre class="devt-code-block devt-code-tall">{{ hashState.value || t('输入文本后自动计算') }}</pre>
                <div class="devt-actions">
                  <CopyButton :text="hashState.value" :label="t('复制结果')" variant="primary" size="sm" />
                </div>
              </template>
            </div>
          </section>
        </div>
      </template>

      <template v-else-if="activeTab === 'uuid'">
        <section class="panel">
          <div class="panel-header">
            <span class="panel-title">{{ t('生成标识符') }}</span>
            <span class="panel-hint">{{ t('最多一次生成 50 条') }}</span>
          </div>
          <div class="panel-body devt-stack">
            <div class="devt-toolbar">
              <button
                v-for="item in IDENTIFIER_FORMATS"
                :key="item"
                type="button"
                class="devt-chip"
                :class="{ 'is-active': uuidFormat === item }"
                :aria-pressed="uuidFormat === item"
                @click="uuidFormat = item"
              >
                {{ item === 'uuid' ? 'UUID v4' : 'ULID' }}
              </button>
              <label class="devt-inline-field">
                <span class="devt-field-label">{{ t('数量') }}</span>
                <AppInput v-model.number="uuidCount" class="devt-input-number" type="number" min="1" max="50" />
              </label>
              <label class="devt-check">
                <AppSwitch v-model="uuidUppercase" :disabled="uuidFormat === 'ulid'" />
                <span>{{ t('大写') }}</span>
              </label>
              <span class="devt-spacer" />
              <AppButton size="sm" @click="generateIdentifierValues">{{ t('重新生成') }}</AppButton>
              <CopyButton
                :text="uuidValues.join('\n')"
                :label="t('复制全部')"
                variant="primary"
                size="sm"
                :disabled="!uuidValues.length"
              />
            </div>
            <div v-if="uuidError" class="devt-error">{{ uuidError }}</div>
            <div v-else class="devt-id-list">
              <div v-for="(value, index) in uuidValues" :key="`${index}-${value}`" class="devt-id-row">
                <span class="devt-id-index">{{ index + 1 }}</span>
                <code class="devt-id-value">{{ value }}</code>
                <CopyButton :text="value" size="xs" />
              </div>
            </div>
          </div>
        </section>
      </template>

      <template v-else-if="activeTab === 'color'">
        <div class="devt-grid">
          <section class="panel">
            <div class="panel-header">
              <span class="panel-title">{{ t('颜色值') }}</span>
              <span class="panel-hint">{{ t('支持 HEX、RGB、HSL') }}</span>
            </div>
            <div class="panel-body devt-stack">
              <div class="devt-field">
                <span class="devt-field-label">{{ t('输入颜色') }}</span>
                <AppInput
                  v-model="colorInput"
                  class="devt-input"
                  mono
                  clearable
                  spellcheck="false"
                  :placeholder="t('例如 #3366ff 或 rgb(51, 102, 255)')"
                />
              </div>
              <div class="devt-toolbar">
                <button
                  v-for="preset in COLOR_PRESETS"
                  :key="preset"
                  type="button"
                  class="devt-chip"
                  :class="{ 'is-active': colorInput.trim().toLowerCase() === preset }"
                  @click="colorInput = preset"
                >
                  <span class="devt-color-dot" :style="{ background: preset }" />
                  {{ preset }}
                </button>
              </div>
              <div class="devt-color-preview" :style="colorResult.ok ? { background: colorResult.css } : undefined" />
              <div v-if="colorError" class="devt-error">{{ colorError }}</div>
            </div>
          </section>

          <section class="panel">
            <div class="panel-header">
              <span class="panel-title">{{ t('转换结果') }}</span>
              <CopyButton
                v-if="colorResult.ok"
                :text="colorOutputText"
                :label="t('复制全部')"
                variant="primary"
                size="sm"
              />
            </div>
            <div class="panel-body devt-stack">
              <template v-if="colorResult.ok">
                <div class="devt-kv-list">
                  <div v-for="row in colorRows" :key="row.label" class="devt-kv-row">
                    <span class="devt-kv-label">{{ row.label }}</span>
                    <code class="devt-kv-value">{{ row.value }}</code>
                    <CopyButton :text="row.value" size="xs" />
                  </div>
                </div>
                <div v-if="paletteResult?.ok" class="devt-palette">
                  <div v-for="item in paletteResult.palette" :key="item.step" class="devt-palette-item">
                    <div class="devt-palette-swatch" :style="{ background: item.hex }" />
                    <div class="devt-palette-meta">
                      <span class="devt-palette-step">{{ item.step }}</span>
                      <code class="devt-palette-hex">{{ item.hex }}</code>
                      <CopyButton :text="item.hex" size="xs" />
                    </div>
                  </div>
                </div>
              </template>
              <div v-else class="devt-hint">{{ t('输入有效颜色后显示转换结果与色板') }}</div>
            </div>
          </section>
        </div>
      </template>

      <template v-else>
        <div class="devt-grid">
          <section class="panel">
            <div class="panel-header">
              <span class="panel-title">{{ t('CSS 片段') }}</span>
              <span class="panel-hint">{{ t('参数变化时实时更新') }}</span>
            </div>
            <div class="panel-body devt-stack">
              <div class="devt-toolbar">
                <button
                  v-for="item in cssKindOptions"
                  :key="item.value"
                  type="button"
                  class="devt-chip"
                  :class="{ 'is-active': cssForm.kind === item.value }"
                  :aria-pressed="cssForm.kind === item.value"
                  @click="cssForm.kind = item.value"
                >
                  {{ item.label }}
                </button>
              </div>

              <template v-if="cssForm.kind === 'gradient'">
                <div class="devt-field-grid">
                  <div class="devt-field">
                    <span class="devt-field-label">{{ t('起始色') }}</span>
                    <AppInput v-model="cssForm.colorA" class="devt-input" mono spellcheck="false" />
                  </div>
                  <div class="devt-field">
                    <span class="devt-field-label">{{ t('结束色') }}</span>
                    <AppInput v-model="cssForm.colorB" class="devt-input" mono spellcheck="false" />
                  </div>
                  <div class="devt-field">
                    <span class="devt-field-label">{{ t('角度') }}</span>
                    <AppInput v-model.number="cssForm.angle" class="devt-input" type="number" min="0" max="360" />
                  </div>
                </div>
              </template>

              <template v-else-if="cssForm.kind === 'shadow'">
                <div class="devt-field-grid">
                  <div class="devt-field devt-field-wide">
                    <span class="devt-field-label">{{ t('阴影颜色') }}</span>
                    <AppInput v-model="cssForm.shadowColor" class="devt-input" mono spellcheck="false" />
                  </div>
                  <div class="devt-field">
                    <span class="devt-field-label">X</span>
                    <AppInput v-model.number="cssForm.x" class="devt-input" type="number" />
                  </div>
                  <div class="devt-field">
                    <span class="devt-field-label">Y</span>
                    <AppInput v-model.number="cssForm.y" class="devt-input" type="number" />
                  </div>
                  <div class="devt-field">
                    <span class="devt-field-label">{{ t('模糊') }}</span>
                    <AppInput v-model.number="cssForm.shadowBlur" class="devt-input" type="number" min="0" />
                  </div>
                  <div class="devt-field">
                    <span class="devt-field-label">{{ t('扩散') }}</span>
                    <AppInput v-model.number="cssForm.spread" class="devt-input" type="number" />
                  </div>
                </div>
                <label class="devt-check">
                  <AppSwitch v-model="cssForm.inset" />
                  <span>inset</span>
                </label>
              </template>

              <template v-else-if="cssForm.kind === 'glass'">
                <div class="devt-field-grid">
                  <div class="devt-field devt-field-wide">
                    <span class="devt-field-label">{{ t('玻璃颜色') }}</span>
                    <AppInput v-model="cssForm.glassColor" class="devt-input" mono spellcheck="false" />
                  </div>
                  <div class="devt-field">
                    <span class="devt-field-label">{{ t('不透明度') }}</span>
                    <AppInput
                      v-model.number="cssForm.glassOpacity"
                      class="devt-input"
                      type="number"
                      min="0"
                      max="100"
                    />
                  </div>
                  <div class="devt-field">
                    <span class="devt-field-label">{{ t('模糊') }}</span>
                    <AppInput v-model.number="cssForm.glassBlur" class="devt-input" type="number" min="0" max="60" />
                  </div>
                  <div class="devt-field">
                    <span class="devt-field-label">{{ t('圆角') }}</span>
                    <AppInput v-model.number="cssForm.glassRadius" class="devt-input" type="number" min="0" max="200" />
                  </div>
                  <div class="devt-field">
                    <span class="devt-field-label">{{ t('边框不透明度') }}</span>
                    <AppInput
                      v-model.number="cssForm.borderOpacity"
                      class="devt-input"
                      type="number"
                      min="0"
                      max="1"
                      step="0.05"
                    />
                  </div>
                </div>
              </template>

              <template v-else>
                <div class="devt-field-grid">
                  <div class="devt-field">
                    <span class="devt-field-label">{{ t('圆角') }}</span>
                    <AppInput v-model.number="cssForm.radius" class="devt-input" type="number" min="0" max="200" />
                  </div>
                </div>
              </template>
            </div>
          </section>

          <section class="panel">
            <div class="panel-header">
              <span class="panel-title">{{ t('预览与代码') }}</span>
              <CopyButton
                :text="cssResult.ok ? cssResult.css : ''"
                :label="t('复制 CSS')"
                variant="primary"
                size="sm"
                :disabled="!cssResult.ok"
              />
            </div>
            <div class="panel-body devt-stack">
              <div class="devt-css-stage">
                <div class="devt-css-preview" :style="cssPreviewStyle" />
              </div>
              <div v-if="cssError" class="devt-error">{{ cssError }}</div>
              <pre v-else class="devt-code-block">{{ cssResult.css }}</pre>
            </div>
          </section>
        </div>
      </template>
    </div>
  </PageLayout>
</template>

<script setup lang="ts">
defineOptions({ name: 'DevToolbox' })
import { computed, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { PageLayout, AppButton, AppInput, AppSelect, AppSwitch, AppTextarea, CopyButton } from '@/components'
import { t } from '@/i18n'
import {
  CSS_SNIPPET_KINDS,
  DEV_TOOLBOX_TAB_IDS,
  HASH_ALGORITHMS,
  HASH_OUTPUT_ENCODINGS,
  IDENTIFIER_FORMATS,
  buildColorPalette,
  buildCssSnippet,
  computeHash,
  decodeJwt,
  formatJwtSummary,
  generateUuids,
  parseColorValue,
  verifyJwtHmac
} from '@shared/devTools'
import '@/styles/dev-tools.css'

const DEV_TOOLBOX_TABS = Object.freeze([
  { id: 'jwt', label: 'JWT 解析', hint: '本地解析 JWT，可用密钥校验 HS256/384/512 签名；内容不会离开本机' },
  { id: 'hash', label: 'Hash / HMAC', hint: '输入内容后自动计算摘要，填写密钥时改为 HMAC' },
  { id: 'uuid', label: 'UUID / ULID', hint: '批量生成 UUID v4 或 ULID，最多一次生成 50 条' },
  { id: 'color', label: '颜色转换', hint: '输入 HEX、RGB 或 HSL 色值，实时生成格式与色板' },
  { id: 'css', label: 'CSS 生成', hint: '调整参数实时生成 CSS 片段，可直接复制到项目' }
])

const COLOR_PRESETS = Object.freeze(['#3366ff', '#22c55e', '#f97316', '#ef4444', '#8b5cf6', '#0ea5e9'])
const CSS_KIND_LABELS = Object.freeze({
  gradient: '渐变',
  shadow: '阴影',
  glass: '毛玻璃',
  radius: '圆角'
})

const route = useRoute()
const router = useRouter()

function normalizeTab(raw) {
  const value = typeof raw === 'string' ? raw.trim() : ''
  return DEV_TOOLBOX_TAB_IDS.includes(value) ? value : ''
}

const activeTab = ref(normalizeTab(route.query.tab) || 'jwt')
const activeTabMeta = computed(
  () => DEV_TOOLBOX_TABS.find((item) => item.id === activeTab.value) || DEV_TOOLBOX_TABS[0]
)

watch(
  () => route.query.tab,
  (value) => {
    const next = normalizeTab(value)
    if (next && next !== activeTab.value) activeTab.value = next
  }
)

function selectTab(tab) {
  if (!DEV_TOOLBOX_TAB_IDS.includes(tab)) return
  activeTab.value = tab
  if (route.query.tab !== tab) void router.replace({ path: route.path, query: { ...route.query, tab } })
}

// JWT
const jwtToken = ref('')
const jwtSecret = ref('')
const jwtResult = computed(() => (jwtToken.value.trim() ? decodeJwt(jwtToken.value) : null))
const jwtError = computed(() => (jwtResult.value && !jwtResult.value.ok ? t(jwtResult.value.error) : ''))
const jwtSummary = computed(() => (jwtResult.value?.ok ? formatJwtSummary(jwtResult.value) : ''))
const jwtStatusLabel = computed(() => {
  if (!jwtResult.value?.ok) return ''
  switch (jwtResult.value.status) {
    case 'expired':
      return t('已过期')
    case 'not-yet-valid':
      return t('尚未生效')
    case 'valid':
      return t('未过期')
    default:
      return t('无过期时间')
  }
})
const jwtStatusClass = computed(() => {
  if (!jwtResult.value?.ok) return ''
  if (jwtResult.value.status === 'expired') return 'is-error'
  if (jwtResult.value.status === 'not-yet-valid' || jwtResult.value.status === 'no-expiry') return 'is-warn'
  return 'is-ok'
})
const jwtVerify = reactive({ state: 'idle', message: '' })

watch([jwtToken, jwtSecret], () => {
  jwtVerify.state = 'idle'
  jwtVerify.message = ''
})

async function verifyJwt() {
  if (!jwtResult.value?.ok) return
  if (!jwtSecret.value) {
    jwtVerify.state = 'error'
    jwtVerify.message = t('请输入用于校验的密钥')
    return
  }
  jwtVerify.state = 'loading'
  jwtVerify.message = t('校验中...')
  const verified = await verifyJwtHmac(jwtToken.value, jwtSecret.value)
  if (!verified.ok) {
    jwtVerify.state = 'error'
    jwtVerify.message = t(verified.error)
    return
  }
  jwtVerify.state = verified.valid ? 'valid' : 'invalid'
  jwtVerify.message = verified.valid ? t('签名有效') : t('签名无效')
}

// Hash
const hashText = ref('')
const hashAlgorithm = ref('sha256')
const hashOutput = ref('hex')
const hashSecret = ref('')
const hashState = reactive({ value: '', loading: false, error: '', mode: '' })
const hashAlgorithmOptions = HASH_ALGORITHMS.map((item) => ({ value: item.id, label: item.label }))
let hashTimer: ReturnType<typeof setTimeout> | null = null
let hashSeq = 0

function scheduleHash() {
  if (hashTimer) clearTimeout(hashTimer)
  hashState.error = ''
  if (!hashText.value) {
    hashSeq += 1
    hashState.value = ''
    hashState.loading = false
    hashState.mode = ''
    return
  }
  hashState.loading = true
  hashTimer = setTimeout(async () => {
    hashTimer = null
    const seq = ++hashSeq
    const result = await computeHash({
      text: hashText.value,
      algorithm: hashAlgorithm.value,
      secret: hashSecret.value,
      output: hashOutput.value
    })
    if (seq !== hashSeq) return
    hashState.loading = false
    if (result.ok) {
      hashState.value = result.value
      hashState.mode = result.mode
    } else {
      hashState.value = ''
      hashState.mode = ''
      hashState.error = t(result.error)
    }
  }, 120)
}

watch([hashText, hashAlgorithm, hashOutput, hashSecret], scheduleHash)

// UUID / ULID
const uuidFormat = ref('uuid')
const uuidCount = ref(5)
const uuidUppercase = ref(false)
const uuidValues = ref<string[]>([])
const uuidError = ref('')

function generateIdentifierValues() {
  const result = generateUuids({
    format: uuidFormat.value,
    count: Number(uuidCount.value),
    uppercase: uuidUppercase.value && uuidFormat.value === 'uuid'
  })
  if (!result.ok) {
    uuidError.value = t(result.error)
    uuidValues.value = []
    return
  }
  uuidError.value = ''
  uuidValues.value = result.values
}

generateIdentifierValues()
watch([uuidFormat, uuidUppercase], generateIdentifierValues)

// Color
const colorInput = ref('#3366ff')
const colorResult = computed(() => parseColorValue(colorInput.value))
const colorError = computed(() =>
  colorResult.value.ok || !colorInput.value.trim() ? '' : t(colorResult.value.error || '无法识别颜色')
)
const paletteResult = computed(() => (colorResult.value.ok ? buildColorPalette(colorResult.value) : null))
const colorRows = computed(() => {
  if (!colorResult.value.ok) return []
  const color = colorResult.value
  return [
    { label: 'HEX', value: color.a < 1 ? color.alphaHex : color.hex },
    { label: 'RGB', value: color.rgb },
    { label: 'RGBA', value: color.rgba },
    { label: 'HSL', value: color.hsl },
    { label: 'HSLA', value: color.hsla }
  ]
})
const colorOutputText = computed(() => colorRows.value.map((row) => `${row.label}: ${row.value}`).join('\n'))

// CSS
const cssForm = reactive({
  kind: 'gradient',
  colorA: '#596bd4',
  colorB: '#22c55e',
  angle: 135,
  shadowColor: 'rgba(0, 0, 0, 0.25)',
  x: 0,
  y: 8,
  shadowBlur: 24,
  spread: 0,
  inset: false,
  glassColor: '#ffffff',
  glassOpacity: 14,
  glassBlur: 16,
  glassRadius: 16,
  borderOpacity: 0.24,
  radius: 12
})
const cssKindOptions = computed(() =>
  CSS_SNIPPET_KINDS.map((kind) => ({ value: kind, label: t(CSS_KIND_LABELS[kind]) }))
)
const cssInput = computed(() => {
  if (cssForm.kind === 'gradient') {
    return { kind: 'gradient', from: cssForm.colorA, to: cssForm.colorB, angle: cssForm.angle }
  }
  if (cssForm.kind === 'shadow') {
    return {
      kind: 'shadow',
      color: cssForm.shadowColor,
      x: cssForm.x,
      y: cssForm.y,
      blur: cssForm.shadowBlur,
      spread: cssForm.spread,
      inset: cssForm.inset
    }
  }
  if (cssForm.kind === 'glass') {
    return {
      kind: 'glass',
      color: cssForm.glassColor,
      opacity: cssForm.glassOpacity,
      blur: cssForm.glassBlur,
      radius: cssForm.glassRadius,
      borderOpacity: cssForm.borderOpacity
    }
  }
  return { kind: 'radius', radius: cssForm.radius }
})
const cssResult = computed(() => buildCssSnippet(cssInput.value))
const cssError = computed(() => (cssResult.value.ok ? '' : t(cssResult.value.error || 'CSS 生成失败')))
const cssPreviewStyle = computed(() => (cssResult.value.ok ? cssResult.value.style : {}))

onUnmounted(() => {
  if (hashTimer) clearTimeout(hashTimer)
  hashSeq += 1
})
</script>
