export interface MarkdownEditorProps {
  modelValue?: string
}

export interface MarkdownEditorEmits {
  'update:modelValue': any[]
  scroll: any[]
  cursor: any[]
  image: any[]
}
