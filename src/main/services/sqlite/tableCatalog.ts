// 软件自有表的声明式目录：列、主键、索引与表关系
// schema.js 的迁移仍是建表的唯一来源，这里描述迁移后的最终结构；tests/tableCatalog.test.js 校验两者一致
// 表关系只做逻辑声明：cascade 由 cascadeDeleteStatements / truncateTableStatements 生成删除语句，none 表示保留关联数据
export const TABLE_SPECS = [
  {
    name: 'chat_sessions',
    columns: [
      'id',
      'title',
      'workspace',
      'provider',
      'model',
      'pinned',
      'archived',
      'unread',
      'forked_from',
      'created_at',
      'updated_at',
      'meta_json'
    ],
    primaryKey: ['id'],
    indexes: [
      { name: 'idx_chat_sessions_updated', columns: ['updated_at'] },
      { name: 'idx_chat_sessions_workspace', columns: ['workspace'] }
    ],
    relations: [
      { table: 'chat_messages', column: 'session_id', references: 'id', onDelete: 'cascade' },
      { table: 'chat_messages_fts', column: 'session_id', references: 'id', onDelete: 'cascade' },
      { table: 'chat_sessions', column: 'forked_from', references: 'id', onDelete: 'none' },
      { table: 'run_traces', column: 'conversation_id', references: 'id', onDelete: 'none' },
      { table: 'tool_results', column: 'conversation_id', references: 'id', onDelete: 'none' },
      { table: 'tool_snapshots', column: 'conversation_id', references: 'id', onDelete: 'none' },
      { table: 'ai_usage_events', column: 'session_id', references: 'id', onDelete: 'none' }
    ]
  },
  {
    name: 'chat_messages',
    columns: ['id', 'session_id', 'seq', 'payload', 'created_at', 'updated_at'],
    primaryKey: ['id'],
    indexes: [{ name: 'idx_chat_messages_session', columns: ['session_id', 'seq'] }],
    relations: [{ table: 'chat_messages_fts', column: 'msg_id', references: 'id', onDelete: 'cascade' }]
  },
  {
    name: 'chat_messages_fts',
    kind: 'fts5',
    columns: ['content', 'session_id', 'msg_id'],
    primaryKey: [],
    indexes: [],
    relations: []
  },
  {
    name: 'image_uploads',
    columns: ['id', 'name', 'url', 'provider', 'provider_name', 'size', 'uploaded_at', 'created_at', 'updated_at'],
    primaryKey: ['id'],
    indexes: [{ name: 'idx_image_uploads_time', columns: ['uploaded_at'] }],
    relations: []
  },
  {
    name: 'run_traces',
    columns: [
      'id',
      'started_at',
      'ended_at',
      'duration_ms',
      'status',
      'termination',
      'goal',
      'workspace',
      'conversation_id',
      'provider',
      'model',
      'tool_calls',
      'error',
      'file_path',
      'created_at',
      'updated_at'
    ],
    primaryKey: ['id'],
    indexes: [
      { name: 'idx_run_traces_started', columns: ['started_at'] },
      { name: 'idx_run_traces_workspace', columns: ['workspace'] },
      { name: 'idx_run_traces_conversation', columns: ['conversation_id'] }
    ],
    relations: []
  },
  {
    name: 'tool_results',
    columns: [
      'id',
      'request_id',
      'conversation_id',
      'tool',
      'bytes',
      'truncated',
      'file_path',
      'created_at',
      'updated_at'
    ],
    primaryKey: ['id'],
    indexes: [{ name: 'idx_tool_results_created', columns: ['created_at'] }],
    relations: []
  },
  {
    name: 'tool_snapshots',
    columns: ['request_id', 'conversation_id', 'file_count', 'directory', 'created_at', 'id', 'updated_at'],
    primaryKey: ['request_id'],
    indexes: [
      { name: 'idx_tool_snapshots_created', columns: ['created_at'] },
      { name: 'idx_tool_snapshots_id', columns: ['id'], unique: true }
    ],
    relations: []
  },
  {
    name: 'db_query_history',
    columns: ['id', 'payload', 'created_at', 'updated_at'],
    primaryKey: ['id'],
    indexes: [{ name: 'idx_db_query_history_created', columns: ['created_at'] }],
    relations: []
  },
  {
    name: 'db_sql_snippets',
    columns: ['id', 'payload', 'created_at', 'updated_at'],
    primaryKey: ['id'],
    indexes: [{ name: 'idx_db_sql_snippets_updated', columns: ['updated_at'] }],
    relations: []
  },
  {
    name: 'db_sql_folders',
    columns: ['name', 'created_at', 'id', 'updated_at'],
    primaryKey: ['name'],
    indexes: [{ name: 'idx_db_sql_folders_id', columns: ['id'], unique: true }],
    relations: []
  },
  {
    name: 'memory_entries',
    columns: ['scope', 'workspace', 'id', 'title', 'category', 'content', 'created_at', 'updated_at'],
    primaryKey: ['scope', 'workspace', 'id'],
    indexes: [{ name: 'idx_memory_entries_scope', columns: ['scope', 'workspace', 'updated_at'] }],
    relations: []
  },
  {
    name: 'clipboard_history',
    columns: ['id', 'payload', 'preview', 'pinned', 'size', 'created_at', 'updated_at'],
    primaryKey: ['id'],
    indexes: [
      { name: 'idx_clipboard_history_created', columns: ['created_at'] },
      { name: 'idx_clipboard_history_updated', columns: ['updated_at'] }
    ],
    relations: []
  },
  {
    name: 'drafts',
    columns: ['kind', 'id', 'title', 'content', 'created_at', 'updated_at'],
    primaryKey: ['kind', 'id'],
    indexes: [{ name: 'idx_drafts_updated', columns: ['kind', 'updated_at'] }],
    relations: []
  },
  {
    name: 'app_state',
    columns: ['key', 'value', 'updated_at', 'id', 'created_at'],
    primaryKey: ['key'],
    indexes: [{ name: 'idx_app_state_id', columns: ['id'], unique: true }],
    relations: []
  },
  {
    name: 'notifications',
    columns: ['id', 'kind', 'level', 'title', 'body', 'read', 'created_at', 'updated_at', 'target'],
    primaryKey: ['id'],
    indexes: [
      { name: 'idx_notifications_created', columns: ['created_at'] },
      { name: 'idx_notifications_read', columns: ['read'] }
    ],
    relations: []
  },
  {
    name: 'db_audit_log',
    columns: [
      'id',
      'connection',
      'database_name',
      'table_name',
      'action',
      'sql',
      'success',
      'duration',
      'row_count',
      'source',
      'error',
      'readonly_blocked',
      'created_at',
      'updated_at'
    ],
    primaryKey: ['id'],
    indexes: [
      { name: 'idx_db_audit_log_created', columns: ['created_at'] },
      { name: 'idx_db_audit_log_connection', columns: ['connection', 'created_at'] }
    ],
    relations: []
  },
  {
    name: 'activity_events',
    columns: ['id', 'kind', 'title', 'body', 'route', 'ref_id', 'status', 'duration', 'created_at', 'updated_at'],
    primaryKey: ['id'],
    indexes: [
      { name: 'idx_activity_events_created', columns: ['created_at'] },
      { name: 'idx_activity_events_kind', columns: ['kind', 'created_at'] }
    ],
    relations: []
  },
  {
    name: 'sql_templates',
    columns: [
      'id',
      'name',
      'engine',
      'operate_type',
      'status',
      'version',
      'hash',
      'usage_count',
      'last_used_at',
      'created_at',
      'updated_at',
      'payload'
    ],
    primaryKey: ['id'],
    indexes: [
      { name: 'idx_sql_templates_updated', columns: ['updated_at'] },
      { name: 'idx_sql_templates_status', columns: ['status', 'updated_at'] },
      { name: 'idx_sql_templates_hash', columns: ['hash'] }
    ],
    relations: []
  },
  {
    name: 'email_templates',
    columns: ['id', 'name', 'subject', 'format', 'created_at', 'updated_at', 'payload'],
    primaryKey: ['id'],
    indexes: [{ name: 'idx_email_templates_updated', columns: ['updated_at'] }],
    relations: []
  },
  {
    name: 'automation_runs',
    columns: [
      'id',
      'rule_id',
      'rule_name',
      'event',
      'action',
      'status',
      'input',
      'payload',
      'rule_json',
      'result',
      'error',
      'duration_ms',
      'created_at',
      'updated_at',
      'started_at',
      'ended_at'
    ],
    primaryKey: ['id'],
    indexes: [
      { name: 'idx_automation_runs_created', columns: ['created_at'] },
      { name: 'idx_automation_runs_status', columns: ['status', 'created_at'] }
    ],
    relations: []
  },
  {
    name: 'ai_usage_events',
    columns: [
      'id',
      'source',
      'provider',
      'model',
      'session_id',
      'prompt_tokens',
      'completion_tokens',
      'total_tokens',
      'calls',
      'cost_usd',
      'created_at',
      'updated_at'
    ],
    primaryKey: ['id'],
    indexes: [
      { name: 'idx_ai_usage_events_created', columns: ['created_at'] },
      { name: 'idx_ai_usage_events_source', columns: ['source', 'created_at'] }
    ],
    relations: []
  },
  {
    name: 'user_snippets',
    columns: ['kind', 'id', 'title', 'text', 'pinned', 'created_at', 'updated_at'],
    primaryKey: ['kind', 'id'],
    indexes: [{ name: 'idx_user_snippets_kind', columns: ['kind', 'updated_at'] }],
    relations: []
  },
  {
    name: 'knowledge_files',
    columns: [
      'id',
      'path',
      'source_id',
      'source_label',
      'label',
      'content',
      'size',
      'modified_at',
      'created_at',
      'updated_at'
    ],
    primaryKey: ['id'],
    indexes: [{ name: 'idx_knowledge_files_source', columns: ['source_id'] }],
    relations: [{ table: 'knowledge_files_fts', column: 'file_id', references: 'id', onDelete: 'cascade' }]
  },
  {
    name: 'knowledge_files_fts',
    kind: 'fts5',
    columns: ['content', 'file_id'],
    primaryKey: [],
    indexes: [],
    relations: []
  },
  {
    name: 'http_collections',
    columns: ['id', 'name', 'created_at', 'updated_at'],
    primaryKey: ['id'],
    indexes: [],
    relations: [{ table: 'http_requests', column: 'collection_id', references: 'id', onDelete: 'cascade' }]
  },
  {
    name: 'http_requests',
    columns: [
      'id',
      'collection_id',
      'name',
      'method',
      'url',
      'headers',
      'body',
      'timeout_seconds',
      'created_at',
      'updated_at'
    ],
    primaryKey: ['id'],
    indexes: [{ name: 'idx_http_requests_collection', columns: ['collection_id', 'created_at'] }],
    relations: []
  },
  {
    name: 'http_environments',
    columns: ['id', 'name', 'variables', 'is_active', 'created_at', 'updated_at'],
    primaryKey: ['id'],
    indexes: [],
    relations: []
  },
  {
    name: 'http_history',
    columns: ['id', 'method', 'url', 'headers', 'body', 'timeout_seconds', 'created_at', 'updated_at'],
    primaryKey: ['id'],
    indexes: [{ name: 'idx_http_history_created', columns: ['created_at'] }],
    relations: []
  },
  {
    name: 'work_outputs',
    columns: [
      'id',
      'source',
      'source_id',
      'run_id',
      'kind',
      'title',
      'content',
      'excerpt',
      'status',
      'workspace',
      'files_json',
      'created_at',
      'updated_at'
    ],
    primaryKey: ['id'],
    indexes: [
      { name: 'idx_work_outputs_created', columns: ['created_at'] },
      { name: 'idx_work_outputs_source', columns: ['source', 'source_id', 'created_at'] },
      { name: 'idx_work_outputs_updated', columns: ['updated_at'] }
    ],
    relations: [{ table: 'work_outputs_fts', column: 'output_id', references: 'id', onDelete: 'cascade' }]
  },
  {
    name: 'work_outputs_fts',
    kind: 'fts5',
    columns: ['title', 'content', 'output_id'],
    primaryKey: [],
    indexes: [],
    relations: []
  },
  {
    name: 'workflows',
    columns: ['id', 'name', 'description', 'enabled', 'nodes_json', 'created_at', 'updated_at'],
    primaryKey: ['id'],
    indexes: [{ name: 'idx_workflows_updated', columns: ['updated_at'] }],
    relations: [{ table: 'workflow_runs', column: 'workflow_id', references: 'id', onDelete: 'none' }]
  },
  {
    name: 'workflow_runs',
    columns: [
      'id',
      'workflow_id',
      'workflow_name',
      'status',
      'input',
      'workflow_json',
      'results_json',
      'error',
      'duration_ms',
      'started_at',
      'ended_at',
      'created_at',
      'updated_at'
    ],
    primaryKey: ['id'],
    indexes: [
      { name: 'idx_workflow_runs_created', columns: ['created_at'] },
      { name: 'idx_workflow_runs_workflow', columns: ['workflow_id', 'created_at'] }
    ],
    relations: []
  }
]

const TABLE_BY_NAME = Object.fromEntries(TABLE_SPECS.map((spec) => [spec.name, spec]))

export const TABLE_COLUMNS = Object.fromEntries(TABLE_SPECS.map((spec) => [spec.name, spec.columns]))

export const SOFTWARE_TABLE_NAMES = TABLE_SPECS.map((spec) => spec.name)

function cascadeRelations(spec) {
  return spec.relations.filter((relation) => relation.onDelete === 'cascade')
}

export function cascadeDeleteStatements(tableName, id) {
  const spec = TABLE_BY_NAME[tableName]
  const value = String(id ?? '')
  if (!spec || !value || spec.primaryKey.length !== 1) return []
  return [
    ...cascadeRelations(spec).map((relation) => ({
      type: 'run',
      sql: `DELETE FROM ${relation.table} WHERE ${relation.column} = ?`,
      params: [value]
    })),
    { type: 'run', sql: `DELETE FROM ${tableName} WHERE ${spec.primaryKey[0]} = ?`, params: [value] }
  ]
}

export function truncateTableStatements(tableName) {
  const spec = TABLE_BY_NAME[tableName]
  if (!spec) return []
  return [
    ...cascadeRelations(spec).map((relation) => ({ type: 'run', sql: `DELETE FROM ${relation.table}`, params: [] })),
    { type: 'run', sql: `DELETE FROM ${tableName}`, params: [] }
  ]
}
