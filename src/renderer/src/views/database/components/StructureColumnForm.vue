<template>
  <div class="structure-form">
    <div class="structure-form-title">
      <template v-if="mode === 'edit'">{{ t('修改字段') }} {{ name }}</template>
      <template v-else>{{ t('新增字段') }}</template>
    </div>
    <div class="structure-form-grid">
      <label v-if="mode === 'add'" class="structure-field">
        <span>{{ t('字段名') }}</span>
        <AppInput v-model="name" :placeholder="t('字段名')" />
      </label>
      <label class="structure-field">
        <span>{{ t('类型') }}</span>
        <AppInput v-model="type" :placeholder="mode === 'edit' ? t('如 VARCHAR(255)') : t('如 INT / VARCHAR(255)')" />
      </label>
      <label class="structure-field">
        <span>{{ t('默认值') }}</span>
        <AppInput v-model="defaultValue" :placeholder="t('留空表示不设置')" />
      </label>
      <label class="structure-field">
        <span>{{ t('注释') }}</span>
        <AppInput v-model="comment" />
      </label>
      <label v-if="mode === 'add'" class="structure-field">
        <span>{{ t('位于字段之后') }}</span>
        <AppSelect v-model="after" block size="sm" :options="afterOptions" />
      </label>
      <div class="structure-checkboxes">
        <label class="checkbox-label-inline">
          <AppCheckbox v-model="nullable" />
          <span>{{ t('允许空') }}</span>
        </label>
        <label class="checkbox-label-inline">
          <AppCheckbox v-model="autoIncrement" />
          <span>{{ t('自增') }}</span>
        </label>
      </div>
    </div>
    <div class="structure-form-actions">
      <template v-if="mode === 'edit'">
        <AppButton size="sm" @click="$emit('cancel')">{{ t('取消') }}</AppButton>
        <AppButton variant="primary" size="sm" @click="$emit('submit')">{{ t('保存修改') }}</AppButton>
      </template>
      <AppButton v-else variant="primary" size="sm" @click="$emit('submit')">{{ t('添加字段') }}</AppButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { AppButton, AppInput, AppSelect, AppCheckbox } from '@/components'

defineProps({
  mode: { type: String, default: 'add' },
  afterOptions: { type: Array as any, default: () => [] }
})

const name = defineModel('name', { type: String, default: '' })
const type = defineModel('type', { type: String, default: '' })
const defaultValue = defineModel('defaultValue', { type: String, default: '' })
const comment = defineModel('comment', { type: String, default: '' })
const nullable = defineModel('nullable', { type: Boolean, default: true })
const autoIncrement = defineModel('autoIncrement', { type: Boolean, default: false })
const after = defineModel('after', { type: String, default: '' })

defineEmits(['cancel', 'submit'])
</script>
