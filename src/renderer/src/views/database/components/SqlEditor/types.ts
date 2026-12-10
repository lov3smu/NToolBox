export interface SqlEditorProps {
  modelValue?: string
  tables?: any[]
  databases?: any[]
  schema?: Record<string, any>
  snippets?: Array<{ name?: string; sql?: string }>
  placeholder?: string
  connectionName?: string
  database?: string
  settings?: Record<string, any>
}

export interface SqlEditorEmits {
  'update:modelValue': any[]
  execute: any[]
}
