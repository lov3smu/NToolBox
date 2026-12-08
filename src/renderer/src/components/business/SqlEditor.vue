<template>
  <div ref="editorContainer" class="sql-editor-container" />
</template>

<script setup>
import { useSqlEditor } from './sql-editor/useSqlEditor'

const props = defineProps({
  modelValue: {
    type: String,
    default: ''
  },
  tables: {
    type: Array,
    default: () => []
  },
  databases: {
    type: Array,
    default: () => []
  },
  schema: {
    type: Object,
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
    type: Object,
    default: null
  }
})

const emit = defineEmits(['update:modelValue', 'execute'])

const { editorContainer, editorApi } = useSqlEditor(props, emit)

defineExpose(editorApi)
</script>

<style scoped lang="scss" src="./sql-editor/styles/sql-editor.scss"></style>
