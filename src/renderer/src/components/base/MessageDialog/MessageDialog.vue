<template>
  <ModalLayer :visible="visible" :close-on-outside="!prompt" @close="close">
    <div :class="$style['message-overlay']">
      <div role="dialog" :class="[$style['message-dialog'], $style[type], $style[`is-${sizeClass}`]]">
        <div :class="$style['message-icon']">
          <AppIcon v-if="type === 'success'" name="check-circle" />
          <AppIcon v-else-if="type === 'error'" name="x-circle" />
          <AppIcon v-else-if="type === 'warning'" name="alert-circle" />
          <AppIcon v-else-if="type === 'confirm'" name="alert-circle" />
          <AppIcon v-else name="info" />
        </div>
        <div :class="$style['message-content']">
          <div v-if="title" data-testid="message-title" :class="$style['message-title']">
            {{ title }}
          </div>
          <div v-if="message" data-testid="message-text" :class="$style['message-text']">
            {{ message }}
          </div>
          <AppInput
            v-if="prompt"
            ref="inputRef"
            data-testid="message-input"
            :class="$style['message-input']"
            type="text"
            :placeholder="placeholder"
            :value="inputValue"
            @input="emit('update:inputValue', $event.target.value)"
            @keydown.enter.prevent="confirm"
          />
        </div>
        <div data-testid="message-actions" :class="$style['message-actions']">
          <AppButton v-if="prompt || type === 'confirm'" @click="cancel">
            {{ t('取消') }}
          </AppButton>
          <AppButton variant="primary" @click="confirm">{{ t('确定') }}</AppButton>
        </div>
      </div>
    </div>
  </ModalLayer>
</template>

<script setup lang="ts">
import AppIcon from '@/components/base/AppIcon/AppIcon.vue'
import AppButton from '@/components/base/AppButton.vue'
import ModalLayer from '@/components/base/ModalLayer.vue'
import { computed, nextTick, ref, watch } from 'vue'
import { t } from '@/i18n'
import AppInput from '@/components/base/AppInput/AppInput.vue'

const SIZES = ['xl', 'lg', 'md', 'sm', 'xs']

const props = defineProps({
  visible: {
    type: Boolean,
    default: false
  },
  size: {
    type: String,
    default: 'md'
  },
  type: {
    type: String,
    default: 'info'
  },
  title: {
    type: String,
    default: ''
  },
  message: {
    type: String,
    default: ''
  },
  prompt: {
    type: Boolean,
    default: false
  },
  inputValue: {
    type: String,
    default: ''
  },
  placeholder: {
    type: String,
    default: ''
  }
})

const emit = defineEmits(['close', 'confirm', 'cancel', 'update:inputValue'])

const inputRef = ref(null)
const sizeClass = computed(() => (SIZES.includes(props.size) ? props.size : 'md'))

function close() {
  emit('close')
}

function confirm() {
  emit('confirm')
  close()
}

function cancel() {
  emit('cancel')
  close()
}

watch(
  () => props.visible,
  (visible) => {
    if (!visible || !props.prompt) return
    nextTick(() => {
      inputRef.value?.focus()
      inputRef.value?.select()
    })
  },
  { immediate: true }
)
</script>

<style module lang="scss" src="./style.module.scss"></style>
