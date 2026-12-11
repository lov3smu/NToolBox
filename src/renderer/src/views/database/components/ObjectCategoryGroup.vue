<template>
  <div class="object-category">
    <div
      class="category-header"
      :class="{ active: selected }"
      role="button"
      tabindex="0"
      :aria-expanded="expanded"
      @click.stop="$emit('selectCategory')"
      @keydown="onCategoryKey"
      @contextmenu.prevent.stop="$emit('categoryContextmenu', $event)"
    >
      <AppIcon name="chevron-right" class="category-icon" :class="{ expanded }" @click.stop="$emit('toggle')" />
      <AppIcon :name="icon" class="category-type-icon" :class="iconClass" />
      <span class="category-name">{{ label }}</span>
      <span class="category-count">{{ count }}</span>
    </div>
    <div v-show="expanded" class="category-items">
      <div v-if="loading" class="category-loading">{{ t('加载中…') }}</div>
      <div
        v-for="item in items"
        :key="item"
        :class="['object-item', { active: selectedType === type && selectedName === item }]"
        role="button"
        tabindex="0"
        @click="$emit('selectItem', item)"
        @dblclick.stop="onItemDblclick(item)"
        @keydown.enter.prevent="onItemEnter(item)"
        @keydown.space.prevent="$emit('selectItem', item)"
        @contextmenu="onItemContextmenu($event, item)"
      >
        <AppIcon :name="icon" class="object-icon" :class="iconClass" />
        <span class="object-name">{{ item }}</span>
      </div>
      <div
        v-if="remaining"
        class="object-more"
        role="button"
        tabindex="0"
        @click.stop="$emit('loadMore')"
        @keydown.enter.prevent="$emit('loadMore')"
        @keydown.space.prevent="$emit('loadMore')"
      >
        {{ t('还有') }} {{ remaining }} {{ t('项，点击加载') }}
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { AppIcon } from '@/components'

const props = defineProps({
  type: { type: String, required: true },
  label: { type: String, required: true },
  icon: { type: String, required: true },
  iconClass: { type: String, default: '' },
  items: { type: Array as any, default: () => [] },
  count: { type: [String, Number], default: '' },
  loading: { type: Boolean, default: false },
  expanded: { type: Boolean, default: false },
  remaining: { type: Number, default: 0 },
  selectedType: { type: String, default: '' },
  selectedName: { type: String, default: '' },
  selected: { type: Boolean, default: false },
  enterOpens: { type: Boolean, default: false },
  itemContextMenu: { type: Boolean, default: false }
})

const emit = defineEmits([
  'toggle',
  'selectCategory',
  'categoryContextmenu',
  'selectItem',
  'openItem',
  'itemContextmenu',
  'loadMore'
])

function onCategoryKey(event) {
  if (event.key === 'Enter') {
    event.preventDefault()
    emit('toggle')
  } else if (event.key === ' ') {
    event.preventDefault()
    emit('selectCategory')
  }
}

function onItemEnter(item) {
  if (props.enterOpens) emit('openItem', item)
  else emit('selectItem', item)
}

function onItemDblclick(item) {
  emit('openItem', item)
}

function onItemContextmenu(event, item) {
  if (!props.itemContextMenu) return
  event.preventDefault()
  event.stopPropagation()
  emit('itemContextmenu', event, item)
}
</script>
