export const WORKLOG_MIGRATIONS: string[] = [
  `CREATE TABLE IF NOT EXISTS client_work_logs (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL,
    at TEXT NOT NULL,
    author TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'manual',
    category TEXT NOT NULL DEFAULT 'other',
    summary TEXT NOT NULL,
    details TEXT,
    duration_min INTEGER,
    campaign_ids_json TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_client_work_logs_client_at ON client_work_logs (client_id, at)`,
];
