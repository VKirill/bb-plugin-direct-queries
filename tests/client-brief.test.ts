import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { applyMigrations, getAccount, upsertAccount, type AccountRow } from "../db.ts";
import { siteProfileSchema, type Project } from "../model.ts";
import {
  attachProject,
  buildClientBrief,
  clientBriefSchema,
  createClient,
} from "../src/modules/clients/index.ts";
import { createHypothesis } from "../src/modules/hypotheses/index.ts";
import { addWorkLog } from "../src/modules/worklog/index.ts";

function setupDb() {
  const db = new Database(":memory:");
  applyMigrations(db);
  return db;
}

const sampleProfile = siteProfileSchema.parse({
  site: "https://c1.example.com",
  company: "C1 Co",
  buyer: "B2B",
  offers: ["SaaS"],
  advertising_goal: "Leads",
  boundaries: ["No freebies"],
  geo: ["Moscow"],
  target_segments: ["SMBs"],
  non_target: ["Students"],
  brand_policy: "Allow brand",
  target_examples: ["crm software"],
  non_target_examples: ["free crm"],
  placement_rules: ["Clean"],
  evidence: [],
  updated_at: "2026-12-01T00:00:00.000Z",
});

describe("buildClientBrief", () => {
  it("builds brief for C1 using project passport and redacts all tokens", async () => {
    const db = setupDb();
    const secretAccess = "SECRET_ACCESS_TOKEN_XYZ";
    const secretRefresh = "SECRET_REFRESH_TOKEN_ABC";

    const directAccount: AccountRow = {
      id: "acc-direct",
      source: "yandex",
      login: "direct-login",
      isAgency: true,
      accessToken: secretAccess,
      refreshToken: secretRefresh,
      expiresAt: Date.now() + 3600_000,
      createdAt: Date.now(),
    };
    upsertAccount(db, directAccount);

    const c1 = createClient(db, {
      id: "c1",
      name: "Client One",
      status: "active",
      directAccountId: "acc-direct",
      directClientLogin: "agency-sub",
      campaignIds: [101, 102],
      metrikaAccountId: "acc-direct",
      metrikaCounterId: 555666,
    });

    const p1: Project = {
      id: "proj-1",
      title: "Project One",
      site: "https://c1.example.com",
      enabled: true,
      jobs: [],
      pipeline: {
        accountId: "acc-direct",
        clientLogin: "agency-sub",
        profile: sampleProfile,
        schedule: { hour: 2 },
        serp: { enabled: false, device: "desktop" },
        library: { enabled: false, apply: false },
      },
    };
    attachProject(db, c1.id, p1.id);

    addWorkLog(db, {
      clientId: c1.id,
      summary: "Cleaned negatives",
      category: "negatives",
      durationMin: 25,
      at: "2026-12-06T10:00:00.000Z",
    });

    createHypothesis(db, {
      clientId: c1.id,
      title: "Lower CPA on search",
      idea: "Exclude broad terms",
    });

    const brief = await buildClientBrief(
      {
        db,
        loadProjects: async () => [p1],
        overview: async () => ({
          days: ["2026-12-06"],
          projects: [
            {
              projectId: "proj-1",
              title: "Project One",
              site: "https://c1.example.com",
              enabled: true,
              jobs: [
                {
                  jobId: "night",
                  title: "Night",
                  enabled: true,
                  cells: [{ day: "2026-12-06", status: "green" }],
                  lastRun: {
                    runId: "r1",
                    day: "2026-12-06",
                    trigger: "cron",
                    status: "green",
                  },
                },
              ],
            },
          ],
        }),
        getAccount: (id) => getAccount(db, id),
        metrika: {
          listCounters: async () => [{ id: 555666, name: "C1 Counter", site: "c1.example.com" }],
          listGoals: async () => [{ id: 1, name: "Lead Form", type: "action" }],
        },
        now: () => Date.parse("2026-12-07T00:00:00.000Z"),
      },
      { clientId: c1.id, days: 30 },
    );

    expect(brief.schemaVersion).toBe(1);
    expect(() => clientBriefSchema.parse(brief)).not.toThrow();
    expect(brief.passport.source).toBe("project");
    expect(brief.passport.projectId).toBe("proj-1");
    expect(brief.passport.completeness?.filled).toBeGreaterThan(0);
    expect(brief.connections.direct?.accountId).toBe("acc-direct");
    expect(brief.connections.direct?.clientLogin).toBe("agency-sub");
    expect(brief.connections.metrika?.counterName).toBe("C1 Counter");
    expect(brief.connections.metrika?.goals).toEqual([{ id: 1, name: "Lead Form" }]);
    expect(brief.hypotheses.active).toHaveLength(1);
    expect(brief.recentWork.entries.length).toBeGreaterThanOrEqual(1);

    const json = JSON.stringify(brief);
    expect(json).not.toContain(secretAccess);
    expect(json).not.toContain(secretRefresh);
  });

  it("builds brief for C3 with direct = null and passport.source = none", async () => {
    const db = setupDb();
    const c3 = createClient(db, {
      id: "c3",
      name: "Client Three",
      status: "onboarding",
    });

    const brief = await buildClientBrief(
      {
        db,
        loadProjects: async () => [],
        overview: async () => ({ days: [], projects: [] }),
        getAccount: (id) => getAccount(db, id),
        now: () => Date.parse("2026-12-07T00:00:00.000Z"),
      },
      { clientId: c3.id },
    );

    expect(brief.schemaVersion).toBe(1);
    expect(brief.connections.direct).toBeNull();
    expect(brief.connections.metrika).toBeNull();
    expect(brief.passport.source).toBe("none");
    expect(brief.passport.profile).toBeNull();
    expect(brief.passport.completeness).toBeNull();
  });
});
