import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { MIGRATIONS, applyMigrations } from "../db.ts";
import { recordChange } from "../history.ts";
import { attachProject, createClient } from "../src/modules/clients/index.ts";
import {
  addWorkLog,
  getClientChangelog,
  removeWorkLog,
  resolveProjectDirectTargets,
} from "../src/modules/worklog/index.ts";

function setupDb() {
  const db = new Database(":memory:");
  applyMigrations(db);
  return db;
}

describe("changelog service", () => {
  it("merges direct, panel, and work streams with period filter and duration summary", () => {
    const db = setupDb();
    const client = createClient(
      db,
      {
        name: "Client A",
        directAccountId: "acc_1",
        directClientLogin: "client-a-login",
        campaignIds: [101],
      },
      { now: () => "2026-04-01T08:00:00.000Z", actor: "kirill" },
    );

    // Matching Direct change
    recordChange(db, {
      at: "2026-04-02T10:00:00.000Z",
      accountId: "acc_1",
      clientLogin: "client-a-login",
      source: "agent",
      actor: "direct-panel",
      objectType: "campaign",
      objectId: "101",
      campaignId: 101,
      field: "negativeKeywords",
      before: [],
      after: ["free"],
    });

    // Different clientLogin -> should be excluded
    recordChange(db, {
      at: "2026-04-02T10:05:00.000Z",
      accountId: "acc_1",
      clientLogin: "other-login",
      source: "agent",
      actor: "direct-panel",
      objectType: "campaign",
      objectId: "202",
      campaignId: 202,
      field: "negativeKeywords",
      before: [],
      after: ["other"],
    });

    const w1 = addWorkLog(
      db,
      {
        clientId: client.id,
        at: "2026-04-03T12:00:00.000Z",
        category: "bids",
        summary: "Adjusted search bids",
        durationMin: 40,
      },
      { now: () => new Date("2026-04-03T12:00:00.000Z") },
    );

    const w2 = addWorkLog(
      db,
      {
        clientId: client.id,
        at: "2026-04-04T12:00:00.000Z",
        category: "audit",
        summary: "Deleted entry",
        durationMin: 90,
      },
      { now: () => new Date("2026-04-04T12:00:00.000Z") },
    );
    removeWorkLog(db, w2.id, { now: () => new Date("2026-04-04T12:05:00.000Z") });

    const full = getClientChangelog(db, {
      clientId: client.id,
      since: "2026-04-01T00:00:00.000Z",
      until: "2026-04-05T00:00:00.000Z",
    });

    expect(full.summary.directCount).toBe(1);
    expect(full.summary.workCount).toBe(1);
    expect(full.summary.panelCount).toBeGreaterThanOrEqual(3); // create + worklog.add + worklog.add + worklog.remove
    expect(full.summary.totalDurationMin).toBe(40);
    expect(full.items.some((i) => i.id === `work:${w1.id}`)).toBe(true);
    expect(full.items.some((i) => i.id === `work:${w2.id}`)).toBe(false);

    const workOnly = getClientChangelog(db, {
      clientId: client.id,
      since: "2026-04-01T00:00:00.000Z",
      until: "2026-04-05T00:00:00.000Z",
      streams: ["work"],
    });
    expect(workOnly.items).toHaveLength(1);
    expect(workOnly.summary.totalDurationMin).toBe(40);
    expect(workOnly.summary.workDays).toBe(1);
    expect(workOnly.summary.workByCategory).toEqual({ bids: 1 });
    expect(workOnly.summary.truncated).toBe(false);

    const limited = getClientChangelog(db, {
      clientId: client.id,
      since: "2026-04-01T00:00:00.000Z",
      until: "2026-04-05T00:00:00.000Z",
      limit: 2,
    });
    expect(limited.items).toHaveLength(2);
    expect(limited.summary.totalItems).toBeGreaterThan(2);
    expect(limited.summary.truncated).toBe(true);
    expect(limited.summary.totalDurationMin).toBe(40);

    // Default 30-day range excludes items older than 30 days
    const later = getClientChangelog(db, {
      clientId: client.id,
      streams: ["work"],
      now: () => new Date("2026-06-01T12:00:00.000Z").getTime(),
    });
    expect(later.items).toHaveLength(0);
    expect(later.summary.totalItems).toBe(0);
  });

  it("R18: resolveProjectDirectTargets honors campaignFilter.nameContains and excludes unrelated campaigns", () => {
    const db = setupDb();
    const client = createClient(
      db,
      { name: "Client NameFilter" },
      { now: () => "2026-04-01T08:00:00.000Z", actor: "kirill" },
    );
    attachProject(db, client.id, "proj-name-filter");

    recordChange(db, {
      at: "2026-04-02T10:00:00.000Z",
      accountId: "acc_1",
      clientLogin: "shared-login",
      source: "direct",
      actor: "direct",
      objectType: "campaign",
      objectId: "2",
      campaignId: 2,
      field: "status",
      before: "ON",
      after: "OFF",
    });

    const projects = [
      {
        id: "proj-name-filter",
        pipeline: {
          accountId: "acc_1",
          clientLogin: "shared-login",
          campaignFilter: { mode: "include", ids: [], nameContains: "brand" },
        },
      },
    ] as unknown as Parameters<typeof resolveProjectDirectTargets>[2];

    const directTargets = resolveProjectDirectTargets(db, client.id, projects);
    expect(directTargets).toEqual([
      { accountId: "acc_1", clientLogin: "shared-login", campaignIds: [] },
    ]);

    const res = getClientChangelog(db, {
      clientId: client.id,
      since: "2026-04-01T00:00:00.000Z",
      until: "2026-04-05T00:00:00.000Z",
      streams: ["direct"],
      directTargets,
    });
    expect(res.items).toHaveLength(0);
  });

  it("B5: resolveProjectDirectTargets does not leak campaigns when both ids and nameContains are set", () => {
    const db = setupDb();
    const client = createClient(
      db,
      { name: "Client BothFilters" },
      { now: () => "2026-04-01T08:00:00.000Z", actor: "kirill" },
    );
    attachProject(db, client.id, "proj-both");

    const projects = [
      {
        id: "proj-both",
        pipeline: {
          accountId: "acc_1",
          clientLogin: "shared-login",
          campaignFilter: { mode: "include", ids: [1, 2], nameContains: "brand" },
        },
      },
    ] as unknown as Parameters<typeof resolveProjectDirectTargets>[2];

    const directTargets = resolveProjectDirectTargets(db, client.id, projects);
    expect(directTargets).toEqual([
      { accountId: "acc_1", clientLogin: "shared-login", campaignIds: [] },
    ]);
  });
});
