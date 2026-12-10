import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const rendererRoot = path.join(root, 'src/renderer/src')

const CONTROL_COMPONENTS = new Set([
  'components/base/AppInput/AppInput.vue',
  'components/base/AppTextarea/AppTextarea.vue',
  'components/base/AppSelect/AppSelect.vue',
  'components/base/AppCheckbox/AppCheckbox.vue',
  'components/base/AppSwitch/AppSwitch.vue',
  'components/base/AppColorPicker/AppColorPicker.vue',
  'components/base/AppRangeSlider/AppRangeSlider.vue',
  'components/base/AppFilePicker/AppFilePicker.vue',
  'components/base/RadioOption/RadioOption.vue',
  // 单元格编辑器依赖原生焦点/提交行为，控件样式由结果网格接管
  'views/database/components/TypedCellInput.vue',
  // 共享按钮自身
  'components/base/AppButton/AppButton.vue'
])

const BUTTON_TOKENS = new Set([
  'btn',
  'btn-primary',
  'btn-secondary',
  'btn-ghost',
  'btn-warning',
  'btn-danger',
  'btn-xl',
  'btn-lg',
  'btn-md',
  'btn-sm',
  'btn-xs',
  'btn-icon',
  'btn-icon-danger'
])

function listVueFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) files.push(...listVueFiles(full))
    else if (entry.name.endsWith('.vue')) files.push(full)
  }
  return files
}

function classify(relPath) {
  return {
    templateChunk: fs.readFileSync(path.join(rendererRoot, relPath), 'utf8').split('<script')[0]
  }
}

const vueFiles = listVueFiles(rendererRoot).map((full) => path.relative(rendererRoot, full).split(path.sep).join('/'))

function classTokens(text) {
  const tokens = []
  for (const match of text.matchAll(/class="([^"]*)"/g)) {
    tokens.push(...match[1].split(/\s+/).filter(Boolean))
  }
  for (const match of text.matchAll(/:class="([^"]*)"/g)) {
    for (const inner of match[1].matchAll(/'([^']*)'|"([^"]*)"/g)) {
      tokens.push(...(inner[1] ?? inner[2]).split(/\s+/).filter(Boolean))
    }
  }
  return tokens
}

// 品牌/可视化资源允许内联 SVG（引擎 logo、ER 图、趋势图、图表）
const SVG_VISUALIZATIONS = new Set([
  'views/database/components/EngineLogo.vue',
  'views/database/components/ErDialog.vue',
  'views/database/components/QueryChart/QueryChart.vue',
  'views/database/components/ServerStatusDialog.vue'
])

describe('native controls are wrapped by shared components', () => {
  it('only shared control components render native input/select/textarea/datalist', () => {
    const offenders = []
    for (const rel of vueFiles) {
      if (CONTROL_COMPONENTS.has(rel)) continue
      const { templateChunk } = classify(rel)
      if (/<(input|select|textarea|datalist)\b/.test(templateChunk)) offenders.push(rel)
    }
    expect(offenders).toEqual([])
  })

  it('button styling classes only appear on AppButton', () => {
    const offenders = []
    for (const rel of vueFiles) {
      if (CONTROL_COMPONENTS.has(rel)) continue
      const tokens = classTokens(classify(rel).templateChunk)
      const hits = tokens.filter((token) => BUTTON_TOKENS.has(token))
      if (hits.length) offenders.push(`${rel}: ${[...new Set(hits)].join(', ')}`)
    }
    expect(offenders).toEqual([])
  })

  it('database page uses AppIcon instead of inline svg outside brand/visualization files', () => {
    const offenders = []
    for (const rel of vueFiles) {
      if (!rel.startsWith('views/database/')) continue
      if (SVG_VISUALIZATIONS.has(rel)) continue
      if (/<svg\b/.test(classify(rel).templateChunk)) offenders.push(rel)
    }
    expect(offenders).toEqual([])
  })
})
