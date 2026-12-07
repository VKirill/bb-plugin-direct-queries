import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { MIGRATIONS, applyMigrations } from "../db.ts";
import { recordChange } from "../history.ts";
import { createClient, linkProject, listClientAudit } from "../src/modules/clients/index.ts";
import {
  addWorkLog,
  createWorklogRpcHandlers,
  getWorkLog,
  listWorkLogs,
  removeWorkLog,
  updateWorkLog,
} from "../src/modules/worklog/index.ts";

function setupDb() {
  const db = new Database(":memory:");
  applyMigrations(db);
  return db;
}

describe("worklog service", () => {
  it("adds, updates, and soft-deletes work logs with audit rows", () => {
    const db = setupDb();
    const t0 = "2026-04-01T10:00:00.000Z";
    const client = createClient(db, { name: "Acme" }, { now: () => t0 });

    const created = addWorkLog(
      db,
      {
        clientId: client.id,
        category: "negatives",
        summary: "Added 25 negative keywords",
        details: "Cleaned informational queries",
        durationMin: 35,
      },
      { now: () => new Date("2026-04-01T11:00:00.000Z"), actor: "kirill" },
    );

    expect(created.id).toMatch(/^wl_/);
    expect(created.durationMin).toBe(35);
    expect(created.author).toBe("kirill");

    const updated = updateWorkLog(
      db,
      created.id,
      { summary: "Added 30 negative keywords", durationMin: 45 },
      { now: () => new Date("2026-04-01T11:30:00.000Z"), actor: "kirill" },
    );
    expect(updated?.summary).toBe("Added 30 negative keywords");
    expect(updated?.durationMin).toBe(45);

    const listed = listWorkLogs(db, { clientId: client.id });
    expect(listed).toHaveLength(1);

    const removed = removeWorkLog(db, created.id, {
      now: () => new Date("2026-04-01T12:00:00.000Z"),
      actor: "kirill",
    });
    expect(removed).toBe(true);
    expect(getWorkLog(db, created.id)).toBeNull();
    expect(listWorkLogs(db, { clientId: client.id })).toHaveLength(0);
    expect(getWorkLog(db, created.id, { includeDeleted: true })?.deletedAt).toBe(
      "2026-04-01T12:00:00.000Z",
    );

    const audit = listClientAudit(db, { clientId: client.id });
    const actions = audit.map((a) => a.action);
    expect(actions).toContain("worklog.add");
    expect(actions).toContain("worklog.update");
    expect(actions).toContain("worklog.remove");
  });

  it("validates durationMin bounds 0..1440 and optionality", () => {
    const db = setupDb();
    const client = createClient(db, { name: "Bounds" });

    const noDuration = addWorkLog(db, {
      clientId: client.id,
      summary: "Quick check",
    });
    expect(noDuration.durationMin).toBeUndefined();

    const zero = addWorkLog(db, {
      clientId: client.id,
      summary: "Zero min",
      durationMin: 0,
    });
    expect(zero.durationMin).toBe(0);

    const max = addWorkLog(db, {
      clientId: client.id,
      summary: "Full day",
      durationMin: 1440,
    });
    expect(max.durationMin).toBe(1440);

    expect(() =>
      addWorkLog(db, { clientId: client.id, summary: "Bad", durationMin: -1 }),
    ).toThrow();
    expect(() =>
      addWorkLog(db, { clientId: client.id, summary: "Bad", durationMin: 1441 }),
    ).toThrow();
  });

  it("changelog.list uses each linked project's own pipeline.campaignFilter.ids", async () => {
    const db = setupDb();
    const client = createClient(db, {
      name: "Multi Project",
    });
    linkProject(db, "proj-a", client.id, "2026-04-01T10:00:00.000Z");
    linkProject(db, "proj-b", client.id, "2026-04-01T10:00:00.000Z");

    recordChange(db, {
      accountId: "acc1",
      clientLogin: "login1",
      campaignId: 100,
      source: "job",
      objectType: "keyword",
      field: "negatives",
      before: null,
      after: "added",
      actor: "auto",
      objectId: "k1",
      at: "2026-04-02T10:00:00.000Z",
    });
    recordChange(db, {
      accountId: "acc1",
      clientLogin: "login1",
      campaignId: 200,
      source: "job",
      objectType: "keyword",
      field: "negatives",
      before: null,
      after: "added",
      actor: "auto",
      objectId: "k2",
      at: "2026-04-02T11:00:00.000Z",
    });
    recordChange(db, {
      accountId: "acc1",
      clientLogin: "login1",
      campaignId: 300,
      source: "job",
      objectType: "keyword",
      field: "negatives",
      before: null,
      after: "added",
      actor: "auto",
      objectId: "k3",
      at: "2026-04-02T12:00:00.000Z",
    });

    const handlers = createWorklogRpcHandlers(
      db,
      async (fn) => fn(),
      () => [
        {
          id: "proj-a",
          name: "Project A",
          pipeline: {
            accountId: "acc1",
            clientLogin: "login1",
            campaignFilter: { ids: [100] },
          },
        } as never,
        {
          id: "proj-b",
          name: "Project B",
          pipeline: {
            accountId: "acc1",
            clientLogin: "login1",
            campaignFilter: { ids: [200] },
          },
        } as never,
      ],
    );

    const res = (await handlers["changelog.list"]({
      clientId: client.id,
      since: "2026-04-01",
      until: "2026-04-03",
      streams: ["direct"],
    })) as { items: Array<{ id: string; title?: string; summary?: string }> };

    expect(res.items).toHaveLength(2);
  });
});
