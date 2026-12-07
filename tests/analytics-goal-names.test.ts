import { describe, it, expect, vi, afterEach } from "vitest";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import Database from "better-sqlite3";
import plugin from "../server.ts";
import { upsertAccount } from "../db.ts";
import { createClient } from "../src/modules/clients/index.ts";

vi.mock("../analytics.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../analytics.ts")>();
  return {
    ...actual,
    runAnalytics: vi.fn(async () => ({
      goals: [12345],
      summary: {
        from: "2026-12-01",
        to: "2026-12-01",
        totals: {
          cost: 2500,
          clicks: 50,
          impressions: 1000,
          conversions: 5,
          cpa: 500,
          ctr: 5,
        },
        byCampaign: [],
        byGoal: [{ goalId: 12345, conversions: 5, cpa: 500 }],
        daily: [],
      },
      recommendations: [],
    })),
  };
});

function fakeBb() {
  const kv = new Map<string, unknown>();
  const db = new Database(":memory:");
  const rpcHandlers: Record<string, (input: unknown) => Promise<unknown>> = {};

  const bb = {
    pluginId: "direct-queries",
    storage: {
      kv: {
        get: async <T>(key: string): Promise<T | undefined> => kv.get(key) as T | undefined,
        set: async (key: string, value: unknown) => void kv.set(key, value),
        delete: async (key: string) => void kv.delete(key),
        list: async (prefix?: string) => [...kv.keys()].filter((k) => k.startsWith(prefix ?? "")),
      },
      database: () => db,
      migrate: (handle: Database.Database, statements: string[]) => {
        for (const sql of statements) handle.exec(sql);
      },
    },
    settings: {
      define: () => ({
        get: async () => ({ yandexClientId: "cid", yandexClientSecret: "csec" }),
        experimental_set: async () => ({}),
        onChange: () => undefined,
      }),
    },
    sdk: {
      plugins: {
        callRpc: async () => ({ value: null }),
      },
    },
    http: { route: () => undefined },
    realtime: { publish: () => undefined },
    server: {
      experimental_appUrl: "https://bb.example",
      loopbackBaseUrl: "http://127.0.0.1:38886",
    },
    hosts: {
      experimental_client: () => ({ call: async () => ({ pid: 1 }) }),
    },
    rpc: {
      register: (_contract: unknown, handlers: Record<string, (input: unknown) => Promise<unknown>>) => {
        Object.assign(rpcHandlers, handlers);
      },
    },
    events: { on: () => undefined, emit: () => undefined },
    schedules: { register: () => undefined },
    background: { schedule: () => undefined },
    cli: { register: () => undefined },
    onDispose: () => undefined,
  } as unknown as BbPluginApi;

  return { bb, db, rpcHandlers };
}

function mockDirectAndMetrikaFetch(metrikaGoalsResponse: () => Response) {
  const reportTsv = [
    "Date\tCampaignId\tCampaignName\tImpressions\tClicks\tCost\tConversions",
    "2026-12-01\t101\tSearch Campaign\t1000\t50\t2500\t5",
  ].join("\n");

  return vi.fn(async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("oauth.yandex.ru/token")) {
      return new Response(
        JSON.stringify({
          access_token: "tok_1",
          refresh_token: "ref_1",
          expires_in: 3600,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("/json/v5/campaigns")) {
      return new Response(
        JSON.stringify({
          result: {
            Campaigns: [{ Id: 101, Name: "Search Campaign", Status: "ACCEPTED", State: "ON" }],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("/json/v5/reports")) {
      return new Response(reportTsv, { status: 200 });
    }
    if (url.includes("api-metrika.yandex.net/management/v1/counter/999/goals")) {
      return metrikaGoalsResponse();
    }
    return new Response("Not Found", { status: 404 });
  });
}

describe("analytics RPC with Metrika goal names", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("C5: returns goalNames when clientId is provided and Metrika is bound", async () => {
    const { bb, db, rpcHandlers } = fakeBb();
    await plugin(bb);

    upsertAccount(db, {
      id: "acc_1",
      source: "yandex",
      login: "owner",
      accessToken: "tok_1",
      refreshToken: "ref_1",
      expiresAt: Date.now() + 86_400_000 * 365,
      isAgency: false,
      createdAt: Date.now(),
    });

    const created = createClient(db, {
      name: "Acme",
      directAccountId: "acc_1",
      metrikaAccountId: "acc_1",
      metrikaCounterId: 999,
    });

    vi.stubGlobal(
      "fetch",
      mockDirectAndMetrikaFetch(
        () =>
          new Response(
            JSON.stringify({
              goals: [
                { id: 12345, name: "Lead Form", type: "form" },
                { id: 67890, name: "Phone Click", type: "action" },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );

    const res = (await rpcHandlers["analytics"]({
      accountId: "acc_1",
      clientId: created.id,
      from: "2026-12-01",
      to: "2026-12-01",
      goals: [12345],
    })) as {
      summary: { totals: { clicks: number; cost: number } };
      goalNames?: Record<number, string>;
      goalNamesError?: string;
    };

    expect(res.summary.totals.clicks).toBe(50);
    expect(res.summary.totals.cost).toBe(2500);
    expect(res.goalNames).toEqual({
      12345: "Lead Form",
      67890: "Phone Click",
    });
    expect(res.goalNamesError).toBeUndefined();
  });

  it("returns goalNamesError: metrikaScope on 403 while keeping totals intact", async () => {
    const { bb, db, rpcHandlers } = fakeBb();
    await plugin(bb);

    upsertAccount(db, {
      id: "acc_1",
      source: "yandex",
      login: "owner",
      accessToken: "tok_1",
      refreshToken: "ref_1",
      expiresAt: Date.now() + 86_400_000 * 365,
      isAgency: false,
      createdAt: Date.now(),
    });

    const created = createClient(db, {
      name: "Acme",
      directAccountId: "acc_1",
      metrikaAccountId: "acc_1",
      metrikaCounterId: 999,
    });

    vi.stubGlobal(
      "fetch",
      mockDirectAndMetrikaFetch(() => new Response("Forbidden", { status: 403 })),
    );

    const res = (await rpcHandlers["analytics"]({
      accountId: "acc_1",
      clientId: created.id,
      from: "2026-12-01",
      to: "2026-12-01",
      goals: [12345],
    })) as {
      summary: { totals: { clicks: number; cost: number } };
      goalNames?: Record<number, string>;
      goalNamesError?: string;
    };

    expect(res.summary.totals.clicks).toBe(50);
    expect(res.summary.totals.cost).toBe(2500);
    expect(res.goalNames).toBeUndefined();
    expect(res.goalNamesError).toBe("metrikaScope");
  });

  it("without clientId returns the exact same shape without goalNames or goalNamesError", async () => {
    const { bb, db, rpcHandlers } = fakeBb();
    await plugin(bb);

    upsertAccount(db, {
      id: "acc_1",
      source: "yandex",
      login: "owner",
      accessToken: "tok_1",
      refreshToken: "ref_1",
      expiresAt: Date.now() + 86_400_000 * 365,
      isAgency: false,
      createdAt: Date.now(),
    });

    vi.stubGlobal(
      "fetch",
      mockDirectAndMetrikaFetch(() => new Response("Should not be called", { status: 500 })),
    );

    const res = (await rpcHandlers["analytics"]({
      accountId: "acc_1",
      from: "2026-12-01",
      to: "2026-12-01",
      goals: [12345],
    })) as Record<string, unknown>;

    expect("goalNames" in res).toBe(false);
    expect("goalNamesError" in res).toBe(false);
    expect(res.summary).toBeDefined();
    expect(res.goals).toEqual([12345]);
  });

  it("R37: rejects conflicting accountId or clientLogin for clientId before cache or Direct fetch", async () => {
    const { bb, db, rpcHandlers } = fakeBb();
    await plugin(bb);

    upsertAccount(db, {
      id: "acc_a",
      source: "yandex",
      login: "owner-a",
      accessToken: "tok_a",
      refreshToken: "ref_a",
      expiresAt: Date.now() + 86_400_000 * 365,
      isAgency: false,
      createdAt: Date.now(),
    });
    upsertAccount(db, {
      id: "acc_b",
      source: "yandex",
      login: "owner-b",
      accessToken: "tok_b",
      refreshToken: "ref_b",
      expiresAt: Date.now() + 86_400_000 * 365,
      isAgency: false,
      createdAt: Date.now(),
    });

    const clientWithLogin = createClient(db, {
      name: "Client A",
      directAccountId: "acc_a",
      directClientLogin: "login-a",
    });
    const clientNoLogin = createClient(db, {
      name: "Client No Login",
      directAccountId: "acc_a",
    });

    const fetchMock = vi.fn(() => {
      throw new Error("should not fetch Direct");
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      rpcHandlers["analytics"]({
        accountId: "acc_b",
        clientLogin: "login-b",
        clientId: clientWithLogin.id,
        from: "2026-12-01",
        to: "2026-12-01",
      }),
    ).rejects.toThrow("clientBindingConflict");

    await expect(
      rpcHandlers["analytics"]({
        accountId: "acc_a",
        clientLogin: "login-b",
        clientId: clientWithLogin.id,
        from: "2026-12-01",
        to: "2026-12-01",
      }),
    ).rejects.toThrow("clientBindingConflict");

    await expect(
      rpcHandlers["analytics"]({
        accountId: "acc_a",
        clientLogin: "explicit-login",
        clientId: clientNoLogin.id,
        from: "2026-12-01",
        to: "2026-12-01",
      }),
    ).rejects.toThrow("clientBindingConflict");

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
