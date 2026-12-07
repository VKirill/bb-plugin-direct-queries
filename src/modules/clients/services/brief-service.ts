import type { Database } from "better-sqlite3";
import { publicAccount, type AccountRow } from "../../../../db.ts";
import { passportCompleteness, type Project } from "../../../../model.ts";
import { defaultRange } from "../../../shared/moscow-range.ts";
import { listHypotheses } from "../../hypotheses/index.ts";
import { mapMetrikaError, type MetrikaService } from "../../metrika/index.ts";
import { getClientChangelog, resolveProjectDirectTargets } from "../../worklog/index.ts";
import type { ClientBrief } from "../models/brief.ts";
import { getClient, listClientProjects } from "../repositories/clients-repo.ts";
import type { OverviewProjectLike } from "./portfolio-service.ts";

export interface BriefDeps {
  db: Database;
  loadProjects: () => Promise<Project[]>;
  overview: (days?: number) => Promise<{ days: string[]; projects: OverviewProjectLike[] }>;
  getAccount: (accountId: string) => AccountRow | null | undefined;
  metrika?: Pick<MetrikaService, "listCounters" | "listGoals">;
  now?: () => number;
}

export function selectAuthoritativePassportProject(
  linkedProjects: Project[],
): Project | undefined {
  return (
    linkedProjects.find((p) => p.pipeline?.profile !== undefined) ??
    linkedProjects.find((p) => p.pipeline !== undefined)
  );
}

export async function buildClientBrief(
  deps: BriefDeps,
  input: { clientId: string; days?: number },
): Promise<ClientBrief> {
  const nowMs = (deps.now ?? (() => Date.now()))();
  const client = getClient(deps.db, input.clientId);
  if (!client) {
    throw new Error(`clientNotFound: ${input.clientId}`);
  }

  const linkedIds = listClientProjects(deps.db, client.id).map((l) => l.projectId);
  const allProjects = await deps.loadProjects();
  const byId = new Map(allProjects.map((p) => [p.id, p]));
  const linkedProjects = linkedIds
    .map((id) => byId.get(id))
    .filter((p): p is Project => p !== undefined);

  const sites = [...new Set(linkedProjects.map((p) => p.site).filter(Boolean))];

  // Passport priority: first linked pipeline project with a profile -> client.profile -> none
  let passport: ClientBrief["passport"] = {
    source: "none",
    profile: null,
    completeness: null,
  };
  const projectWithProfile = selectAuthoritativePassportProject(linkedProjects);
  if (projectWithProfile?.pipeline?.profile) {
    const profile = projectWithProfile.pipeline.profile;
    passport = {
      source: "project",
      projectId: projectWithProfile.id,
      profile,
      completeness: passportCompleteness(profile),
    };
  } else if (client.profile) {
    passport = {
      source: "client",
      profile: client.profile,
      completeness: passportCompleteness(client.profile),
    };
  }

  // Connections
  const directAcc = client.directAccountId ? deps.getAccount(client.directAccountId) : null;
  const directPub = directAcc ? publicAccount(directAcc) : null;
  const direct: ClientBrief["connections"]["direct"] = directPub
    ? {
        accountId: directPub.id,
        login: directPub.login,
        source: directPub.source,
        isAgency: directPub.isAgency,
        ...(client.directClientLogin ? { clientLogin: client.directClientLogin } : {}),
        ...(client.campaignIds && client.campaignIds.length > 0
          ? { campaignFilter: client.campaignIds }
          : {}),
        ...(client.campaignNameContains
          ? { campaignNameContains: client.campaignNameContains }
          : {}),
      }
    : null;

  let metrika: ClientBrief["connections"]["metrika"] = null;
  if (client.metrikaAccountId && client.metrikaCounterId) {
    const metrikaAcc = deps.getAccount(client.metrikaAccountId);
    const metrikaPub = metrikaAcc ? publicAccount(metrikaAcc) : null;
    if (metrikaPub) {
      let counterName: string | undefined;
      let goals: Array<{ id: number; name: string }> = [];
      let error: string | undefined;
      if (deps.metrika) {
        try {
          const [counters, rawGoals] = await Promise.all([
            deps.metrika.listCounters(metrikaPub.id),
            deps.metrika.listGoals(metrikaPub.id, client.metrikaCounterId),
          ]);
          counterName = counters.find((c) => c.id === client.metrikaCounterId)?.name;
          goals = rawGoals.map((g) => ({ id: g.id, name: g.name }));
        } catch (err) {
          error = mapMetrikaError(err).code;
        }
      }
      metrika = {
        accountId: metrikaPub.id,
        login: metrikaPub.login,
        counterId: client.metrikaCounterId,
        ...(counterName ? { counterName } : {}),
        goals,
        ...(error ? { error } : {}),
      };
    }
  }

  // Automations
  const ov = await deps.overview(7);
  const ovById = new Map(ov.projects.map((p) => [p.projectId, p]));
  const automations: ClientBrief["automations"] = linkedProjects.map((p) => {
    const ovP = ovById.get(p.id);
    return {
      projectId: p.id,
      title: p.title,
      enabled: p.enabled,
      jobs: (ovP?.jobs ?? []).map((j) => ({
        id: j.jobId,
        title: j.title,
        enabled: j.enabled,
        ...(j.lastRun ? { lastStatus: j.lastRun.status, lastDay: j.lastRun.day } : {}),
      })),
    };
  });

  // Recent work
  const days = input.days ?? 30;
  const { from, to } = defaultRange(days, nowMs);
  const changelog = getClientChangelog(deps.db, {
    clientId: client.id,
    since: from,
    until: to,
    limit: 50,
    directTargets: resolveProjectDirectTargets(deps.db, client.id, allProjects),
  });

  // Hypotheses
  const allHypotheses = listHypotheses(deps.db, { clientId: client.id });
  const active = allHypotheses.filter((h) => h.status === "testing");
  const closed = allHypotheses
    .filter((h) => h.status !== "testing")
    .sort((a, b) => (b.closedAt ?? b.updatedAt).localeCompare(a.closedAt ?? a.updatedAt))
    .slice(0, 10);

  return {
    schemaVersion: 1,
    generatedAt: new Date(nowMs).toISOString(),
    client: {
      id: client.id,
      title: client.name,
      status: client.status,
      sites,
      ...(client.monthlyBudget !== undefined ? { monthlyBudget: client.monthlyBudget } : {}),
      ...(client.targetCpa !== undefined ? { targetCpa: client.targetCpa } : {}),
      contacts: client.contacts ?? "",
      agreements: client.agreements ?? "",
      links: client.links,
      notes: client.notes ?? "",
    },
    passport,
    connections: {
      direct,
      metrika,
    },
    automations,
    recentWork: {
      from,
      to,
      summary: changelog.summary,
      entries: changelog.items,
    },
    hypotheses: {
      active,
      closed,
    },
  };
}
