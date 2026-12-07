export const CLIENT_MIGRATIONS: string[] = [
  `CREATE TABLE IF NOT EXISTS clients (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    monthly_budget REAL,
    target_cpa REAL,
    contacts TEXT,
    agreements TEXT,
    links_json TEXT NOT NULL DEFAULT '{}',
    notes TEXT,
    profile_json TEXT,
    direct_account_id TEXT,
    direct_client_login TEXT,
    campaign_ids_json TEXT,
    campaign_name_contains TEXT,
    metrika_account_id TEXT,
    metrika_counter_id INTEGER,
    metrika_goal_ids_json TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS client_projects (
    project_id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL,
    linked_at TEXT NOT NULL,
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_client_projects_client_id ON client_projects (client_id)`,
  `CREATE TABLE IF NOT EXISTS client_audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id TEXT NOT NULL,
    at TEXT NOT NULL,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    field TEXT,
    before TEXT,
    after TEXT,
    note TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_client_audit_log_client_at ON client_audit_log (client_id, at)`,
];
