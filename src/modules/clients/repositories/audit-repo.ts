import type Database from "better-sqlite3";
import type { ClientAuditEntry, ClientAuditFilter } from "../models/audit.ts";

type RawAuditRow = {
  id: number;
  client_id: string;
  at: string;
  actor: string;
  action: string;
  field: string | null;
  before: string | null;
  after: string | null;
  note: string | null;
};

function rowToAudit(row: RawAuditRow): ClientAuditEntry {
  return {
    id: row.id,
    clientId: row.client_id,
    at: row.at,
    actor: row.actor,
    action: row.action,
    field: row.field ?? undefined,
    before: row.before ?? undefined,
    after: row.after ?? undefined,
    note: row.note ?? undefined,
  };
}

export function appendClientAudit(
  db: Database.Database,
  entry: ClientAuditEntry,
): ClientAuditEntry {
  const res = db
    .prepare(
      `INSERT INTO client_audit_log (client_id, at, actor, action, field, before, after, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      entry.clientId,
      entry.at,
      entry.actor,
      entry.action,
      entry.field ?? null,
      entry.before ?? null,
      entry.after ?? null,
      entry.note ?? null,
    );
  return {
    ...entry,
    id: Number(res.lastInsertRowid),
  };
}

export function listClientAudit(
  db: Database.Database,
  filter: ClientAuditFilter,
): ClientAuditEntry[] {
  const clauses = ["client_id = ?"];
  const params: Array<string | number> = [filter.clientId];

  if (filter.since) {
    clauses.push("at >= ?");
    params.push(filter.since);
  }
  if (filter.until) {
    clauses.push("at <= ?");
    params.push(filter.until);
  }

  const limit = filter.limit ?? 200;
  params.push(limit);

  const rows = db
    .prepare(
      `SELECT id, client_id, at, actor, action, field, before, after, note
       FROM client_audit_log
       WHERE ${clauses.join(" AND ")}
       ORDER BY at DESC, id DESC
       LIMIT ?`,
    )
    .all(...params) as RawAuditRow[];

  return rows.map(rowToAudit);
}
