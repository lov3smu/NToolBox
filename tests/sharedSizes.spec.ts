import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const COMPONENTS = [
  'src/renderer/src/components/base/MessageDialog/MessageDialog.vue',
  'src/renderer/src/components/business/SettingModelPicker/SettingModelPicker.vue',
  'src/renderer/src/components/base/AppDateTimePicker/AppDateTimePicker.vue',
  'src/renderer/src/components/base/RadioOption/RadioOption.vue',
  'src/renderer/src/components/base/AppSelect/AppSelect.vue',
  'src/renderer/src/components/base/AppInput/AppInput.vue',
  'src/renderer/src/components/base/AppTextarea/AppTextarea.vue',
  'src/renderer/src/components/base/AppColorPicker/AppColorPicker.vue',
  'src/renderer/src/components/base/TabBar/TabBar.vue',
  'src/renderer/src/components/base/OverflowMenu/OverflowMenu.vue',
  'src/renderer/src/components/base/Toast/Toast.vue',
  'src/renderer/src/components/base/HoverPopover/HoverPopover.vue',
  'src/renderer/src/components/business/SendToMenu/SendToMenu.vue',
  'src/renderer/src/components/layout/SplitPicker/SplitPicker.vue',
  'src/renderer/src/components/electron/NotificationCenter/NotificationCenter.vue',
  'src/renderer/src/components/business/SearchModal/SearchModal.vue',
  'src/renderer/src/components/business/PluginInstallDialog/PluginInstallDialog.vue',
  'src/renderer/src/components/base/EmptyState/EmptyState.vue',
  'src/renderer/src/components/base/CopyButton/CopyButton.vue',
  'src/renderer/src/components/business/FileExplorer/components/FilePropertiesDialog/FilePropertiesDialog.vue'
]

const SIZE_RULE = /\.is-?(Xl|Lg|Sm|Xs)\b/gi

// 样式可内联或抽到外部文件（<style scoped src="...">），两种形式都要检查到
function readStyle(file) {
  const full = path.join(root, file)
  const source = fs.readFileSync(full, 'utf8')
  const style = source.slice(source.indexOf('<style'))
  const src = style.match(/<style[^>]*\bsrc="([^"]+)"/)
  if (!src) return style
  return style + fs.readFileSync(path.resolve(path.dirname(full), src[1]), 'utf8')
}

describe('shared component sizes', () => {
  it.each(COMPONENTS)('%s exposes five sizes and defaults to md', (file) => {
    const source = fs.readFileSync(path.join(root, file), 'utf8')
    expect(source).toContain("from '@/constants/ui'")
    expect(source).toContain('normalizeComponentSize')
    expect(source).toMatch(/default: 'md'|size: 'md'/)
    expect(source).toContain('sizeClass')
  })

  it.each(COMPONENTS)('%s styles every non-default size via tokens', (file) => {
    const style = readStyle(file)
    const sizes = [...style.matchAll(SIZE_RULE)].map((match) => match[1].toLowerCase())
    expect(new Set(sizes)).toEqual(new Set(['xl', 'lg', 'sm', 'xs']))
    expect(style).toMatch(/var\(--(control-height|font-size|icon-size)/)
  })
})
