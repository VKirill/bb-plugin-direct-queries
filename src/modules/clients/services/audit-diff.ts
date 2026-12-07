import type { Database } from "better-sqlite3";
import type { ClientAuditEntry } from "../models/audit.ts";
import type { ClientRecord } from "../models/client.ts";
import { appendClientAudit } from "../repositories/audit-repo.ts";

const TRACKED_FIELDS: ReadonlyArray<keyof ClientRecord> = [
  "name",
  "status",
  "monthlyBudget",
  "targetCpa",
  "contacts",
  "agreements",
  "links",
  "notes",
  "profile",
  "directAccountId",
  "directClientLogin",
  "campaignIds",
  "metrikaAccountId",
  "metrikaCounterId",
  "metrikaGoalIds",
];

function serializeValue(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

export function diffClientFields(
  before: ClientRecord | null,
  after: ClientRecord,
  opts: { actor: string; at: string; note?: string },
): Array<Omit<ClientAuditEntry, "id">> {
  if (!before) {
    return [
      {
        clientId: after.id,
        at: opts.at,
        actor: opts.actor,
        action: "client.created",
        after: after.name,
        note: opts.note,
      },
    ];
  }

  const entries: Array<Omit<ClientAuditEntry, "id">> = [];
  for (const field of TRACKED_FIELDS) {
    const prev = serializeValue(before[field]);
    const next = serializeValue(after[field]);
    if (prev !== next) {
      entries.push({
        clientId: after.id,
        at: opts.at,
        actor: opts.actor,
        action: "client.updated",
        field,
        before: prev,
        after: next,
        note: opts.note,
      });
    }
  }
  return entries;
}

export function recordClientDiff(
  db: Database,
  before: ClientRecord | null,
  after: ClientRecord,
  opts: { actor: string; at: string; note?: string },
): ClientAuditEntry[] {
  const entries = diffClientFields(before, after, opts);
  return entries.map((entry) => appendClientAudit(db, entry));
}
