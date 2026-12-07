import type { Database } from "better-sqlite3";
import { listAccounts } from "../../../../db.ts";
import type { Project } from "../../../../model.ts";
import { clientSchema } from "../models/client.ts";
import { appendClientAudit } from "../repositories/audit-repo.ts";
import {
  getClient,
  getProjectClientId,
  linkProject,
  upsertClient,
} from "../repositories/clients-repo.ts";

export interface MigrationResult {
  created: number;
  linked: number;
  skipped: number;
}

export function migrateProjectsToClients(
  db: Database,
  projects: readonly Project[],
  opts: { now?: () => string; actor?: string } = {},
): MigrationResult {
  const now = (opts.now ?? (() => new Date().toISOString()))();
  const actor = opts.actor ?? "migration";

  let created = 0;
  let linked = 0;
  let skipped = 0;
  const accounts = listAccounts(db);

  const isMarkedMigrated = (projectId: string): boolean => {
    const row = db
      .prepare("SELECT 1 FROM cache WHERE ns = 'migrated_project' AND key = ?")
      .get(projectId);
    return Boolean(row);
  };
  const markMigrated = (projectId: string) => {
    db.prepare(
      "INSERT OR REPLACE INTO cache (ns, key, value, expires_at) VALUES ('migrated_project', ?, '1', 0)",
    ).run(projectId);
  };

  for (const project of projects) {
    const alreadyLinkedClientId = getProjectClientId(db, project.id);
    if (alreadyLinkedClientId) {
      markMigrated(project.id);
      skipped += 1;
      continue;
    }

    if (isMarkedMigrated(project.id)) {
      skipped += 1;
      continue;
    }

    const existingClient = getClient(db, project.id);
    if (existingClient) {
      linkProject(db, project.id, existingClient.id, now);
      markMigrated(project.id);
      appendClientAudit(db, {
        clientId: existingClient.id,
        at: now,
        actor,
        action: "project.linked",
        after: project.id,
        note: `Linked existing client ${existingClient.id} to KV project ${project.id}`,
      });
      linked += 1;
      continue;
    }

    const siteUrl = project.pipeline?.profile?.site || project.site;
    const sheetId = project.pipeline?.sheetId || project.sheetId;
    const sheetUrl = sheetId
      ? sheetId.startsWith("http")
        ? sheetId
        : `https://docs.google.com/spreadsheets/d/${sheetId}`
      : undefined;
    const legacyAccountRef = project.direct?.account;
    const resolvedLegacyAccountId = legacyAccountRef
      ? accounts.find((a) => a.id === legacyAccountRef || a.login === legacyAccountRef)?.id
      : undefined;
    const client = clientSchema.parse({
      id: project.id,
      name: project.title || project.id,
      status: project.enabled === false ? "paused" : "active",
      profile: project.pipeline?.profile,
      directAccountId: project.pipeline?.accountId ?? resolvedLegacyAccountId,
      directClientLogin: project.pipeline?.clientLogin ?? project.direct?.clientLogin,
      campaignIds: project.pipeline?.campaignFilter?.ids,
      campaignNameContains: project.pipeline?.campaignFilter?.nameContains,
      notes: project.notes?.trim() || undefined,
      links: {
        ...(siteUrl ? { site: siteUrl } : {}),
        ...(sheetUrl ? { sheet: sheetUrl } : {}),
      },
      createdAt: now,
      updatedAt: now,
    });

    upsertClient(db, client);
    linkProject(db, project.id, client.id, now);
    markMigrated(project.id);
    appendClientAudit(db, {
      clientId: client.id,
      at: now,
      actor,
      action: "client.migrated",
      after: client.name,
      note: `Migrated from KV project ${project.id}`,
    });
    created += 1;
  }

  return { created, linked, skipped };
}
