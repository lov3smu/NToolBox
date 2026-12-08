<template>
  <Teleport to="body" :disabled="inline">
    <div v-if="visible" ref="rootRef" class="modal-layer">
      <slot />
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import type { ModalLayerProps, ModalLayerEmits } from './types'
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { activateModal } from '@/utils/modalShell'

const props = withDefaults(defineProps<ModalLayerProps>(), {
  visible: false,
  closeOnEsc: true,
  closeOnOutside: true,
  dialogSelector: '[role="dialog"], .message-dialog, .dialog',
  inline: false
})

const emit = defineEmits<ModalLayerEmits>()

const rootRef = ref(null)
let cleanup = null

function deactivate() {
  cleanup?.()
  cleanup = null
}

watch(
  () => props.visible,
  async (visible) => {
    deactivate()
    if (!visible) return
    await nextTick()
    const overlay = rootRef.value
    if (!overlay) return
    cleanup = activateModal(overlay, {
      dialog: overlay.querySelector(props.dialogSelector),
      closeOnEsc: props.closeOnEsc,
      closeOnOutside: props.closeOnOutside,
      onClose: () => emit('close')
    })
  },
  { immediate: true }
)

onBeforeUnmount(deactivate)
</script>
