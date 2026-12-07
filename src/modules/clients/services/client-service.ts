import type { Database } from "better-sqlite3";
import {
  clientSchema,
  type ClientProjectLink,
  type ClientRecord,
  type ClientStatus,
} from "../models/client.ts";
import { appendClientAudit } from "../repositories/audit-repo.ts";
import {
  deleteClient,
  getClient,
  linkProject,
  listClientProjects,
  listClients,
  unlinkProject,
  upsertClient,
} from "../repositories/clients-repo.ts";
import { recordClientDiff } from "./audit-diff.ts";

export interface ServiceOptions {
  actor?: string;
  now?: () => string;
  note?: string;
}

export type CreateClientInput = Omit<ClientRecord, "id" | "createdAt" | "updatedAt" | "status" | "links"> & {
  id?: string;
  status?: ClientStatus;
  links?: ClientRecord["links"];
};

export type UpdateClientPatch = Partial<Omit<ClientRecord, "id" | "createdAt" | "updatedAt">>;

function defaultNow(): string {
  return new Date().toISOString();
}

function slugifyId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || `client-${crypto.randomUUID().slice(0, 8)}`;
}

export function createClient(
  db: Database,
  input: CreateClientInput,
  opts: ServiceOptions = {},
): ClientRecord {
  const now = (opts.now ?? defaultNow)();
  const actor = opts.actor ?? "system";
  const id = input.id?.trim() || slugifyId(input.name);
  if (getClient(db, id)) {
    throw new Error(`Client "${id}" already exists`);
  }

  const record = clientSchema.parse({
    ...input,
    id,
    status: input.status ?? "active",
    links: input.links ?? {},
    createdAt: now,
    updatedAt: now,
  });

  upsertClient(db, record);
  recordClientDiff(db, null, record, { actor, at: now, note: opts.note });
  return record;
}

export function updateClient(
  db: Database,
  id: string,
  patch: UpdateClientPatch,
  opts: ServiceOptions = {},
): ClientRecord {
  const existing = getClient(db, id);
  if (!existing) {
    throw new Error(`Client "${id}" not found`);
  }
  const now = (opts.now ?? defaultNow)();
  const actor = opts.actor ?? "system";

  const merged: Record<string, unknown> = { ...existing };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) {
      merged[key] = undefined;
    } else if (value !== undefined) {
      merged[key] = value;
    }
  }

  const next = clientSchema.parse({
    ...merged,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: now,
  });

  upsertClient(db, next);
  recordClientDiff(db, existing, next, { actor, at: now, note: opts.note });
  return next;
}

export function getClientDetail(
  db: Database,
  id: string,
): { client: ClientRecord; projectIds: string[] } | null {
  const client = getClient(db, id);
  if (!client) return null;
  const projectIds = listClientProjects(db, id).map((l) => l.projectId);
  return { client, projectIds };
}

export function listClientsWithProjects(
  db: Database,
  filter?: { status?: ClientStatus },
): Array<ClientRecord & { projectIds: string[] }> {
  return listClients(db, filter).map((client) => ({
    ...client,
    projectIds: listClientProjects(db, client.id).map((l) => l.projectId),
  }));
}

export function removeClient(db: Database, id: string): boolean {
  return deleteClient(db, id);
}

export function attachProject(
  db: Database,
  clientId: string,
  projectId: string,
  opts: ServiceOptions = {},
): ClientProjectLink {
  const client = getClient(db, clientId);
  if (!client) {
    throw new Error(`Client "${clientId}" not found`);
  }
  const now = (opts.now ?? defaultNow)();
  const actor = opts.actor ?? "system";
  linkProject(db, projectId, clientId, now);
  db.prepare(
    "INSERT OR REPLACE INTO cache (ns, key, value, expires_at) VALUES ('migrated_project', ?, '1', 0)",
  ).run(projectId);
  appendClientAudit(db, {
    clientId,
    at: now,
    actor,
    action: "project.linked",
    after: projectId,
    note: opts.note,
  });
  return { projectId, clientId, linkedAt: now };
}

export function detachProject(
  db: Database,
  clientId: string,
  projectId: string,
  opts: ServiceOptions = {},
): boolean {
  const now = (opts.now ?? defaultNow)();
  const actor = opts.actor ?? "system";
  const removed = unlinkProject(db, projectId);
  if (removed) {
    db.prepare(
      "INSERT OR REPLACE INTO cache (ns, key, value, expires_at) VALUES ('migrated_project', ?, '1', 0)",
    ).run(projectId);
    appendClientAudit(db, {
      clientId,
      at: now,
      actor,
      action: "project.unlinked",
      before: projectId,
      note: opts.note,
    });
  }
  return removed;
}
