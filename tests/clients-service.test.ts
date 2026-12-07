import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { applyMigrations } from "../db.ts";
import {
  attachProject,
  createClient,
  detachProject,
  getClientDetail,
  listClientAudit,
  listClientsWithProjects,
  removeClient,
  updateClient,
} from "../src/modules/clients/index.ts";

function openTestDb() {
  const db = new Database(":memory:");
  applyMigrations(db);
  return db;
}

describe("clients-service", () => {
  it("creates a client with audit entry and retrieves detail", () => {
    const db = openTestDb();
    const client = createClient(
      db,
      {
        name: "Acme Clinic",
        monthlyBudget: 150000,
        targetCpa: 1200,
      },
      { actor: "owner", now: () => "2026-12-07T00:00:00.000Z" },
    );

    expect(client.id).toBe("acme-clinic");
    expect(client.status).toBe("active");

    const detail = getClientDetail(db, client.id);
    expect(detail?.client.monthlyBudget).toBe(150000);
    expect(detail?.projectIds).toEqual([]);

    const audit = listClientAudit(db, { clientId: client.id });
    expect(audit).toHaveLength(1);
    expect(audit[0]?.action).toBe("client.created");
    expect(audit[0]?.actor).toBe("owner");
  });

  it("updates a client and records field-level audit diffs", () => {
    const db = openTestDb();
    const client = createClient(
      db,
      { id: "c1", name: "Alpha", status: "onboarding", monthlyBudget: 50000 },
      { actor: "owner", now: () => "2026-12-07T00:00:00.000Z" },
    );

    const updated = updateClient(
      db,
      client.id,
      { status: "active", monthlyBudget: 75000, notes: "Ready to scale" },
      { actor: "agent", now: () => "2026-12-07T01:00:00.000Z" },
    );

    expect(updated.status).toBe("active");
    expect(updated.monthlyBudget).toBe(75000);
    expect(updated.updatedAt).toBe("2026-12-07T01:00:00.000Z");

    const audit = listClientAudit(db, { clientId: client.id });
    const fields = audit.filter((a) => a.action === "client.updated").map((a) => a.field);
    expect(fields).toEqual(expect.arrayContaining(["status", "monthlyBudget", "notes"]));
  });

  it("attaches and detaches projects and lists clients with projects", () => {
    const db = openTestDb();
    createClient(db, { id: "c1", name: "Alpha" }, { now: () => "2026-12-07T00:00:00.000Z" });
    attachProject(db, "c1", "proj-1", { actor: "owner", now: () => "2026-12-07T00:01:00.000Z" });
    attachProject(db, "c1", "proj-2", { actor: "owner", now: () => "2026-12-07T00:02:00.000Z" });

    const list = listClientsWithProjects(db);
    expect(list).toHaveLength(1);
    expect(list[0]?.projectIds).toEqual(["proj-1", "proj-2"]);

    expect(detachProject(db, "c1", "proj-1", { actor: "owner" })).toBe(true);
    expect(getClientDetail(db, "c1")?.projectIds).toEqual(["proj-2"]);

    expect(removeClient(db, "c1")).toBe(true);
    expect(getClientDetail(db, "c1")).toBeNull();
  });
});
