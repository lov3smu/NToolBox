<template>
  <div
    :class="[$style.pageLayout, 'page-layout', pageClass]"
    :style="resolvedMaxWidth ? { maxWidth: resolvedMaxWidth } : undefined"
  >
    <header :class="$style.pageHeader">
      <div :class="$style.pageHeading">
        <h1 :class="$style.pageTitle">
          <span v-if="tool" :class="$style.headerIcon" v-html="tool.icon" />
          <span :class="$style.titleText">{{ resolvedTitle }}</span>
        </h1>
        <div v-if="resolvedSubtitle" :class="$style.pageSubtitle">{{ resolvedSubtitle }}</div>
      </div>

      <div v-if="canSplit || secondaryPane || $slots['header-extra']" :class="$style.pageExtra">
        <SplitPicker
          v-if="canSplit"
          :current-path="props.toolPath"
          :secondary-path="secondaryPath"
          @open-split="openSplit"
          @close-split="closeSplit"
        />
        <slot name="header-extra" />
        <div v-if="secondaryPane" :class="$style.paneActions">
          <button
            type="button"
            :class="$style.paneAction"
            :title="t('左右交换')"
            :aria-label="t('左右交换')"
            @click="secondaryPane.swap()"
          >
            <AppIcon name="swap-horizontal" />
          </button>
          <button
            type="button"
            :class="$style.paneAction"
            :title="t('关闭分屏')"
            :aria-label="t('关闭分屏')"
            @click="secondaryPane.close()"
          >
            <AppIcon name="close" />
          </button>
        </div>
      </div>
    </header>

    <div v-if="$slots.actions && showToolbar" :class="$style.pageToolbar">
      <slot name="actions" />
    </div>

    <div :class="$style.pageContent">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { PageLayoutProps } from './types'
import AppIcon from '@/components/base/AppIcon/AppIcon.vue'
import { computed, inject } from 'vue'
import { getToolByPath, isSplitTool } from '@shared/navTools'
import { SPLIT_SECONDARY_KEY, useSplitView } from '@/composables'
import { t } from '@/i18n'
import SplitPicker from '@/components/layout/SplitPicker/SplitPicker.vue'

const props = withDefaults(defineProps<PageLayoutProps>(), {
  toolPath: '',
  title: '',
  subtitle: '',
  maxWidth: 'none',
  pageClass: '',
  showToolbar: true
})

const secondaryPane = inject(SPLIT_SECONDARY_KEY, null)
const { secondaryPath, openSplit, closeSplit } = useSplitView()
const tool = computed(() => (props.toolPath ? getToolByPath(props.toolPath) : null))
const canSplit = computed(() => !secondaryPane && isSplitTool(props.toolPath))
const resolvedTitle = computed(() => props.title || (tool.value ? t(tool.value.name) : ''))
const resolvedSubtitle = computed(() => props.subtitle || (tool.value ? t(tool.value.description) : ''))
const resolvedMaxWidth = computed(() => {
  if (props.maxWidth === 'none' || props.maxWidth === '') return null
  return typeof props.maxWidth === 'number' ? `${props.maxWidth}px` : props.maxWidth
})
</script>

<style module lang="scss" src="./style.module.scss"></style>
