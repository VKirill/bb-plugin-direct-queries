import Database from "better-sqlite3";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyMigrations, type AccountRow } from "../db.ts";
import { CLIENT_MIGRATIONS, upsertClient } from "../src/modules/clients/index.ts";
import { createMetrikaService } from "../src/modules/metrika/index.ts";

function makeDb() {
  const db = new Database(":memory:");
  applyMigrations(db);
  for (const sql of CLIENT_MIGRATIONS) {
    db.exec(sql);
  }
  return db;
}

function makeAccount(overrides: Partial<AccountRow> = {}): AccountRow {
  return {
    id: "acc-1",
    login: "owner@yandex.ru",
    displayName: "Owner",
    isAgency: false,
    accessToken: "y0_valid",
    refreshToken: "ref-1",
    expiresAt: Date.now() + 3600_000,
    createdAt: 1000,
    source: "yandex",
    ...overrides,
  };
}

describe("metrika-service", () => {
  let db: Database.Database;

  beforeEach(() => {
    db = makeDb();
  });

  it("rejects ohmyseo accounts with metrikaUnsupportedSource (C4)", async () => {
    const service = createMetrikaService({
      db,
      getAccount: () => makeAccount({ id: "ohmy", source: "ohmyseo" }),
      ensureFresh: async (a) => a,
      saveAccount: () => {},
      fetch: vi.fn() as unknown as typeof fetch,
    });

    await expect(service.listCounters("ohmy")).rejects.toMatchObject({
      name: "MetrikaServiceError",
      code: "metrikaUnsupportedSource",
    });
  });

  it("caches counters, goals, and summaries to avoid duplicate fetches", async () => {
    let nowMs = 1_000_000;
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/counters")) {
        return new Response(JSON.stringify({ counters: [{ id: 55, name: "Site", site: "a.ru" }] }), {
          status: 200,
        });
      }
      if (url.endsWith("/goals")) {
        return new Response(JSON.stringify({ goals: [{ id: 7, name: "Form", type: "url" }] }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ totals: [120, 30.5, 4] }), { status: 200 });
    });

    const service = createMetrikaService({
      db,
      getAccount: () => makeAccount(),
      ensureFresh: async (a) => a,
      saveAccount: () => {},
      fetch: fetchMock as unknown as typeof fetch,
      now: () => nowMs,
    });

    const c1 = await service.listCounters("acc-1");
    const c2 = await service.listCounters("acc-1");
    expect(c1).toEqual(c2);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const names = await service.goalNames("acc-1", 55);
    expect(names).toEqual({ 7: "Form" });
    await service.listGoals("acc-1", 55);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await service.getSummary({ accountId: "acc-1", counterId: 55, from: "2026-01-01", to: "2026-01-07", goalIds: [7] });
    await service.getSummary({ accountId: "acc-1", counterId: 55, from: "2026-01-01", to: "2026-01-07", goalIds: [7] });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    // Advance past 30 min summary TTL
    nowMs += 31 * 60 * 1000;
    await service.getSummary({ accountId: "acc-1", counterId: 55, from: "2026-01-01", to: "2026-01-07", goalIds: [7] });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("refreshes expired token via ensureFresh and saves updated account", async () => {
    const saveAccount = vi.fn();
    const ensureFresh = vi.fn(async (a: AccountRow) => ({
      ...a,
      accessToken: "y0_refreshed",
      expiresAt: 9_999_999,
    }));
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>).Authorization).toBe("OAuth y0_refreshed");
      return new Response(JSON.stringify({ counters: [] }), { status: 200 });
    });

    const service = createMetrikaService({
      db,
      getAccount: () => makeAccount({ accessToken: "y0_expired", expiresAt: 100 }),
      ensureFresh,
      saveAccount,
      fetch: fetchMock as unknown as typeof fetch,
    });

    await service.listCounters("acc-1");
    expect(ensureFresh).toHaveBeenCalledTimes(1);
    expect(saveAccount).toHaveBeenCalledWith(
      expect.objectContaining({ accessToken: "y0_refreshed", expiresAt: 9_999_999 }),
    );
  });

  it("returns metrikaNotBound or mapped error code in getClientSummary", async () => {
    upsertClient(db, {
      id: "c1",
      name: "No Metrika",
      status: "active",
      links: {},
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    });
    upsertClient(db, {
      id: "c2",
      name: "With Metrika",
      status: "active",
      links: {},
      metrikaAccountId: "acc-1",
      metrikaCounterId: 55,
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    });

    const fetchMock = vi.fn(async () => new Response("Forbidden", { status: 403 }));
    const service = createMetrikaService({
      db,
      getAccount: () => makeAccount(),
      ensureFresh: async (a) => a,
      saveAccount: () => {},
      fetch: fetchMock as unknown as typeof fetch,
    });

    const r1 = await service.getClientSummary({ clientId: "c1", from: "2026-01-01", to: "2026-01-07" });
    expect(r1).toEqual({ error: expect.objectContaining({ code: "metrikaNotBound" }) });

    const r2 = await service.getClientSummary({ clientId: "c2", from: "2026-01-01", to: "2026-01-07" });
    expect(r2).toEqual({ error: expect.objectContaining({ code: "metrikaScope" }) });
  });
});
