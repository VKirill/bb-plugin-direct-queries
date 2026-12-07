import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { applyMigrations, getAccount, upsertAccount, type AccountRow } from "../db.ts";
import { recordChange } from "../history.ts";
import {
  appendClientAudit,
  attachProject,
  buildPortfolio,
  createClient,
  getClientSummary,
} from "../src/modules/clients/index.ts";
import { createHypothesis } from "../src/modules/hypotheses/index.ts";
import { addWorkLog } from "../src/modules/worklog/index.ts";

function setupDb() {
  const db = new Database(":memory:");
  applyMigrations(db);
  return db;
}

describe("clients portfolio & summary", () => {
  it("maps automation health, activeHypotheses, and lastWorkAt ignoring system audit", async () => {
    const db = setupDb();
    const acc: AccountRow = {
      id: "acc-1",
      source: "yandex",
      login: "user1",
      isAgency: false,
      accessToken: "tok",
      refreshToken: "ref",
      expiresAt: Date.now() + 3600_000,
      createdAt: Date.now(),
    };
    upsertAccount(db, acc);

    const c1 = createClient(db, {
      id: "c1",
      name: "Red Client",
      directAccountId: "acc-1",
    });
    const c2 = createClient(db, { id: "c2", name: "Amber Client" });
    const c3 = createClient(db, { id: "c3", name: "Green Client" });
    const c4 = createClient(db, { id: "c4", name: "Archived Client", status: "archived" });

    attachProject(db, c1.id, "p1");
    attachProject(db, c2.id, "p2");
    attachProject(db, c3.id, "p3");

    createHypothesis(db, { clientId: c1.id, title: "H1" });
    createHypothesis(db, { clientId: c1.id, title: "H2" });

    // System audit newer than work log should be ignored
    appendClientAudit(db, {
      clientId: c1.id,
      actor: "system",
      action: "migrate",
      at: "2026-12-09T00:00:00.000Z",
    });
    addWorkLog(db, {
      clientId: c1.id,
      summary: "Manual check",
      category: "other",
      at: "2026-12-05T12:00:00.000Z",
    });
    recordChange(db, {
      accountId: "acc-1",
      source: "cli",
      actor: "user1",
      objectType: "campaign",
      objectId: "1",
      field: "NegativeKeywords",
      before: "a",
      after: "b",
      at: "2026-12-08T08:00:00.000Z",
    });

    const rows = await buildPortfolio({
      db,
      getAccount: (id) => getAccount(db, id),
      overview: async () => ({
        days: ["2026-12-06"],
        projects: [
          {
            projectId: "p1",
            title: "P1",
            site: "https://p1.ru",
            enabled: true,
            jobs: [
              {
                jobId: "j1",
                title: "J1",
                enabled: true,
                cells: [
                  { day: "2026-12-05", status: "green" },
                  { day: "2026-12-06", status: "red" },
                ],
              },
            ],
          },
          {
            projectId: "p2",
            title: "P2",
            site: "https://p2.ru",
            enabled: true,
            jobs: [
              {
                jobId: "j2",
                title: "J2",
                enabled: true,
                cells: [{ day: "2026-12-06", status: "amber" }],
              },
            ],
          },
          {
            projectId: "p3",
            title: "P3",
            site: "https://p3.ru",
            enabled: false,
            jobs: [
              {
                jobId: "j3",
                title: "J3",
                enabled: false,
                cells: [{ day: "2026-12-06", status: "green" }],
              },
            ],
          },
        ],
      }),
    });

    expect(rows.map((r) => r.clientId).sort()).toEqual(["c1", "c2", "c3"]);
    const r1 = rows.find((r) => r.clientId === "c1")!;
    const r2 = rows.find((r) => r.clientId === "c2")!;
    const r3 = rows.find((r) => r.clientId === "c3")!;

    expect(r1.automation.health).toBe("fail");
    expect(r2.automation.health).toBe("warn");
    expect(r3.automation.health).toBe("ok");
    expect(r1.activeHypotheses).toBe(2);
    expect(r1.lastWorkAt).toBe("2026-12-08T08:00:00.000Z");

    const allRows = await buildPortfolio(
      {
        db,
        getAccount: (id) => getAccount(db, id),
        overview: async () => ({ days: [], projects: [] }),
      },
      { includeArchived: true },
    );
    expect(allRows.some((r) => r.clientId === c4.id)).toBe(true);
  });

  it("returns directBindingMissing when client has no Direct binding", async () => {
    const db = setupDb();
    const c = createClient(db, { id: "c-no-direct", name: "No Direct" });
    const res = await getClientSummary(
      {
        db,
        analyticsFor: async () => ({
          summary: { cost: 100, clicks: 10, conversions: 2, cpa: 50 },
        }),
      },
      { clientId: c.id, days: 7 },
    );
    expect(res).toEqual({ error: "directBindingMissing" });
  });
});
