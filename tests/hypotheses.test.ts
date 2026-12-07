import Database from "better-sqlite3";
import { describe, expect, it, vi } from "vitest";
import { applyMigrations } from "../db.ts";
import { createClient, listClientAudit, updateClient } from "../src/modules/clients/index.ts";
import {
  applyManual,
  closeHypothesis,
  createHypothesis,
  deltaOf,
  getHypothesis,
  listHypotheses,
  reopenHypothesis,
  setHypothesisMetrics,
  snapshotHypothesis,
  updateHypothesis,
  type DirectMetricsPort,
} from "../src/modules/hypotheses/index.ts";

function setupDb(): Database.Database {
  const db = new Database(":memory:");
  applyMigrations(db);
  return db;
}

describe("hypotheses module", () => {
  it("supports lifecycle testing -> worked/failed/cancelled and reopen with audit", () => {
    const db = setupDb();
    createClient(db, { id: "c1", name: "Client 1" });

    const h = createHypothesis(
      db,
      {
        clientId: "c1",
        title: "Cut broad match",
        idea: "Pause broad keywords",
        before: { from: "2026-11-01", to: "2026-11-07" },
        after: { from: "2026-11-08", to: "2026-11-14" },
      },
      { now: () => new Date("2026-11-15T10:00:00Z"), actor: "agent" },
    );
    expect(h.status).toBe("testing");
    expect(h.closedAt).toBeUndefined();

    const updated = updateHypothesis(db, h.id, { changeSummary: "Paused 12 keys" });
    expect(updated.changeSummary).toBe("Paused 12 keys");

    expect(() =>
      closeHypothesis(db, { id: h.id, status: "testing" as never }),
    ).toThrow();

    const closed = closeHypothesis(
      db,
      { id: h.id, status: "worked", conclusion: "CPA dropped 20%" },
      { now: () => new Date("2026-11-16T10:00:00Z") },
    );
    expect(closed.status).toBe("worked");
    expect(closed.closedAt).toBe("2026-11-16T10:00:00.000Z");
    expect(closed.conclusion).toBe("CPA dropped 20%");

    const reopened = reopenHypothesis(db, h.id);
    expect(reopened.status).toBe("testing");
    expect(reopened.closedAt).toBeUndefined();

    const list = listHypotheses(db, { clientId: "c1" });
    expect(list).toHaveLength(1);
    expect(getHypothesis(db, h.id)?.id).toBe(h.id);

    const audit = listClientAudit(db, { clientId: "c1" });
    const actions = audit.map((a) => a.action);
    expect(actions).toContain("hypothesis.create");
    expect(actions).toContain("hypothesis.update");
    expect(actions).toContain("hypothesis.close");
    expect(actions).toContain("hypothesis.reopen");
  });

  it("preserves measurements when campaignIds are reordered, but invalidates on genuine scope change", () => {
    const db = setupDb();
    createClient(db, { id: "c1", name: "Client 1" });

    const h = createHypothesis(db, {
      clientId: "c1",
      title: "Reorder test",
      campaignIds: [42, 99],
      before: { from: "2026-11-01", to: "2026-11-07" },
      after: { from: "2026-11-08", to: "2026-11-14" },
    });

    setHypothesisMetrics(db, {
      hypothesisId: h.id,
      side: "before",
      metrics: { cost: 120, clicks: 10 },
    });
    setHypothesisMetrics(db, {
      hypothesisId: h.id,
      side: "after",
      metrics: { cost: 90, clicks: 15 },
    });

    const reordered = updateHypothesis(db, h.id, { campaignIds: [99, 42] });
    expect(reordered.metricsBefore?.cost).toBe(120);
    expect(reordered.metricsAfter?.cost).toBe(90);
    expect(getHypothesis(db, h.id)?.metricsBefore?.cost).toBe(120);
    expect(getHypothesis(db, h.id)?.metricsAfter?.cost).toBe(90);

    const changed = updateHypothesis(db, h.id, { campaignIds: [42, 100] });
    expect(changed.metricsBefore).toBeUndefined();
    expect(changed.metricsAfter).toBeUndefined();
  });

  it("rejects invalid window with badPeriod", () => {
    const db = setupDb();
    createClient(db, { id: "c1", name: "Client 1" });

    expect(() =>
      createHypothesis(db, {
        clientId: "c1",
        title: "Bad window",
        before: { from: "2026-11-10", to: "2026-11-01" },
      }),
    ).toThrow(/badPeriod/);
  });

  it("C8: snapshot passes listed campaignIds to directMetrics and preserves manual overrides on re-snapshot", async () => {
    const db = setupDb();
    createClient(db, { id: "c1", name: "Client 1", directAccountId: "acc1" });

    const h = createHypothesis(db, {
      clientId: "c1",
      title: "Campaign-scoped test",
      campaignIds: [101, 102],
      before: { from: "2026-11-01", to: "2026-11-07" },
      after: { from: "2026-11-08", to: "2026-11-14" },
    });

    const directMetrics = vi.fn<DirectMetricsPort>(async ({ campaignIds }) => {
      expect(campaignIds).toEqual([101, 102]);
      return {
        cost: 1000,
        clicks: 100,
        impressions: 2000,
        conversions: 10,
        cpa: 100,
        ctr: 0.05,
      };
    });

    const snap1 = await snapshotHypothesis(
      db,
      { hypothesisId: h.id, side: "before" },
      { directMetrics, now: () => new Date("2026-11-15T12:00:00Z") },
    );
    expect(snap1.metricsBefore?.source).toBe("auto");
    expect(snap1.metricsBefore?.cost).toBe(1000);
    expect(snap1.metricsBefore?.conversions).toBe(10);

    // Manual override on conversions
    const manual = setHypothesisMetrics(db, {
      hypothesisId: h.id,
      side: "before",
      metrics: { conversions: 15 },
    });
    expect(manual.metricsBefore?.source).toBe("mixed");
    expect(manual.metricsBefore?.manualFields).toEqual(["conversions"]);
    expect(manual.metricsBefore?.conversions).toBe(15);

    // Re-snapshot: cost updates to 1200, but manual conversions=15 survives
    const directMetrics2 = vi.fn<DirectMetricsPort>(async () => ({
      cost: 1200,
      clicks: 120,
      impressions: 2400,
      conversions: 12,
      cpa: 100,
      ctr: 0.05,
    }));

    const snap2 = await snapshotHypothesis(
      db,
      { hypothesisId: h.id, side: "before" },
      { directMetrics: directMetrics2 },
    );
    expect(snap2.metricsBefore?.source).toBe("mixed");
    expect(snap2.metricsBefore?.cost).toBe(1200);
    expect(snap2.metricsBefore?.conversions).toBe(15);
    expect(snap2.metricsBefore?.manualFields).toEqual(["conversions"]);
  });

  it("records directBindingMissing when client has no Direct binding", async () => {
    const db = setupDb();
    createClient(db, { id: "c1", name: "No Direct" });
    const h = createHypothesis(db, {
      clientId: "c1",
      title: "No binding",
      before: { from: "2026-11-01", to: "2026-11-07" },
    });

    const directMetrics = vi.fn<DirectMetricsPort>();
    const snap = await snapshotHypothesis(
      db,
      { hypothesisId: h.id, side: "before" },
      { directMetrics },
    );
    expect(directMetrics).not.toHaveBeenCalled();
    expect(snap.metricsBefore?.errors).toEqual(["directBindingMissing"]);
  });

  it("computes deltaOf and applyManual correctly", () => {
    const before = applyManual(undefined, { cost: 1000, clicks: 0, conversions: 10 });
    const after = applyManual(undefined, { cost: 800, clicks: 50, conversions: 10 });
    const delta = deltaOf(before, after);

    expect(delta.cost).toEqual({ abs: -200, rel: -0.2 });
    expect(delta.clicks).toEqual({ abs: 50, rel: null });
    expect(delta.conversions).toEqual({ abs: 0, rel: 0 });
    expect(delta.impressions).toEqual({ abs: null, rel: null });
  });

  it("captures Metrika metrics when bound and records metrikaScope on error without failing Direct", async () => {
    const db = setupDb();
    const client = createClient(db, {
      name: "Metrika Co",
      directAccountId: "acc_1",
      metrikaAccountId: "acc_1",
      metrikaCounterId: 777,
    });
    const h = createHypothesis(db, {
      clientId: client.id,
      title: "Landing test",
      before: { from: "2026-04-01", to: "2026-04-07" },
      after: { from: "2026-04-08", to: "2026-04-14" },
    });

    const directMetrics = vi.fn(async () => ({
      cost: 1000,
      clicks: 100,
      impressions: 2000,
      conversions: 10,
      cpa: 100,
      ctr: 5,
    }));

    const snapOk = await snapshotHypothesis(
      db,
      { hypothesisId: h.id, side: "before" },
      {
        directMetrics,
        metrikaMetrics: async () => ({
          visits: 420,
          conversions: 15,
          bounceRate: 22.5,
        }),
      },
    );

    expect(snapOk.metricsBefore?.cost).toBe(1000);
    expect(snapOk.metricsBefore?.visits).toBe(420);
    expect(snapOk.metricsBefore?.metrikaConversions).toBe(15);
    expect(snapOk.metricsBefore?.bounceRate).toBe(22.5);
    expect(snapOk.metricsBefore?.errors).toEqual([]);

    const snapErr = await snapshotHypothesis(
      db,
      { hypothesisId: h.id, side: "after" },
      {
        directMetrics,
        metrikaMetrics: async () => {
          const err = new Error("Forbidden") as Error & { code: string };
          err.code = "metrikaScope";
          throw err;
        },
      },
    );

    expect(snapErr.metricsAfter?.cost).toBe(1000);
    expect(snapErr.metricsAfter?.visits).toBeUndefined();
    expect(snapErr.metricsAfter?.errors).toEqual(["metrikaScope"]);
  });

  it("R27: preserves prior Direct and Metrika values when bindings are removed before re-snapshot", async () => {
    const db = setupDb();
    const client = createClient(db, {
      name: "Client R27",
      directAccountId: "acc_1",
      directClientLogin: "login_1",
      metrikaAccountId: "acc_1",
      metrikaCounterId: 999,
    });
    const h = createHypothesis(db, {
      clientId: client.id,
      title: "Preserve on unbind",
      before: { from: "2026-04-01", to: "2026-04-07" },
    });

    await snapshotHypothesis(
      db,
      { hypothesisId: h.id, side: "before" },
      {
        directMetrics: async () => ({
          cost: 500,
          clicks: 50,
          impressions: 1000,
          conversions: 5,
          cpa: 100,
          ctr: 5,
        }),
        metrikaMetrics: async () => ({
          visits: 300,
          conversions: 12,
          bounceRate: 18.5,
        }),
      },
    );

    db.prepare(
      "UPDATE clients SET direct_account_id = NULL, direct_client_login = NULL, metrika_account_id = NULL, metrika_counter_id = NULL WHERE id = ?",
    ).run(client.id);

    const reSnap = await snapshotHypothesis(
      db,
      { hypothesisId: h.id, side: "before" },
      {
        directMetrics: async () => {
          throw new Error("should not be called");
        },
        metrikaMetrics: async () => {
          throw new Error("should not be called");
        },
      },
    );

    expect(reSnap.metricsBefore?.cost).toBe(500);
    expect(reSnap.metricsBefore?.clicks).toBe(50);
    expect(reSnap.metricsBefore?.visits).toBe(300);
    expect(reSnap.metricsBefore?.metrikaConversions).toBe(12);
    expect(reSnap.metricsBefore?.bounceRate).toBe(18.5);
    expect(reSnap.metricsBefore?.errors).toContain("directBindingMissing");
  });
});
