import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const COMPONENTS = [
  'src/renderer/src/components/base/MessageDialog.vue',
  'src/renderer/src/components/business/settings/SettingModelPicker.vue',
  'src/renderer/src/components/base/RadioOption.vue',
  'src/renderer/src/components/base/AppSelect.vue',
  'src/renderer/src/components/base/AppInput.vue',
  'src/renderer/src/components/base/AppTextarea.vue',
  'src/renderer/src/components/base/AppColorPicker.vue',
  'src/renderer/src/components/base/TabBar.vue',
  'src/renderer/src/components/base/OverflowMenu.vue',
  'src/renderer/src/components/base/Toast.vue',
  'src/renderer/src/components/base/HoverPopover.vue',
  'src/renderer/src/components/business/SendToMenu.vue',
  'src/renderer/src/components/layout/SplitPicker.vue',
  'src/renderer/src/components/electron/NotificationCenter.vue',
  'src/renderer/src/components/business/SearchModal.vue',
  'src/renderer/src/components/business/PluginInstallDialog.vue',
  'src/renderer/src/components/base/EmptyState.vue',
  'src/renderer/src/components/base/CopyButton.vue',
  'src/renderer/src/components/business/FilePropertiesDialog.vue'
]

const SIZE_RULE = /\.is-(xl|lg|sm|xs)\b/g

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
    expect(source).toContain("['xl', 'lg', 'md', 'sm', 'xs']")
    expect(source).toMatch(/default: 'md'/)
    expect(source).toContain('sizeClass')
  })

  it.each(COMPONENTS)('%s styles every non-default size via tokens', (file) => {
    const style = readStyle(file)
    const sizes = [...style.matchAll(SIZE_RULE)].map((match) => match[1])
    expect(new Set(sizes)).toEqual(new Set(['xl', 'lg', 'sm', 'xs']))
    expect(style).toMatch(/var\(--(control-height|font-size|icon-size)/)
  })
})
