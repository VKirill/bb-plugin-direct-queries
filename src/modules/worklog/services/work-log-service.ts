import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { appendClientAudit } from "../../clients/index.ts";
import {
  workLogCreateInputSchema,
  workLogUpdateInputSchema,
  type WorkLogCreateInput,
  type WorkLogEntry,
  type WorkLogUpdateInput,
} from "../models/work-log.ts";
import {
  getWorkLog,
  insertWorkLog,
  softDeleteWorkLog,
  updateWorkLogRow,
} from "../repositories/work-log-repo.ts";

export type WorkLogServiceOptions = {
  now?: () => Date;
  actor?: string;
};

export function addWorkLog(
  db: Database.Database,
  input: WorkLogCreateInput,
  options?: WorkLogServiceOptions,
): WorkLogEntry {
  const parsed = workLogCreateInputSchema.parse(input);
  const clientExists = db
    .prepare("SELECT 1 FROM clients WHERE id = ?")
    .get(parsed.clientId);
  if (!clientExists) {
    throw new Error("clientMissing");
  }
  const nowIso = (options?.now?.() ?? new Date()).toISOString();
  const actor = options?.actor ?? parsed.author ?? "user";

  const entry: WorkLogEntry = {
    id: `wl_${randomUUID().slice(0, 12)}`,
    clientId: parsed.clientId,
    at: parsed.at ?? nowIso,
    author: parsed.author ?? actor,
    source: parsed.source ?? "manual",
    category: parsed.category ?? "other",
    summary: parsed.summary,
    ...(parsed.details !== undefined ? { details: parsed.details } : {}),
    ...(parsed.durationMin !== undefined ? { durationMin: parsed.durationMin } : {}),
    ...(parsed.campaignIds !== undefined ? { campaignIds: parsed.campaignIds } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  insertWorkLog(db, entry);

  appendClientAudit(db, {
    clientId: entry.clientId,
    at: nowIso,
    actor,
    action: "worklog.add",
    field: entry.category,
    after: entry.summary,
    ...(entry.durationMin !== undefined ? { note: `${entry.durationMin}m` } : {}),
  });

  return entry;
}

export function updateWorkLog(
  db: Database.Database,
  id: string,
  patch: WorkLogUpdateInput,
  options?: WorkLogServiceOptions,
): WorkLogEntry | null {
  const parsed = workLogUpdateInputSchema.parse(patch);
  const existing = getWorkLog(db, id);
  if (!existing) return null;

  const nowIso = (options?.now?.() ?? new Date()).toISOString();
  const actor = options?.actor ?? "user";

  const updated = updateWorkLogRow(db, id, {
    ...parsed,
    updatedAt: nowIso,
  });
  if (!updated) return null;

  appendClientAudit(db, {
    clientId: existing.clientId,
    at: nowIso,
    actor,
    action: "worklog.update",
    field: updated.category,
    before: existing.summary,
    after: updated.summary,
    ...(updated.durationMin !== undefined ? { note: `${updated.durationMin}m` } : {}),
  });

  return updated;
}

export function removeWorkLog(
  db: Database.Database,
  id: string,
  options?: WorkLogServiceOptions,
): boolean {
  const existing = getWorkLog(db, id);
  if (!existing) return false;

  const nowIso = (options?.now?.() ?? new Date()).toISOString();
  const actor = options?.actor ?? "user";

  const deleted = softDeleteWorkLog(db, id, nowIso);
  if (!deleted) return false;

  appendClientAudit(db, {
    clientId: existing.clientId,
    at: nowIso,
    actor,
    action: "worklog.remove",
    field: existing.category,
    before: existing.summary,
  });

  return true;
}
