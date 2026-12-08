<template>
  <div :class="$style['split-pane']">
    <component :is="viewComponent" v-if="viewComponent" />
    <div v-else :class="$style['split-pane-empty']">{{ t('该工具不支持分屏') }}</div>
  </div>
</template>

<script setup lang="ts">
import type { SplitPaneProps, SplitPaneEmits } from './types'
import { computed, defineAsyncComponent, provide, type AsyncComponentLoader } from 'vue'
import { useRouter } from 'vue-router'
import { SPLIT_SECONDARY_KEY } from '@/composables'
import { t } from '@/i18n'

const props = withDefaults(defineProps<SplitPaneProps>(), {
  path: ''
})

const emit = defineEmits<SplitPaneEmits>()

provide(SPLIT_SECONDARY_KEY, {
  swap: () => emit('swap'),
  close: () => emit('close')
})

const router = useRouter()

const viewCache = new Map<string, ReturnType<typeof defineAsyncComponent>>()

function resolveView(path: string) {
  const record = router.resolve(path).matched.at(-1)
  const component = record?.components?.default
  if (!component) return null
  if (typeof component !== 'function') return component
  if (!viewCache.has(path)) viewCache.set(path, defineAsyncComponent(component as AsyncComponentLoader))
  return viewCache.get(path)
}

const viewComponent = computed(() => resolveView(props.path))
</script>

<style module lang="scss" src="./style.module.scss"></style>
