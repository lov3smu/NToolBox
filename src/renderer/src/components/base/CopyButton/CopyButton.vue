<template>
  <button
    type="button"
    :class="[
      $style['copy-button'],
      $style[`is-${sizeClass}`],
      $style[`is-${variantClass}`],
      { [$style['is-copied']]: state === 'copied', [$style['is-failed']]: state === 'failed' }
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
import { computed, onBeforeUnmount, ref } from 'vue'
import { t } from '@/i18n'
import AppIcon from '@/components/base/AppIcon/AppIcon.vue'
import { useToast } from '@/composables'
import { copyToClipboard } from '@/utils/clipboard'

const SIZES = ['xl', 'lg', 'md', 'sm', 'xs']
const VARIANTS = ['icon', 'primary', 'secondary', 'ghost']
const ICON_SIZES = { xl: 20, lg: 20, md: 16, sm: 16, xs: 14 }

const props = defineProps({
  text: { type: String, default: '' },
  label: { type: String, default: '' },
  title: { type: String, default: '' },
  icon: { type: String, default: 'copy' },
  variant: { type: String, default: 'icon' },
  size: { type: String, default: 'md' },
  disabled: { type: Boolean, default: false },
  notify: { type: Boolean, default: true },
  successMessage: { type: String, default: '' },
  errorMessage: { type: String, default: '' }
})

const emit = defineEmits(['copied', 'failed'])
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
