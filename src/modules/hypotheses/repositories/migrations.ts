export const HYPOTHESES_MIGRATIONS: string[] = [
  `CREATE TABLE IF NOT EXISTS hypotheses (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL,
    status TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    closed_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS hypotheses_client_status ON hypotheses (client_id, status)`,
];
