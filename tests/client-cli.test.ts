import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Database from "better-sqlite3";
import { applyMigrations } from "../db.ts";
import {
  clientBriefSchema,
  createClient,
  runClientCli,
} from "../src/modules/clients/index.ts";

describe("client CLI", () => {
  let db: Database.Database;
  const serial = <T>(fn: () => Promise<T> | T) => Promise.resolve(fn());
  const now = () => "2026-04-10T12:00:00.000Z";

  beforeEach(() => {
    db = new Database(":memory:");
    applyMigrations(db);

    createClient(
      db,
      { id: "acme", name: "Acme Corp", status: "active", monthlyBudget: 100000 },
      { now },
    );
    createClient(
      db,
      { id: "old", name: "Old Co", status: "archived" },
      { now },
    );
  });

  afterEach(() => {
    db.close();
  });

  it("list returns active clients by default and includes archived with --all", async () => {
    const res1 = await runClientCli(["list", "--json"], { db, serial, now });
    expect(res1.exitCode).toBe(0);
    const active = JSON.parse(res1.stdout!);
    expect(active).toHaveLength(1);
    expect(active[0].id).toBe("acme");

    const res2 = await runClientCli(["list", "--all", "--json"], { db, serial, now });
    expect(res2.exitCode).toBe(0);
    const all = JSON.parse(res2.stdout!);
    expect(all).toHaveLength(2);

    const resPlain = await runClientCli(["list"], { db, serial, now });
    expect(resPlain.exitCode).toBe(0);
    expect(resPlain.stdout).toContain("Acme Corp");
  });

  it("brief returns Markdown by default and valid clientBriefSchema JSON with --json", async () => {
    const resPlain = await runClientCli(["brief", "Acme Corp"], { db, serial, now });
    expect(resPlain.exitCode).toBe(0);
    expect(resPlain.stdout).toContain("# Acme Corp (acme) [active]");

    const resJson = await runClientCli(["brief", "acme", "--days", "7", "--json"], {
      db,
      serial,
      now,
    });
    expect(resJson.exitCode).toBe(0);
    const parsed = clientBriefSchema.parse(JSON.parse(resJson.stdout!));
    expect(parsed.client.id).toBe("acme");

    const err = await runClientCli(["brief"], { db, serial, now });
    expect(err.exitCode).toBe(1);
    expect(err.stderr).toContain("usage:");
  });

  it("work add stores --agent origin and work list returns changelog with summary", async () => {
    const addRes = await runClientCli(
      [
        "work",
        "add",
        "acme",
        "--title",
        "Cleaned negative keywords",
        "--category",
        "negatives",
        "--minutes",
        "25",
        "--comment",
        "Removed 12 irrelevant queries",
        "--campaigns",
        "101,102",
        "--agent",
        "claude-helper",
      ],
      {
        db,
        serial,
        now,
        directMetrics: async () => ({
          cost: 100,
          clicks: 10,
          impressions: 100,
          conversions: 2,
          cpa: 50,
          ctr: 10,
        }),
      },
    );
    expect(addRes.exitCode).toBe(0);
    expect(addRes.stdout).toContain("added work");

    const listRes = await runClientCli(["work", "list", "acme", "--json"], {
      db,
      serial,
      now,
    });
    expect(listRes.exitCode).toBe(0);
    const changelog = JSON.parse(listRes.stdout!);
    expect(changelog.summary.workCount).toBe(1);
    expect(changelog.summary.totalDurationMin).toBe(25);
    const workItem = changelog.items.find((i: { stream: string }) => i.stream === "work");
    expect(workItem.source).toBe("agent");
    expect(workItem.actor).toBe("claude-helper");

    const plainList = await runClientCli(["work", "list", "acme"], { db, serial, now });
    expect(plainList.exitCode).toBe(0);
    expect(plainList.stdout).toContain("entries, 25 min");

    const err = await runClientCli(["work", "add", "acme"], { db, serial, now });
    expect(err.exitCode).toBe(1);
    expect(err.stderr).toContain("usage:");
  });

  it("hypothesis add, list, snapshot, and close work end-to-end", async () => {
    const addRes = await runClientCli(
      [
        "hypothesis",
        "add",
        "acme",
        "--title",
        "Raise bids on brand",
        "--idea",
        "More impression share",
        "--change",
        "+20% bid",
        "--before",
        "2026-03-01..2026-03-14",
        "--after",
        "2026-03-15..2026-03-28",
        "--agent",
        "codex",
      ],
      {
        db,
        serial,
        now,
        directMetrics: async () => ({
          cost: 100,
          clicks: 10,
          impressions: 100,
          conversions: 2,
          cpa: 50,
          ctr: 10,
        }),
      },
    );
    expect(addRes.exitCode).toBe(0);

    const listRes = await runClientCli(["hypothesis", "list", "acme", "--json"], {
      db,
      serial,
      now,
    });
    expect(listRes.exitCode).toBe(0);
    const list = JSON.parse(listRes.stdout!);
    expect(list).toHaveLength(1);
    const hypId = list[0].id;

    db.prepare("UPDATE clients SET direct_account_id = 'acc1' WHERE id = 'acme'").run();
    const snapRes = await runClientCli(
      ["hypothesis", "snapshot", hypId, "--side", "before"],
      {
        db,
        serial,
        now,
        directMetrics: async () => ({
          cost: 100,
          clicks: 10,
          impressions: 100,
          conversions: 2,
          cpa: 50,
          ctr: 10,
        }),
      },
    );
    expect(snapRes.exitCode).toBe(0);
    expect(snapRes.stdout).toContain(`snapshot ${hypId} (before)`);

    const closeRes = await runClientCli(
      [
        "hypothesis",
        "close",
        hypId,
        "--status",
        "worked",
        "--conclusion",
        "CPA dropped by 15%",
      ],
      {
        db,
        serial,
        now,
        directMetrics: async () => ({
          cost: 100,
          clicks: 10,
          impressions: 100,
          conversions: 2,
          cpa: 50,
          ctr: 10,
        }),
      },
    );
    expect(closeRes.exitCode).toBe(0);
    expect(closeRes.stdout).toContain(`closed ${hypId} [worked]`);

    const err = await runClientCli(["hypothesis", "close", hypId], { db, serial, now });
    expect(err.exitCode).toBe(1);
    expect(err.stderr).toContain("usage:");
  });

  it("returns usage error for unknown client subcommand", async () => {
    const res = await runClientCli(["unknown"], { db, serial, now });
    expect(res.exitCode).toBe(1);
    expect(res.stderr).toContain("usage:");
  });

  it("hypothesis snapshot with default --side both fails when before-snapshot has errors", async () => {
    createClient(db, { id: "nobind", name: "No Bind", status: "active" }, { now });
    await runClientCli(
      [
        "hypothesis",
        "add",
        "nobind",
        "--title",
        "Test missing binding",
        "--before",
        "2026-03-01..2026-03-14",
      ],
      { db, serial, now },
    );
    const listRes = await runClientCli(["hypothesis", "list", "nobind", "--json"], {
      db,
      serial,
      now,
    });
    const hypId = JSON.parse(listRes.stdout!)[0].id;
    const snapRes = await runClientCli(["hypothesis", "snapshot", hypId], {
      db,
      serial,
      now,
      directMetrics: async () => ({
        cost: 0,
        clicks: 0,
        impressions: 0,
        conversions: 0,
        cpa: null,
        ctr: null,
      }),
    });
    expect(snapRes.exitCode).toBe(1);
    expect(snapRes.stderr).toContain("directBindingMissing");
  });
});
