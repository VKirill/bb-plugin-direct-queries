import type Database from "better-sqlite3";
import {
  hypothesisSchema,
  type Hypothesis,
  type HypothesisStatus,
} from "../models/hypothesis.ts";

type RawHypothesisRow = {
  id: string;
  client_id: string;
  status: string;
  data: string;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
};

function rowToHypothesis(row: RawHypothesisRow): Hypothesis {
  const parsed = JSON.parse(row.data) as Record<string, unknown>;
  return hypothesisSchema.parse({
    ...parsed,
    id: row.id,
    clientId: row.client_id,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    closedAt: row.closed_at ?? undefined,
  });
}

function serializeData(h: Hypothesis): string {
  return JSON.stringify({
    title: h.title,
    idea: h.idea,
    changeSummary: h.changeSummary,
    campaignIds: h.campaignIds,
    workLogIds: h.workLogIds,
    changeIds: h.changeIds,
    before: h.before,
    after: h.after,
    conclusion: h.conclusion,
    metricsBefore: h.metricsBefore,
    metricsAfter: h.metricsAfter,
  });
}

export function insertHypothesis(
  db: Database.Database,
  hypothesis: Hypothesis,
): Hypothesis {
  const valid = hypothesisSchema.parse(hypothesis);
  db.prepare(
    `INSERT INTO hypotheses (id, client_id, status, data, created_at, updated_at, closed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    valid.id,
    valid.clientId,
    valid.status,
    serializeData(valid),
    valid.createdAt,
    valid.updatedAt,
    valid.closedAt ?? null,
  );
  return valid;
}

export function getHypothesis(
  db: Database.Database,
  id: string,
): Hypothesis | null {
  const row = db
    .prepare(
      `SELECT id, client_id, status, data, created_at, updated_at, closed_at
       FROM hypotheses WHERE id = ?`,
    )
    .get(id) as RawHypothesisRow | undefined;
  return row ? rowToHypothesis(row) : null;
}

export function updateHypothesisRow(
  db: Database.Database,
  hypothesis: Hypothesis,
): Hypothesis {
  const valid = hypothesisSchema.parse(hypothesis);
  db.prepare(
    `UPDATE hypotheses
     SET status = ?, data = ?, updated_at = ?, closed_at = ?
     WHERE id = ?`,
  ).run(
    valid.status,
    serializeData(valid),
    valid.updatedAt,
    valid.closedAt ?? null,
    valid.id,
  );
  return valid;
}

export function listHypotheses(
  db: Database.Database,
  filter: { clientId: string; status?: HypothesisStatus },
): Hypothesis[] {
  const clauses = ["client_id = ?"];
  const params: unknown[] = [filter.clientId];
  if (filter.status) {
    clauses.push("status = ?");
    params.push(filter.status);
  }
  const rows = db
    .prepare(
      `SELECT id, client_id, status, data, created_at, updated_at, closed_at
       FROM hypotheses
       WHERE ${clauses.join(" AND ")}
       ORDER BY created_at DESC`,
    )
    .all(...params) as RawHypothesisRow[];
  return rows.map(rowToHypothesis);
}
