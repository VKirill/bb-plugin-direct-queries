import type Database from "better-sqlite3";
import type {
  ClientLinks,
  ClientProjectLink,
  ClientRecord,
  ClientStatus,
} from "../models/client.ts";
import type { SiteProfile } from "../../../../model.ts";

type RawClientRow = {
  id: string;
  name: string;
  status: string;
  monthly_budget: number | null;
  target_cpa: number | null;
  contacts: string | null;
  agreements: string | null;
  links_json: string;
  notes: string | null;
  profile_json: string | null;
  direct_account_id: string | null;
  direct_client_login: string | null;
  campaign_ids_json: string | null;
  campaign_name_contains: string | null;
  metrika_account_id: string | null;
  metrika_counter_id: number | null;
  metrika_goal_ids_json: string | null;
  created_at: string;
  updated_at: string;
};

function parseJson<T>(raw: string | null): T | undefined {
  if (!raw) return undefined;
  return JSON.parse(raw) as T;
}

function rowToClient(row: RawClientRow): ClientRecord {
  return {
    id: row.id,
    name: row.name,
    status: row.status as ClientStatus,
    monthlyBudget: row.monthly_budget ?? undefined,
    targetCpa: row.target_cpa ?? undefined,
    contacts: row.contacts ?? undefined,
    agreements: row.agreements ?? undefined,
    links: parseJson<ClientLinks>(row.links_json) ?? {},
    notes: row.notes ?? undefined,
    profile: parseJson<SiteProfile>(row.profile_json),
    directAccountId: row.direct_account_id ?? undefined,
    directClientLogin: row.direct_client_login ?? undefined,
    campaignIds: parseJson<number[]>(row.campaign_ids_json),
    campaignNameContains: row.campaign_name_contains ?? undefined,
    metrikaAccountId: row.metrika_account_id ?? undefined,
    metrikaCounterId: row.metrika_counter_id ?? undefined,
    metrikaGoalIds: row.metrika_goal_ids_json ? (JSON.parse(row.metrika_goal_ids_json) as number[]) : undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function upsertClient(db: Database.Database, client: ClientRecord): ClientRecord {
  db.prepare(
    `INSERT INTO clients (
      id, name, status, monthly_budget, target_cpa, contacts, agreements,
      links_json, notes, profile_json, direct_account_id, direct_client_login,
      campaign_ids_json, campaign_name_contains, metrika_account_id, metrika_counter_id, metrika_goal_ids_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      status = excluded.status,
      monthly_budget = excluded.monthly_budget,
      target_cpa = excluded.target_cpa,
      contacts = excluded.contacts,
      agreements = excluded.agreements,
      links_json = excluded.links_json,
      notes = excluded.notes,
      profile_json = excluded.profile_json,
      direct_account_id = excluded.direct_account_id,
      direct_client_login = excluded.direct_client_login,
      campaign_ids_json = excluded.campaign_ids_json,
      campaign_name_contains = excluded.campaign_name_contains,
      metrika_account_id = excluded.metrika_account_id,
      metrika_counter_id = excluded.metrika_counter_id,
      metrika_goal_ids_json = excluded.metrika_goal_ids_json,
      updated_at = excluded.updated_at`,
  ).run(
    client.id,
    client.name,
    client.status,
    client.monthlyBudget ?? null,
    client.targetCpa ?? null,
    client.contacts ?? null,
    client.agreements ?? null,
    JSON.stringify(client.links ?? {}),
    client.notes ?? null,
    client.profile ? JSON.stringify(client.profile) : null,
    client.directAccountId ?? null,
    client.directClientLogin ?? null,
    client.campaignIds ? JSON.stringify(client.campaignIds) : null,
    client.campaignNameContains ?? null,
    client.metrikaAccountId ?? null,
    client.metrikaCounterId ?? null,
    client.metrikaGoalIds?.length ? JSON.stringify(client.metrikaGoalIds) : null,
    client.createdAt,
    client.updatedAt,
  );
  return getClient(db, client.id)!;
}

export function getClient(db: Database.Database, id: string): ClientRecord | undefined {
  const row = db.prepare(`SELECT * FROM clients WHERE id = ?`).get(id) as RawClientRow | undefined;
  return row ? rowToClient(row) : undefined;
}

export function listClients(
  db: Database.Database,
  filter?: { status?: ClientStatus },
): ClientRecord[] {
  const rows = filter?.status
    ? (db
        .prepare(`SELECT * FROM clients WHERE status = ? ORDER BY name ASC, id ASC`)
        .all(filter.status) as RawClientRow[])
    : (db.prepare(`SELECT * FROM clients ORDER BY name ASC, id ASC`).all() as RawClientRow[]);
  return rows.map(rowToClient);
}

export function deleteClient(db: Database.Database, id: string): boolean {
  const tx = db.transaction(() => {
    const res = db.prepare(`DELETE FROM clients WHERE id = ?`).run(id);
    if (res.changes > 0) {
      const archiveId = `archived:${id}:${Date.now()}`;
      for (const table of ["client_audit_log", "client_work_logs", "hypotheses"]) {
        const exists = db
          .prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`)
          .get(table);
        if (exists) {
          db.prepare(`UPDATE ${table} SET client_id = ? WHERE client_id = ?`).run(archiveId, id);
        }
      }
    }
    return res.changes > 0;
  });
  return tx();
}

export function linkProject(
  db: Database.Database,
  projectId: string,
  clientId: string,
  linkedAt: string,
): void {
  db.prepare(
    `INSERT INTO client_projects (project_id, client_id, linked_at)
     VALUES (?, ?, ?)
     ON CONFLICT(project_id) DO UPDATE SET
       client_id = excluded.client_id,
       linked_at = excluded.linked_at`,
  ).run(projectId, clientId, linkedAt);
}

export function unlinkProject(db: Database.Database, projectId: string): boolean {
  const res = db.prepare(`DELETE FROM client_projects WHERE project_id = ?`).run(projectId);
  return res.changes > 0;
}

export function listClientProjects(
  db: Database.Database,
  clientId: string,
): ClientProjectLink[] {
  const rows = db
    .prepare(
      `SELECT project_id, client_id, linked_at
       FROM client_projects
       WHERE client_id = ?
       ORDER BY linked_at ASC, project_id ASC`,
    )
    .all(clientId) as Array<{ project_id: string; client_id: string; linked_at: string }>;
  return rows.map((r) => ({
    projectId: r.project_id,
    clientId: r.client_id,
    linkedAt: r.linked_at,
  }));
}

export function getProjectClientId(db: Database.Database, projectId: string): string | undefined {
  const row = db
    .prepare(`SELECT client_id FROM client_projects WHERE project_id = ?`)
    .get(projectId) as { client_id: string } | undefined;
  return row?.client_id;
}
