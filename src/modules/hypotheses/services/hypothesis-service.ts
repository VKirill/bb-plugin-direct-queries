import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { appendClientAudit } from "../../clients/index.ts";
import {
  hypothesisCloseStatusSchema,
  hypothesisCreateInputSchema,
  hypothesisUpdateInputSchema,
  type Hypothesis,
  type HypothesisCloseStatus,
  type HypothesisCreateInput,
  type HypothesisStatus,
  type HypothesisUpdateInput,
} from "../models/hypothesis.ts";
import {
  getHypothesis as getHypothesisRow,
  insertHypothesis,
  listHypotheses as listHypothesisRows,
  updateHypothesisRow,
} from "../repositories/hypotheses-repo.ts";

export type HypothesisServiceOptions = {
  now?: () => Date;
  actor?: string;
};

function nowIso(opts?: HypothesisServiceOptions): string {
  return (opts?.now ? opts.now() : new Date()).toISOString();
}

export function createHypothesis(
  db: Database.Database,
  input: HypothesisCreateInput,
  opts?: HypothesisServiceOptions,
): Hypothesis {
  const parsed = hypothesisCreateInputSchema.parse(input);
  const clientExists = db
    .prepare("SELECT 1 FROM clients WHERE id = ?")
    .get(parsed.clientId);
  if (!clientExists) {
    throw new Error("clientMissing");
  }
  const ts = nowIso(opts);
  const hypothesis: Hypothesis = {
    id: parsed.id ?? `hyp_${randomUUID().slice(0, 8)}`,
    clientId: parsed.clientId,
    title: parsed.title,
    idea: parsed.idea,
    changeSummary: parsed.changeSummary,
    campaignIds: parsed.campaignIds,
    workLogIds: parsed.workLogIds,
    changeIds: parsed.changeIds,
    before: parsed.before,
    after: parsed.after,
    status: "testing",
    conclusion: parsed.conclusion,
    createdAt: ts,
    updatedAt: ts,
  };
  const saved = insertHypothesis(db, hypothesis);
  appendClientAudit(db, {
    clientId: saved.clientId,
    at: ts,
    actor: opts?.actor ?? "panel",
    action: "hypothesis.create",
    field: "hypothesis",
    after: saved.title,
    note: saved.id,
  });
  return saved;
}

function sameCampaignSet(a: number[] | undefined, b: number[] | undefined): boolean {
  const norm = (xs: number[] | undefined) => Array.from(new Set(xs ?? [])).sort((x, y) => x - y);
  const na = norm(a);
  const nb = norm(b);
  if (na.length !== nb.length) return false;
  return na.every((v, i) => v === nb[i]);
}

export function updateHypothesis(
  db: Database.Database,
  id: string,
  patch: HypothesisUpdateInput,
  opts?: HypothesisServiceOptions,
): Hypothesis {
  const existing = getHypothesisRow(db, id);
  if (!existing) throw new Error(`Hypothesis not found: ${id}`);
  const parsed = hypothesisUpdateInputSchema.parse(patch);
  const ts = nowIso(opts);
  const nextCampaignIds = parsed.campaignIds ?? existing.campaignIds;
  const nextBefore = parsed.before === null ? undefined : (parsed.before ?? existing.before);
  const nextAfter = parsed.after === null ? undefined : (parsed.after ?? existing.after);
  const campaignsChanged =
    parsed.campaignIds !== undefined &&
    !sameCampaignSet(nextCampaignIds, existing.campaignIds);
  const beforeChanged =
    parsed.before !== undefined &&
    JSON.stringify(nextBefore ?? null) !== JSON.stringify(existing.before ?? null);
  const afterChanged =
    parsed.after !== undefined &&
    JSON.stringify(nextAfter ?? null) !== JSON.stringify(existing.after ?? null);
  const updated: Hypothesis = {
    ...existing,
    title: parsed.title ?? existing.title,
    idea: parsed.idea ?? existing.idea,
    changeSummary: parsed.changeSummary ?? existing.changeSummary,
    campaignIds: nextCampaignIds,
    workLogIds: parsed.workLogIds ?? existing.workLogIds,
    changeIds: parsed.changeIds ?? existing.changeIds,
    before: nextBefore,
    after: nextAfter,
    metricsBefore: beforeChanged || campaignsChanged ? undefined : existing.metricsBefore,
    metricsAfter: afterChanged || campaignsChanged ? undefined : existing.metricsAfter,
    conclusion: parsed.conclusion ?? existing.conclusion,
    updatedAt: ts,
  };
  const saved = updateHypothesisRow(db, updated);
  appendClientAudit(db, {
    clientId: saved.clientId,
    at: ts,
    actor: opts?.actor ?? "panel",
    action: "hypothesis.update",
    field: "hypothesis",
    after: saved.title,
    note: saved.id,
  });
  return saved;
}

export function closeHypothesis(
  db: Database.Database,
  input: { id: string; status: HypothesisCloseStatus; conclusion?: string },
  opts?: HypothesisServiceOptions,
): Hypothesis {
  const existing = getHypothesisRow(db, input.id);
  if (!existing) throw new Error(`Hypothesis not found: ${input.id}`);
  const status = hypothesisCloseStatusSchema.parse(input.status);
  const ts = nowIso(opts);
  const updated: Hypothesis = {
    ...existing,
    status,
    conclusion: input.conclusion ?? existing.conclusion,
    updatedAt: ts,
    closedAt: ts,
  };
  const saved = updateHypothesisRow(db, updated);
  appendClientAudit(db, {
    clientId: saved.clientId,
    at: ts,
    actor: opts?.actor ?? "panel",
    action: "hypothesis.close",
    field: "status",
    before: existing.status,
    after: saved.status,
    note: saved.id,
  });
  return saved;
}

export function reopenHypothesis(
  db: Database.Database,
  id: string,
  opts?: HypothesisServiceOptions,
): Hypothesis {
  const existing = getHypothesisRow(db, id);
  if (!existing) throw new Error(`Hypothesis not found: ${id}`);
  const ts = nowIso(opts);
  const updated: Hypothesis = {
    ...existing,
    status: "testing",
    updatedAt: ts,
    closedAt: undefined,
  };
  const saved = updateHypothesisRow(db, updated);
  appendClientAudit(db, {
    clientId: saved.clientId,
    at: ts,
    actor: opts?.actor ?? "panel",
    action: "hypothesis.reopen",
    field: "status",
    before: existing.status,
    after: "testing",
    note: saved.id,
  });
  return saved;
}

export function getHypothesis(
  db: Database.Database,
  id: string,
): Hypothesis | null {
  return getHypothesisRow(db, id);
}

export function listHypotheses(
  db: Database.Database,
  filter: { clientId: string; status?: HypothesisStatus },
): Hypothesis[] {
  return listHypothesisRows(db, filter);
}
