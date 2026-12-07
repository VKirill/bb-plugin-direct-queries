import type Database from "better-sqlite3";
import { listAccounts } from "../../../../db.ts";
import { listChanges } from "../../../../history.ts";
import type { Project } from "../../../../model.ts";
import { addDays, moscowParts } from "../../../../slots.ts";
import { moscowDay, moscowDayStartIso, moscowDayStartMs } from "../../../shared/moscow-range.ts";
import { getClient, listClientAudit, listClientProjects } from "../../clients/index.ts";
import type {
  ChangelogItem,
  ChangelogResult,
  ChangelogStream,
} from "../models/changelog.ts";
import { listWorkLogs } from "../repositories/work-log-repo.ts";

export type ChangelogDirectTarget = {
  accountId: string;
  clientLogin?: string | null;
  campaignIds?: number[];
};

export function resolveProjectDirectTargets(
  db: Database.Database,
  clientId: string,
  projects: readonly Project[],
): ChangelogDirectTarget[] | undefined {
  const linkedIds = new Set(listClientProjects(db, clientId).map((p) => p.projectId));
  if (linkedIds.size === 0) return undefined;
  const accounts = listAccounts(db);
  const targets: ChangelogDirectTarget[] = [];
  for (const p of projects) {
    if (!linkedIds.has(p.id)) continue;
    const rawAccount = p.pipeline?.accountId ?? p.direct?.account;
    if (!rawAccount) continue;
    const matchedAccount = accounts.find((a) => a.id === rawAccount || a.login === rawAccount);
    const accountId = matchedAccount?.id ?? rawAccount;
    const clientLogin = p.pipeline?.clientLogin ?? p.direct?.clientLogin ?? null;
    const ids = p.pipeline?.campaignFilter?.ids;
    const hasNameFilter = Boolean(p.pipeline?.campaignFilter?.nameContains?.trim());
    targets.push({
      accountId,
      clientLogin,
      campaignIds: hasNameFilter ? [] : ids?.length ? ids : undefined,
    });
  }
  return targets.length > 0 ? targets : undefined;
}

export type ChangelogQuery = {
  clientId: string;
  since?: string;
  until?: string;
  streams?: ChangelogStream[];
  limit?: number;
  directTargets?: ChangelogDirectTarget[];
  now?: () => number;
};

const ISO_DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function normalizeSince(since?: string): string | undefined {
  if (!since) return undefined;
  return ISO_DAY_RE.test(since) ? moscowDayStartIso(since) : since;
}

function normalizeUntil(until?: string): string | undefined {
  if (!until) return undefined;
  return ISO_DAY_RE.test(until)
    ? new Date(moscowDayStartMs(until) + 86_400_000 - 1).toISOString()
    : until;
}

export function getClientChangelog(
  db: Database.Database,
  query: ChangelogQuery,
): ChangelogResult {
  const activeStreams = new Set<ChangelogStream>(
    query.streams && query.streams.length > 0
      ? query.streams
      : ["direct", "panel", "work"],
  );
  const defaultSince =
    !query.since && !query.until
      ? moscowDayStartIso(addDays(moscowParts(query.now?.() ?? Date.now()).date, -29))
      : undefined;
  const since = normalizeSince(query.since) ?? defaultSince;
  const until = normalizeUntil(query.until);
  const items: ChangelogItem[] = [];

  if (activeStreams.has("direct")) {
    const client = getClient(db, query.clientId);
    const targets: ChangelogDirectTarget[] = [];
    if (client?.directAccountId) {
      const hasNameFilter = Boolean(client.campaignNameContains?.trim());
      targets.push({
        accountId: client.directAccountId,
        clientLogin: client.directClientLogin ?? null,
        campaignIds: hasNameFilter
          ? []
          : client.campaignIds?.length
            ? client.campaignIds
            : undefined,
      });
    }
    if (query.directTargets) {
      for (const t of query.directTargets) {
        if (!t.accountId) continue;
        targets.push({
          accountId: t.accountId,
          clientLogin: t.clientLogin ?? null,
          campaignIds: t.campaignIds,
        });
      }
    }
    const seenDirectIds = new Set<string>();
    for (const target of targets) {
      const directChanges = listChanges(db, {
        accountId: target.accountId,
        clientLogin: target.clientLogin ?? null,
        campaignIds: target.campaignIds,
        since,
        until,
        limit: -1,
      });
      for (const ch of directChanges) {
        const itemId = `direct:${ch.id ?? `${ch.at}:${ch.objectId}:${ch.field}`}`;
        if (seenDirectIds.has(itemId)) continue;
        seenDirectIds.add(itemId);
        items.push({
          id: itemId,
          stream: "direct",
          at: ch.at,
          actor: ch.actor,
          title: `${ch.objectType} ${ch.objectId}: ${ch.field}`,
          ...(ch.note ? { details: ch.note } : {}),
          source: ch.source,
          meta: {
            objectType: ch.objectType,
            objectId: ch.objectId,
            field: ch.field,
            before: ch.before,
            after: ch.after,
            ...(ch.campaignId !== undefined ? { campaignId: ch.campaignId } : {}),
            ...(ch.clientLogin ? { clientLogin: ch.clientLogin } : {}),
          },
        });
      }
    }
  }

  if (activeStreams.has("panel")) {
    const auditRows = listClientAudit(db, {
      clientId: query.clientId,
      since,
      until,
      limit: -1,
    });
    for (const row of auditRows) {
      const fieldPart = row.field ? ` (${row.field})` : "";
      items.push({
        id: `panel:${row.id ?? `${row.at}:${row.action}`}`,
        stream: "panel",
        at: row.at,
        actor: row.actor,
        title: `${row.action}${fieldPart}`,
        ...(row.note ? { details: row.note } : {}),
        meta: {
          action: row.action,
          ...(row.field !== undefined ? { field: row.field } : {}),
          ...(row.before !== undefined ? { before: row.before } : {}),
          ...(row.after !== undefined ? { after: row.after } : {}),
        },
      });
    }
  }

  if (activeStreams.has("work")) {
    const workRows = listWorkLogs(db, {
      clientId: query.clientId,
      since,
      until,
    });
    for (const w of workRows) {
      items.push({
        id: `work:${w.id}`,
        stream: "work",
        at: w.at,
        actor: w.author,
        title: w.summary,
        ...(w.details ? { details: w.details } : {}),
        category: w.category,
        ...(w.durationMin !== undefined ? { durationMin: w.durationMin } : {}),
        source: w.source,
        ...(w.campaignIds ? { meta: { campaignIds: w.campaignIds } } : {}),
      });
    }
  }

  items.sort((a, b) => {
    const cmp = b.at.localeCompare(a.at);
    return cmp !== 0 ? cmp : b.id.localeCompare(a.id);
  });

  const sliced = query.limit ? items.slice(0, query.limit) : items;

  let directCount = 0;
  let panelCount = 0;
  let workCount = 0;
  let totalDurationMin = 0;
  const workDaysSet = new Set<string>();
  const workByCategory: Record<string, number> = {};

  for (const item of items) {
    if (item.stream === "direct") directCount++;
    else if (item.stream === "panel") panelCount++;
    else if (item.stream === "work") {
      workCount++;
      if (item.durationMin !== undefined) {
        totalDurationMin += item.durationMin;
      }
      if (!Number.isNaN(Date.parse(item.at))) workDaysSet.add(moscowDay(item.at));
      const cat = item.category ?? "other";
      workByCategory[cat] = (workByCategory[cat] ?? 0) + 1;
    }
  }

  return {
    items: sliced,
    summary: {
      totalItems: items.length,
      directCount,
      panelCount,
      workCount,
      totalDurationMin,
      workDays: workDaysSet.size,
      workByCategory,
      truncated: query.limit !== undefined && items.length > query.limit,
    },
  };
}
