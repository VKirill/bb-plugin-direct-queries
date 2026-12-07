import { describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { applyMigrations, upsertAccount } from "../db.ts";
import { pipelineSchema, type Project } from "../model.ts";
import {
  createClient,
  getClient,
  getProjectClientId,
  listClients,
  migrateProjectsToClients,
} from "../src/modules/clients/index.ts";
import { fixtureProjects } from "./fixtures/projects.ts";

function openTestDb() {
  const db = new Database(":memory:");
  applyMigrations(db);
  return db;
}

describe("clients-migration", () => {
  it("migrates fixture projects and an agency pipeline project idempotently without mutating KV projects", () => {
    const db = openTestDb();
    const baseProjects = fixtureProjects();
    const agencyPipeline = pipelineSchema.parse({
      accountId: "acc-agency",
      clientLogin: "agency-client-login",
      campaignFilter: { nameContains: "Brand" },
      profile: {
        site: "https://agency.example",
        company: "Agency Client",
        buyer: "B2B",
        offers: ["Service"],
        advertising_goal: "Leads",
        boundaries: ["No spam"],
      },
      serp: { enabled: false, device: "desktop" },
      library: { enabled: false, apply: false },
      schedule: {},
    });

    const agencyProject: Project = {
      id: "agency-proj",
      title: "Agency Client",
      site: "https://agency.example",
      enabled: true,
      pipeline: agencyPipeline,
      jobs: [],
    };

    const projects: Project[] = [...baseProjects, agencyProject];
    const snapshot = structuredClone(projects);

    const first = migrateProjectsToClients(db, projects, {
      now: () => "2026-12-07T00:00:00.000Z",
    });

    expect(first.created).toBe(projects.length);
    expect(first.linked).toBe(0);
    expect(first.skipped).toBe(0);
    expect(projects).toEqual(snapshot);

    const migratedAgency = getClient(db, "agency-proj");
    expect(migratedAgency?.directAccountId).toBe("acc-agency");
    expect(migratedAgency?.directClientLogin).toBe("agency-client-login");
    expect(migratedAgency?.campaignNameContains).toBe("Brand");
    expect(getProjectClientId(db, "agency-proj")).toBe("agency-proj");

    const disabledLegacy = baseProjects.find((p) => p.enabled === false);
    if (disabledLegacy) {
      const migratedDisabled = getClient(db, disabledLegacy.id);
      expect(migratedDisabled?.status).toBe("paused");
      if (disabledLegacy.direct?.account) {
        expect(migratedDisabled?.directAccountId).toBeUndefined();
      }
    }

    const second = migrateProjectsToClients(db, projects, {
      now: () => "2026-12-07T01:00:00.000Z",
    });
    expect(second).toEqual({ created: 0, linked: 0, skipped: projects.length });
    expect(listClients(db)).toHaveLength(projects.length);
    expect(projects).toEqual(snapshot);
  });

  it("links a pre-existing client with the same id instead of duplicating it", () => {
    const db = openTestDb();
    const projects = fixtureProjects();
    const target = projects[0]!;

    createClient(
      db,
      {
        id: target.id,
        name: "Custom Existing Name",
        status: "paused",
        notes: "Already configured",
      },
      { now: () => "2026-12-06T00:00:00.000Z" },
    );

    const res = migrateProjectsToClients(db, projects, {
      now: () => "2026-12-07T00:00:00.000Z",
    });

    expect(res.linked).toBe(1);
    expect(res.created).toBe(projects.length - 1);
    expect(res.skipped).toBe(0);

    const existing = getClient(db, target.id);
    expect(existing?.name).toBe("Custom Existing Name");
    expect(existing?.status).toBe("paused");
    expect(getProjectClientId(db, target.id)).toBe(target.id);
    expect(listClients(db)).toHaveLength(projects.length);
  });

  it("resolves legacy direct.account by id or login and skips unresolved bindings while keeping direct.clientLogin", () => {
    const db = openTestDb();
    upsertAccount(db, {
      id: "acc-resolved-id",
      login: "legacy-login",
      displayName: "Legacy",
      isAgency: true,
      accessToken: "tok",
      refreshToken: "ref",
      expiresAt: 1800000000000,
      createdAt: 1700000000000,
      source: "yandex",
    });

    const projects: Project[] = [
      {
        id: "legacy-resolved",
        title: "Legacy Resolved",
        site: "https://resolved.example",
        enabled: true,
        direct: {
          account: "legacy-login",
          clientLogin: "sub-client",
        },
        jobs: [],
      },
      {
        id: "legacy-unresolved",
        title: "Legacy Unresolved",
        site: "https://unresolved.example",
        enabled: true,
        direct: {
          account: "missing-account",
          clientLogin: "orphan-client",
        },
        jobs: [],
      },
    ];

    const res = migrateProjectsToClients(db, projects, {
      now: () => "2026-12-07T00:00:00.000Z",
    });
    expect(res).toEqual({ created: 2, linked: 0, skipped: 0 });

    const resolved = getClient(db, "legacy-resolved");
    expect(resolved?.directAccountId).toBe("acc-resolved-id");
    expect(resolved?.directClientLogin).toBe("sub-client");

    const unresolved = getClient(db, "legacy-unresolved");
    expect(unresolved?.directAccountId).toBeUndefined();
    expect(unresolved?.directClientLogin).toBe("orphan-client");
  });
});
