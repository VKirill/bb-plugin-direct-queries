import { describe, it, expect } from "vitest";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import Database from "better-sqlite3";
import plugin from "../server.ts";
import { seedProjects } from "../seed.ts";

function fakeBb(initialProjects?: unknown[]) {
  const kv = new Map<string, unknown>();
  if (initialProjects) kv.set("projects", initialProjects);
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
    cli: { register: () => undefined },
    background: { schedule: () => undefined },
    onDispose: () => undefined,
  };

  return { bb: bb as unknown as BbPluginApi, rpcHandlers, db, kv };
}

describe("server clients integration", () => {
  it("migrates seeded KV projects into clients on plugin start", async () => {
    const seeded = [
      {
        id: "proj-1",
        title: "Seeded Site",
        site: "https://example.com",
        enabled: true,
        jobs: [],
      },
    ];
    const { bb, rpcHandlers } = fakeBb(seeded);
    await plugin(bb);

    const clients = (await rpcHandlers["clients.list"]({})) as Array<{
      id: string;
      name: string;
      projectIds: string[];
    }>;
    expect(clients.length).toBe(1);
    expect(clients[0].id).toBe("proj-1");
    expect(clients[0].projectIds).toContain("proj-1");
  });

  it("clients.save creates a client without projects and updates it", async () => {
    const { bb, rpcHandlers } = fakeBb();
    await plugin(bb);

    const created = (await rpcHandlers["clients.save"]({
      client: { name: "Acme Corp", status: "onboarding", monthlyBudget: 150000 },
      actor: "test",
    })) as { id: string; name: string; status: string; monthlyBudget: number | null };

    expect(created.id).toBe("acme-corp");
    expect(created.status).toBe("onboarding");
    expect(created.monthlyBudget).toBe(150000);

    const detail = (await rpcHandlers["clients.get"]({ clientId: created.id })) as {
      client: { id: string };
      projectIds: string[];
    };
    expect(detail.projectIds).toEqual([]);

    const updated = (await rpcHandlers["clients.save"]({
      client: { id: created.id, name: "Acme Corp", status: "active" },
      actor: "test",
    })) as { status: string };
    expect(updated.status).toBe("active");
  });

  it("projects.save with clientId links the project to the client", async () => {
    const { bb, rpcHandlers } = fakeBb();
    await plugin(bb);

    await rpcHandlers["clients.save"]({
      client: { id: "c-link", name: "Link Client" },
    });

    const project = {
      id: "proj-linked",
      title: "Linked Site",
      site: "https://linked.example.com",
      enabled: true,
      jobs: [],
    };
    await rpcHandlers["projects.save"]({ project, clientId: "c-link" });

    const detail = (await rpcHandlers["clients.get"]({ clientId: "c-link" })) as {
      projectIds: string[];
    };
    expect(detail.projectIds).toEqual(["proj-linked"]);
  });

  it("R43: narrow binding update preserves newer dossier edits from another reader", async () => {
    const { bb, rpcHandlers } = fakeBb([]);
    await plugin(bb);

    await rpcHandlers["clients.save"]({
      client: { id: "c-r43", name: "R43 Client", notes: "Original", campaignIds: [42] },
    });
    // Reader A (agent) updates notes
    await rpcHandlers["clients.save"]({
      client: { id: "c-r43", notes: "Revised by agent" },
    });
    // Reader B (connections editor) updates only campaignIds without name or notes
    await rpcHandlers["clients.save"]({
      client: { id: "c-r43", campaignIds: [99] },
    });

    const detail = (await rpcHandlers["clients.get"]({ clientId: "c-r43" })) as {
      client: { notes?: string | null; campaignIds?: number[] | null; name: string };
    };
    expect(detail.client.notes).toBe("Revised by agent");
    expect(detail.client.campaignIds).toEqual([99]);
    expect(detail.client.name).toBe("R43 Client");
  });

  it("R44: clients.linkProject rejects nonexistent project and does not reserve future ownership", async () => {
    const { bb, rpcHandlers, kv } = fakeBb([]);
    await plugin(bb);

    await rpcHandlers["clients.save"]({
      client: { id: "example", name: "Example Client" },
    });

    await expect(
      rpcHandlers["clients.linkProject"]({ clientId: "example", projectId: "future" }),
    ).rejects.toThrow('Project "future" not found');

    const detailBefore = (await rpcHandlers["clients.get"]({ clientId: "example" })) as {
      projectIds: string[];
    };
    expect(detailBefore.projectIds).toEqual([]);

    // Later introduce an unrelated KV project named "future" and run migration
    const futureProjects = [
      {
        id: "future",
        title: "Future Site",
        site: "https://future.example.com",
        enabled: true,
        jobs: [],
      },
    ];
    await kv.set("projects", futureProjects);
    const { migrateProjectsToClients } = await import("../src/modules/clients/index.ts");
    migrateProjectsToClients(bb.storage.database() as never, futureProjects as never);

    const detailAfter = (await rpcHandlers["clients.get"]({ clientId: "example" })) as {
      projectIds: string[];
    };
    expect(detailAfter.projectIds).toEqual([]);
  });

  it("passportSet writes passport audit rows for linked client", async () => {
    const profile = {
      site: "example.com",
      company: "Example LLC",
      buyer: "B2B",
      offers: ["Audit"],
      advertising_goal: "Leads",
      boundaries: ["No free"],
    };
    const projectWithPipeline = {
      id: "proj-passport",
      title: "Passport Site",
      site: "https://example.com",
      enabled: true,
      jobs: [],
      pipeline: {
        accountId: "acc-1",
        campaignIds: [1],
        profile,
        jobs: [],
      },
    };
    const { bb, rpcHandlers } = fakeBb([projectWithPipeline]);
    await plugin(bb);

    await rpcHandlers.passportSet({
      projectId: projectWithPipeline.id,
      passport: { ...profile, company: "Updated Company Name" },
    });

    const audit = (await rpcHandlers["clients.audit"]({
      clientId: projectWithPipeline.id,
    })) as Array<{
      action: string;
      field: string | null;
      actor: string;
    }>;
    expect(audit.some((row) => row.field === "profile" && row.actor === "rpc:passportSet")).toBe(
      true,
    );
  });

  it("keeps existing RPC methods registered alongside clients RPCs", async () => {
    const { bb, rpcHandlers } = fakeBb();
    await plugin(bb);

    for (const name of [
      "overview",
      "projects.list",
      "projects.save",
      "passportGet",
      "passportSet",
      "clients.list",
      "clients.get",
      "clients.save",
      "clients.linkProject",
      "clients.unlinkProject",
      "clients.audit",
    ]) {
      expect(typeof rpcHandlers[name]).toBe("function");
    }
  });
});
