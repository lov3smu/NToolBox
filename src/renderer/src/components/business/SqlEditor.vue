<template>
  <div ref="editorContainer" class="sql-editor-container" />
</template>

<script setup lang="ts">
import { useSqlEditor } from './sql-editor/useSqlEditor'

const props = defineProps({
  modelValue: {
    type: String,
    default: ''
  },
  tables: {
    type: Array as any,
    default: () => []
  },
  databases: {
    type: Array as any,
    default: () => []
  },
  schema: {
    type: Object as any,
    default: null
  },
  placeholder: {
    type: String,
    default: ''
  },
  connectionName: {
    type: String,
    default: ''
  },
  database: {
    type: String,
    default: ''
  },
  settings: {
    type: Object as any,
    default: null
  }
})

const emit = defineEmits(['update:modelValue', 'execute'])

const { editorContainer, editorApi } = useSqlEditor(props, emit)

defineExpose(editorApi)
</script>

<style scoped lang="scss" src="./sql-editor/styles/sql-editor.scss"></style>
