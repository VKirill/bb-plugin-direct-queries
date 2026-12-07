import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { applyMigrations } from "../db.ts";
import {
  appendClientAudit,
  deleteClient,
  getClient,
  getProjectClientId,
  linkProject,
  listClientAudit,
  listClientProjects,
  listClients,
  unlinkProject,
  upsertClient,
  type ClientRecord,
} from "../src/modules/clients/index.ts";

const openDb = () => {
  const db = new Database(":memory:");
  applyMigrations(db);
  return db;
};

const makeClient = (over: Partial<ClientRecord> = {}): ClientRecord => ({
  id: "client-1",
  name: "Acme Corp",
  status: "active",
  monthlyBudget: 150000,
  targetCpa: 1200,
  contacts: "Ivan Petrov, @ivan",
  agreements: "Weekly report on Fridays",
  links: {
    site: "https://acme.example",
    sheet: "https://docs.google.com/spreadsheets/d/123",
    crm: "https://crm.acme.example",
    chat: "https://t.me/acme_chat",
    folder: "/Users/vechkasov/clients/acme",
  },
  notes: "## Notes\n- Focus on search",
  profile: {
    site: "https://acme.example",
    company: "Acme Corp",
    buyer: "B2B procurement",
    offers: ["Industrial widgets"],
    advertising_goal: "Qualified leads",
    boundaries: ["No retail"],
    geo: ["Moscow"],
    target_segments: ["Factories"],
    non_target: ["DIY"],
    brand_policy: "allow",
    target_examples: ["buy industrial widgets"],
    non_target_examples: ["widgets free"],
    placement_rules: ["no mobile games"],
    evidence: [],
    updated_at: "2026-01-01T00:00:00Z",
  },
  directAccountId: "acc-direct",
  directClientLogin: "acme-direct",
  campaignIds: [101, 202],
  metrikaAccountId: "acc-metrika",
  metrikaCounterId: 998877,
  createdAt: "2026-01-01T10:00:00Z",
  updatedAt: "2026-01-02T12:00:00Z",
  ...over,
});

describe("clients-repo", () => {
  it("applies migrations idempotently", () => {
    const db = openDb();
    applyMigrations(db);
    const tables = db
      .prepare(`SELECT name FROM sqlite_master WHERE type='table' ORDER BY name`)
      .all() as Array<{ name: string }>;
    expect(tables.map((t) => t.name)).toEqual(
      expect.arrayContaining(["clients", "client_projects", "client_audit_log"]),
    );
  });

  it("round-trips a client with every dossier field", () => {
    const db = openDb();
    const input = makeClient();
    const saved = upsertClient(db, input);
    expect(saved).toEqual(input);

    const loaded = getClient(db, "client-1");
    expect(loaded).toEqual(input);

    const updated = upsertClient(db, {
      ...input,
      status: "paused",
      monthlyBudget: 200000,
      updatedAt: "2026-01-05T00:00:00Z",
    });
    expect(updated.status).toBe("paused");
    expect(updated.monthlyBudget).toBe(200000);
  });

  it("lists clients with optional status filter and deletes", () => {
    const db = openDb();
    upsertClient(db, makeClient({ id: "c1", name: "Beta", status: "active" }));
    upsertClient(db, makeClient({ id: "c2", name: "Alpha", status: "onboarding" }));

    expect(listClients(db).map((c) => c.id)).toEqual(["c2", "c1"]);
    expect(listClients(db, { status: "active" }).map((c) => c.id)).toEqual(["c1"]);

    expect(deleteClient(db, "c1")).toBe(true);
    expect(deleteClient(db, "c1")).toBe(false);
    expect(getClient(db, "c1")).toBeUndefined();
  });

  it("does not leak audit history when a deleted client id is re-created", () => {
    const db = openDb();
    upsertClient(db, makeClient({ id: "c1", name: "Old C1" }));
    appendClientAudit(db, {
      clientId: "c1",
      at: "2026-01-01T10:00:00Z",
      actor: "user",
      action: "old.secret.history",
    });

    expect(deleteClient(db, "c1")).toBe(true);
    upsertClient(db, makeClient({ id: "c1", name: "New C1" }));
    expect(listClientAudit(db, { clientId: "c1" })).toEqual([]);
  });

  it("links, moves, and unlinks projects", () => {
    const db = openDb();
    upsertClient(db, makeClient({ id: "c1", name: "C1" }));
    upsertClient(db, makeClient({ id: "c2", name: "C2" }));

    linkProject(db, "proj-1", "c1", "2026-01-01T00:00:00Z");
    expect(getProjectClientId(db, "proj-1")).toBe("c1");
    expect(listClientProjects(db, "c1")).toEqual([
      { projectId: "proj-1", clientId: "c1", linkedAt: "2026-01-01T00:00:00Z" },
    ]);

    linkProject(db, "proj-1", "c2", "2026-01-02T00:00:00Z");
    expect(getProjectClientId(db, "proj-1")).toBe("c2");
    expect(listClientProjects(db, "c1")).toEqual([]);
    expect(listClientProjects(db, "c2")).toEqual([
      { projectId: "proj-1", clientId: "c2", linkedAt: "2026-01-02T00:00:00Z" },
    ]);

    expect(unlinkProject(db, "proj-1")).toBe(true);
    expect(getProjectClientId(db, "proj-1")).toBeUndefined();
  });

  it("appends and lists audit entries with ordering and date range filter", () => {
    const db = openDb();
    upsertClient(db, makeClient({ id: "c1" }));

    appendClientAudit(db, {
      clientId: "c1",
      at: "2026-01-01T10:00:00Z",
      actor: "user",
      action: "client.created",
    });
    appendClientAudit(db, {
      clientId: "c1",
      at: "2026-01-02T10:00:00Z",
      actor: "user",
      action: "client.updated",
      field: "monthlyBudget",
      before: "100000",
      after: "150000",
    });
    appendClientAudit(db, {
      clientId: "c1",
      at: "2026-01-03T10:00:00Z",
      actor: "agent",
      action: "project.linked",
      note: "Linked proj-1",
    });

    const all = listClientAudit(db, { clientId: "c1" });
    expect(all.map((e) => e.action)).toEqual([
      "project.linked",
      "client.updated",
      "client.created",
    ]);

    const ranged = listClientAudit(db, {
      clientId: "c1",
      since: "2026-01-02T00:00:00Z",
      until: "2026-01-02T23:59:59Z",
    });
    expect(ranged).toHaveLength(1);
    expect(ranged[0].field).toBe("monthlyBudget");
  });
});
