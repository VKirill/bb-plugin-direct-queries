import type Database from "better-sqlite3";
import type { WorkLogCategory, WorkLogEntry, WorkLogSource } from "../models/work-log.ts";

interface WorkLogRow {
  id: string;
  client_id: string;
  at: string;
  author: string;
  source: string;
  category: string;
  summary: string;
  details: string | null;
  duration_min: number | null;
  campaign_ids_json: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export type WorkLogFilter = {
  clientId: string;
  since?: string;
  until?: string;
  category?: WorkLogCategory;
  limit?: number;
  includeDeleted?: boolean;
};

function rowToEntry(row: WorkLogRow): WorkLogEntry {
  return {
    id: row.id,
    clientId: row.client_id,
    at: row.at,
    author: row.author,
    source: row.source as WorkLogSource,
    category: row.category as WorkLogCategory,
    summary: row.summary,
    ...(row.details !== null ? { details: row.details } : {}),
    ...(row.duration_min !== null ? { durationMin: row.duration_min } : {}),
    ...(row.campaign_ids_json !== null
      ? { campaignIds: JSON.parse(row.campaign_ids_json) as number[] }
      : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(row.deleted_at !== null ? { deletedAt: row.deleted_at } : {}),
  };
}

export function insertWorkLog(db: Database.Database, entry: WorkLogEntry): WorkLogEntry {
  db.prepare(
    `INSERT INTO client_work_logs
      (id, client_id, at, author, source, category, summary, details, duration_min, campaign_ids_json, created_at, updated_at, deleted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    entry.id,
    entry.clientId,
    entry.at,
    entry.author,
    entry.source,
    entry.category,
    entry.summary,
    entry.details ?? null,
    entry.durationMin ?? null,
    entry.campaignIds ? JSON.stringify(entry.campaignIds) : null,
    entry.createdAt,
    entry.updatedAt,
    entry.deletedAt ?? null,
  );
  return entry;
}

export function getWorkLog(
  db: Database.Database,
  id: string,
  options?: { includeDeleted?: boolean },
): WorkLogEntry | null {
  const sql = options?.includeDeleted
    ? `SELECT * FROM client_work_logs WHERE id = ?`
    : `SELECT * FROM client_work_logs WHERE id = ? AND deleted_at IS NULL`;
  const row = db.prepare(sql).get(id) as WorkLogRow | undefined;
  return row ? rowToEntry(row) : null;
}

export function updateWorkLogRow(
  db: Database.Database,
  id: string,
  fields: {
    at?: string;
    category?: WorkLogCategory;
    summary?: string;
    details?: string | null;
    durationMin?: number | null;
    campaignIds?: number[] | null;
    updatedAt: string;
  },
): WorkLogEntry | null {
  const existing = getWorkLog(db, id);
  if (!existing) return null;

  const nextAt = fields.at ?? existing.at;
  const nextCategory = fields.category ?? existing.category;
  const nextSummary = fields.summary ?? existing.summary;
  const nextDetails =
    fields.details === undefined ? (existing.details ?? null) : fields.details;
  const nextDurationMin =
    fields.durationMin === undefined ? (existing.durationMin ?? null) : fields.durationMin;
  const nextCampaignIds =
    fields.campaignIds === undefined
      ? existing.campaignIds
        ? JSON.stringify(existing.campaignIds)
        : null
      : fields.campaignIds === null
        ? null
        : JSON.stringify(fields.campaignIds);

  db.prepare(
    `UPDATE client_work_logs
     SET at = ?, category = ?, summary = ?, details = ?, duration_min = ?, campaign_ids_json = ?, updated_at = ?
     WHERE id = ? AND deleted_at IS NULL`,
  ).run(
    nextAt,
    nextCategory,
    nextSummary,
    nextDetails,
    nextDurationMin,
    nextCampaignIds,
    fields.updatedAt,
    id,
  );

  return getWorkLog(db, id);
}

export function softDeleteWorkLog(
  db: Database.Database,
  id: string,
  deletedAt: string,
): boolean {
  const result = db
    .prepare(
      `UPDATE client_work_logs
       SET deleted_at = ?, updated_at = ?
       WHERE id = ? AND deleted_at IS NULL`,
    )
    .run(deletedAt, deletedAt, id);
  return result.changes > 0;
}

export function listWorkLogs(
  db: Database.Database,
  filter: WorkLogFilter,
): WorkLogEntry[] {
  const where: string[] = ["client_id = ?"];
  const params: unknown[] = [filter.clientId];

  if (!filter.includeDeleted) {
    where.push("deleted_at IS NULL");
  }
  if (filter.since) {
    where.push("at >= ?");
    params.push(filter.since);
  }
  if (filter.until) {
    where.push("at <= ?");
    params.push(filter.until);
  }
  if (filter.category) {
    where.push("category = ?");
    params.push(filter.category);
  }

  const limitClause = filter.limit ? " LIMIT ?" : "";
  if (filter.limit) {
    params.push(filter.limit);
  }

  const rows = db
    .prepare(
      `SELECT * FROM client_work_logs
       WHERE ${where.join(" AND ")}
       ORDER BY at DESC, created_at DESC${limitClause}`,
    )
    .all(...params) as WorkLogRow[];

  return rows.map(rowToEntry);
}
