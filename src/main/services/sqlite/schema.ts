// schema 版本记录在 PRAGMA user_version；新增迁移只能追加，不能改写既有条目
// 约定：所有表都必须包含 id / created_at / updated_at，仓储写入时同步维护
// 迁移后的列、主键、索引与表关系另见 tableCatalog.js，由 tests/tableCatalog.test.js 校验一致
export const MIGRATIONS = [
  `
  CREATE TABLE IF NOT EXISTS chat_sessions (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '',
    workspace TEXT NOT NULL DEFAULT '',
    provider TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL DEFAULT '',
    pinned INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0,
    unread INTEGER NOT NULL DEFAULT 0,
    forked_from TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0,
    meta_json TEXT NOT NULL DEFAULT '{}'
  );
  CREATE INDEX IF NOT EXISTS idx_chat_sessions_updated ON chat_sessions (updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_chat_sessions_workspace ON chat_sessions (workspace);

  CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    payload TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT 0,
    UNIQUE (session_id, seq)
  );
  CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages (session_id, seq);

  CREATE TABLE IF NOT EXISTS image_uploads (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL DEFAULT '',
    provider TEXT NOT NULL DEFAULT '',
    provider_name TEXT NOT NULL DEFAULT '',
    size INTEGER NOT NULL DEFAULT 0,
    uploaded_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_image_uploads_time ON image_uploads (uploaded_at DESC);

  CREATE TABLE IF NOT EXISTS run_traces (
    id TEXT PRIMARY KEY,
    started_at INTEGER NOT NULL DEFAULT 0,
    ended_at INTEGER,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT '',
    termination TEXT NOT NULL DEFAULT '',
    goal TEXT NOT NULL DEFAULT '',
    workspace TEXT NOT NULL DEFAULT '',
    conversation_id TEXT NOT NULL DEFAULT '',
    provider TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL DEFAULT '',
    tool_calls INTEGER NOT NULL DEFAULT 0,
    error TEXT NOT NULL DEFAULT '',
    file_path TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS idx_run_traces_started ON run_traces (started_at DESC);
  CREATE INDEX IF NOT EXISTS idx_run_traces_workspace ON run_traces (workspace);
  CREATE INDEX IF NOT EXISTS idx_run_traces_conversation ON run_traces (conversation_id);

  CREATE TABLE IF NOT EXISTS tool_results (
    id TEXT PRIMARY KEY,
    request_id TEXT NOT NULL DEFAULT '',
    conversation_id TEXT NOT NULL DEFAULT '',
    tool TEXT NOT NULL DEFAULT '',
    bytes INTEGER NOT NULL DEFAULT 0,
    truncated INTEGER NOT NULL DEFAULT 0,
    file_path TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_tool_results_created ON tool_results (created_at DESC);

  CREATE TABLE IF NOT EXISTS tool_snapshots (
    request_id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL DEFAULT '',
    file_count INTEGER NOT NULL DEFAULT 0,
    directory TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_tool_snapshots_created ON tool_snapshots (created_at DESC);

  CREATE TABLE IF NOT EXISTS db_query_history (
    id TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_db_query_history_created ON db_query_history (created_at DESC);

  CREATE TABLE IF NOT EXISTS db_sql_snippets (
    id TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_db_sql_snippets_updated ON db_sql_snippets (updated_at DESC);

  CREATE TABLE IF NOT EXISTS db_sql_folders (
    name TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS memory_entries (
    scope TEXT NOT NULL,
    workspace TEXT NOT NULL DEFAULT '',
    id TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (scope, workspace, id)
  );
  CREATE INDEX IF NOT EXISTS idx_memory_entries_scope ON memory_entries (scope, workspace, updated_at DESC);

  CREATE TABLE IF NOT EXISTS clipboard_history (
    id TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    preview TEXT NOT NULL DEFAULT '',
    pinned INTEGER NOT NULL DEFAULT 0,
    size INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_clipboard_history_created ON clipboard_history (created_at DESC);

  CREATE TABLE IF NOT EXISTS drafts (
    kind TEXT NOT NULL,
    id TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (kind, id)
  );
  CREATE INDEX IF NOT EXISTS idx_drafts_updated ON drafts (kind, updated_at DESC);
  `,
  `
  CREATE TABLE IF NOT EXISTS app_state (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL DEFAULT 0
  );
  `,
  `
  ALTER TABLE chat_messages ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;
  UPDATE chat_messages SET updated_at = created_at WHERE updated_at = 0;

  ALTER TABLE image_uploads ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE image_uploads ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;
  UPDATE image_uploads SET created_at = uploaded_at, updated_at = uploaded_at;

  ALTER TABLE run_traces ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE run_traces ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;
  UPDATE run_traces SET created_at = started_at, updated_at = COALESCE(ended_at, started_at);

  ALTER TABLE tool_results ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;
  UPDATE tool_results SET updated_at = created_at;

  ALTER TABLE tool_snapshots ADD COLUMN id TEXT NOT NULL DEFAULT '';
  UPDATE tool_snapshots SET id = request_id WHERE id = '';
  CREATE UNIQUE INDEX IF NOT EXISTS idx_tool_snapshots_id ON tool_snapshots (id);
  ALTER TABLE tool_snapshots ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;
  UPDATE tool_snapshots SET updated_at = created_at;

  ALTER TABLE db_query_history ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;
  UPDATE db_query_history SET updated_at = created_at;

  ALTER TABLE db_sql_folders ADD COLUMN id TEXT NOT NULL DEFAULT '';
  UPDATE db_sql_folders SET id = name WHERE id = '';
  CREATE UNIQUE INDEX IF NOT EXISTS idx_db_sql_folders_id ON db_sql_folders (id);
  ALTER TABLE db_sql_folders ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;
  UPDATE db_sql_folders SET updated_at = created_at;

  ALTER TABLE clipboard_history ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;
  UPDATE clipboard_history SET updated_at = created_at;
  CREATE INDEX IF NOT EXISTS idx_clipboard_history_updated ON clipboard_history (updated_at DESC);

  ALTER TABLE app_state ADD COLUMN id TEXT NOT NULL DEFAULT '';
  UPDATE app_state SET id = key WHERE id = '';
  CREATE UNIQUE INDEX IF NOT EXISTS idx_app_state_id ON app_state (id);
  ALTER TABLE app_state ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0;
  UPDATE app_state SET created_at = updated_at;
  `,
  `
  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL DEFAULT '',
    level TEXT NOT NULL DEFAULT 'info',
    title TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    read INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications (created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_notifications_read ON notifications (read);
  `,
  `
  CREATE TABLE IF NOT EXISTS db_audit_log (
    id TEXT PRIMARY KEY,
    connection TEXT NOT NULL DEFAULT '',
    database_name TEXT NOT NULL DEFAULT '',
    table_name TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL DEFAULT '',
    sql TEXT NOT NULL DEFAULT '',
    success INTEGER NOT NULL DEFAULT 1,
    duration INTEGER NOT NULL DEFAULT 0,
    row_count INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT '',
    error TEXT NOT NULL DEFAULT '',
    readonly_blocked INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_db_audit_log_created ON db_audit_log (created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_db_audit_log_connection ON db_audit_log (connection, created_at DESC);
  `,
  `
  CREATE TABLE IF NOT EXISTS activity_events (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    route TEXT NOT NULL DEFAULT '',
    ref_id TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '',
    duration INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_activity_events_created ON activity_events (created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_activity_events_kind ON activity_events (kind, created_at DESC);
  `,
  `
  CREATE TABLE IF NOT EXISTS sql_templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    engine TEXT NOT NULL DEFAULT 'any',
    operate_type TEXT NOT NULL DEFAULT 'PUBLISH',
    status TEXT NOT NULL DEFAULT 'draft',
    version INTEGER NOT NULL DEFAULT 1,
    hash TEXT NOT NULL DEFAULT '',
    usage_count INTEGER NOT NULL DEFAULT 0,
    last_used_at INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0,
    payload TEXT NOT NULL DEFAULT '{}'
  );
  CREATE INDEX IF NOT EXISTS idx_sql_templates_updated ON sql_templates (updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_sql_templates_status ON sql_templates (status, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_sql_templates_hash ON sql_templates (hash);
  `,
  `
  CREATE TABLE IF NOT EXISTS email_templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL DEFAULT '',
    format TEXT NOT NULL DEFAULT 'text',
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0,
    payload TEXT NOT NULL DEFAULT '{}'
  );
  CREATE INDEX IF NOT EXISTS idx_email_templates_updated ON email_templates (updated_at DESC);
  `,
  `
  ALTER TABLE notifications ADD COLUMN target TEXT NOT NULL DEFAULT '';
  `,
  `
  CREATE VIRTUAL TABLE IF NOT EXISTS chat_messages_fts USING fts5(
    content,
    session_id UNINDEXED,
    msg_id UNINDEXED,
    tokenize = 'trigram'
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS automation_runs (
    id TEXT PRIMARY KEY,
    rule_id TEXT NOT NULL DEFAULT '',
    rule_name TEXT NOT NULL DEFAULT '',
    event TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    input TEXT NOT NULL DEFAULT '',
    payload TEXT NOT NULL DEFAULT '{}',
    rule_json TEXT NOT NULL DEFAULT '{}',
    result TEXT NOT NULL DEFAULT '',
    error TEXT NOT NULL DEFAULT '',
    duration_ms INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0,
    started_at INTEGER NOT NULL DEFAULT 0,
    ended_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_automation_runs_created ON automation_runs (created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_automation_runs_status ON automation_runs (status, created_at);
  `,
  `
  CREATE TABLE IF NOT EXISTS ai_usage_events (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL DEFAULT 'inline',
    provider TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL DEFAULT '',
    session_id TEXT NOT NULL DEFAULT '',
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    total_tokens INTEGER NOT NULL DEFAULT 0,
    calls INTEGER NOT NULL DEFAULT 1,
    cost_usd REAL NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_ai_usage_events_created ON ai_usage_events (created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_ai_usage_events_source ON ai_usage_events (source, created_at DESC);
  `,
  `
  CREATE TABLE IF NOT EXISTS user_snippets (
    kind TEXT NOT NULL,
    id TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    text TEXT NOT NULL DEFAULT '',
    pinned INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (kind, id)
  );
  CREATE INDEX IF NOT EXISTS idx_user_snippets_kind ON user_snippets (kind, updated_at DESC);
  `,
  `
  CREATE TABLE IF NOT EXISTS knowledge_files (
    id TEXT PRIMARY KEY,
    path TEXT NOT NULL DEFAULT '',
    source_id TEXT NOT NULL DEFAULT '',
    source_label TEXT NOT NULL DEFAULT '',
    label TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    size INTEGER NOT NULL DEFAULT 0,
    modified_at INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_knowledge_files_source ON knowledge_files (source_id);

  CREATE VIRTUAL TABLE IF NOT EXISTS knowledge_files_fts USING fts5(
    content,
    file_id UNINDEXED,
    tokenize = 'trigram'
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS http_collections (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS http_requests (
    id TEXT PRIMARY KEY,
    collection_id TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL DEFAULT '',
    method TEXT NOT NULL DEFAULT 'GET',
    url TEXT NOT NULL DEFAULT '',
    headers TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    timeout_seconds INTEGER NOT NULL DEFAULT 30,
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_http_requests_collection ON http_requests (collection_id, created_at);

  CREATE TABLE IF NOT EXISTS http_environments (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    variables TEXT NOT NULL DEFAULT '{}',
    is_active INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS http_history (
    id TEXT PRIMARY KEY,
    method TEXT NOT NULL DEFAULT 'GET',
    url TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_http_history_created ON http_history (created_at DESC);
  `,
  `
  CREATE TABLE IF NOT EXISTS work_outputs (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL DEFAULT '',
    source_id TEXT NOT NULL DEFAULT '',
    run_id TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'text',
    title TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    excerpt TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '',
    workspace TEXT NOT NULL DEFAULT '',
    files_json TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_work_outputs_created ON work_outputs (created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_work_outputs_source ON work_outputs (source, source_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_work_outputs_updated ON work_outputs (updated_at DESC);
  CREATE VIRTUAL TABLE IF NOT EXISTS work_outputs_fts USING fts5(
    title,
    content,
    output_id UNINDEXED,
    tokenize = 'trigram'
  );
  `,
  `
  ALTER TABLE http_history ADD COLUMN headers TEXT NOT NULL DEFAULT '';
  ALTER TABLE http_history ADD COLUMN body TEXT NOT NULL DEFAULT '';
  ALTER TABLE http_history ADD COLUMN timeout_seconds INTEGER NOT NULL DEFAULT 30;
  `,
  `
  CREATE TABLE IF NOT EXISTS workflows (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 1,
    nodes_json TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_workflows_updated ON workflows (updated_at DESC);
  CREATE TABLE IF NOT EXISTS workflow_runs (
    id TEXT PRIMARY KEY,
    workflow_id TEXT NOT NULL DEFAULT '',
    workflow_name TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'running',
    input TEXT NOT NULL DEFAULT '',
    workflow_json TEXT NOT NULL DEFAULT '{}',
    results_json TEXT NOT NULL DEFAULT '{}',
    error TEXT NOT NULL DEFAULT '',
    duration_ms INTEGER NOT NULL DEFAULT 0,
    started_at INTEGER NOT NULL DEFAULT 0,
    ended_at INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_workflow_runs_created ON workflow_runs (created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_workflow_runs_workflow ON workflow_runs (workflow_id, created_at DESC);
  `
]
