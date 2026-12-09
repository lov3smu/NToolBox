// 模板中心的模式、筛选和学习来源等纯数据定义（不含 Vue 状态）
export const MODE_NAMES = {
  builtin: '内置模板',
  sql: '团队 SQL 模板',
  email: '邮件模板'
}

export const templateModes = [
  { id: 'builtin', name: '内置模板' },
  { id: 'sql', name: '团队 SQL 模板' },
  { id: 'email', name: '邮件模板' }
]

export const sqlStatusFilters = [
  { id: 'all', name: '全部' },
  { id: 'active', name: '已启用' },
  { id: 'draft', name: '草稿' }
]

export const learnSources = [
  { id: 'text', name: '粘贴内容' },
  { id: 'script', name: '脚本文件' },
  { id: 'history', name: '查询历史' }
]

export const operateOptions = [
  { value: 'FIX', label: 'FIX' },
  { value: 'PUBLISH', label: 'PUBLISH' },
  { value: 'QUERY', label: 'QUERY' }
]
