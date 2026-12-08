<template>
  <button
    type="button"
    :class="[
      $style.copyButton,
      $style[styleKey('is', sizeClass)],
      $style[styleKey('is', variantClass)],
      { [$style.isCopied]: state === 'copied', [$style.isFailed]: state === 'failed' }
    ]"
    :title="resolvedTitle"
    :aria-label="resolvedTitle"
    :disabled="disabled || !text"
    @click="handleCopy"
  >
    <AppIcon :name="state === 'copied' ? 'check' : icon" :size="iconSize" />
    <span v-if="label" class="copy-button-label">{{ label }}</span>
  </button>
</template>

<script setup lang="ts">
import { styleKey } from '@/utils/css'
import type { CopyButtonProps, CopyButtonEmits } from './types'
import { computed, onBeforeUnmount, ref } from 'vue'
import { t } from '@/i18n'
import AppIcon from '@/components/base/AppIcon/AppIcon.vue'
import { useToast } from '@/composables'
import { copyToClipboard } from '@/utils/clipboard'

const SIZES = ['xl', 'lg', 'md', 'sm', 'xs']
const VARIANTS = ['icon', 'primary', 'secondary', 'ghost']
const ICON_SIZES = { xl: 20, lg: 20, md: 16, sm: 16, xs: 14 }

const props = withDefaults(defineProps<CopyButtonProps>(), {
  text: '',
  label: '',
  title: '',
  icon: 'copy',
  variant: 'icon',
  size: 'md',
  disabled: false,
  notify: true,
  successMessage: '',
  errorMessage: ''
})

const emit = defineEmits<CopyButtonEmits>()
const { showSuccess, showError } = useToast()

const state = ref('')
const sizeClass = computed(() => (SIZES.includes(props.size) ? props.size : 'md'))
const variantClass = computed(() => (VARIANTS.includes(props.variant) ? props.variant : 'icon'))
const iconSize = computed(() => ICON_SIZES[sizeClass.value])
const resolvedTitle = computed(() => props.title || t('复制'))

let stateTimer = null

function flash(next) {
  state.value = next
  if (stateTimer) clearTimeout(stateTimer)
  stateTimer = setTimeout(() => {
    state.value = ''
    stateTimer = null
  }, 1500)
}

async function handleCopy() {
  if (props.disabled || !props.text) return
  const ok = await copyToClipboard(props.text)
  flash(ok ? 'copied' : 'failed')
  if (ok) {
    emit('copied')
    if (props.notify) showSuccess(props.successMessage || t('已复制到剪贴板'))
  } else {
    emit('failed')
    if (props.notify) showError(props.errorMessage || t('复制失败'))
  }
}

onBeforeUnmount(() => {
  if (stateTimer) clearTimeout(stateTimer)
})
</script>

<style module lang="scss" src="./style.module.scss"></style>
