import type { Database } from "better-sqlite3";
import { publicAccount, type AccountRow } from "../../../../db.ts";
import { listChanges } from "../../../../history.ts";
import { maskText } from "../../../../pipeline.ts";
import { defaultRange } from "../../../shared/moscow-range.ts";
import { listHypotheses } from "../../hypotheses/index.ts";
import type { ClientStatus } from "../models/client.ts";
import { getClient, listClientProjects, listClients } from "../repositories/clients-repo.ts";

export type AutomationHealth = "ok" | "warn" | "fail" | "none";

export interface OverviewProjectLike {
  projectId: string;
  title: string;
  site: string;
  enabled: boolean;
  jobs: Array<{
    jobId: string;
    title: string;
    enabled: boolean;
    cells: Array<{ day: string; status: string }>;
    lastRun?: {
      runId: string;
      day: string;
      trigger: string;
      status: string;
      finishedAt?: string;
    };
  }>;
}

export interface PortfolioDeps {
  db: Database;
  overview: (days?: number) => Promise<{ days: string[]; projects: OverviewProjectLike[] }>;
  getAccount: (accountId: string) => AccountRow | null | undefined;
}

export interface PortfolioRow {
  clientId: string;
  title: string;
  status: ClientStatus;
  direct: {
    accountId: string;
    login: string;
    source: "yandex" | "ohmyseo";
    clientLogin?: string;
  } | null;
  metrika: {
    accountId: string;
    counterId: number;
  } | null;
  automation: {
    projects: number;
    enabledProjects: number;
    health: AutomationHealth;
  };
  activeHypotheses: number;
  lastWorkAt?: string;
}

export interface ClientSummaryDeps {
  db: Database;
  analyticsFor: (input: {
    accountId: string;
    clientLogin?: string;
    clientId?: string;
    from: string;
    to: string;
  }) => Promise<{
    summary: {
      cost: number;
      clicks: number;
      conversions: number;
      cpa: number | null;
    };
  }>;
  now?: () => number;
}

export type ClientSummaryResult =
  | {
      from: string;
      to: string;
      cost: number;
      clicks: number;
      conversions: number;
      cpa: number | null;
    }
  | { error: string };

function computeHealth(projects: OverviewProjectLike[]): AutomationHealth {
  let hasAmber = false;
  let hasGreen = false;
  for (const project of projects) {
    for (const job of project.jobs) {
      for (const cell of job.cells) {
        if (cell.status === "red") return "fail";
        if (cell.status === "amber") hasAmber = true;
        else if (cell.status === "green") hasGreen = true;
      }
    }
  }
  if (hasAmber) return "warn";
  if (hasGreen) return "ok";
  return "none";
}

function findLastWorkAt(
  db: Database,
  clientId: string,
  directAccountId?: string,
  directClientLogin?: string,
  campaignIds?: number[],
  campaignNameContains?: string,
): string | undefined {
  const candidates: string[] = [];

  const workRow = db
    .prepare(
      `SELECT MAX(at) AS max_at FROM client_work_logs
       WHERE client_id = ? AND deleted_at IS NULL`,
    )
    .get(clientId) as { max_at: string | null } | undefined;
  if (workRow?.max_at) candidates.push(workRow.max_at);

  const auditRow = db
    .prepare(
      `SELECT MAX(at) AS max_at FROM client_audit_log
       WHERE client_id = ? AND actor NOT IN ('system', 'migration') AND action != 'client.migrated'`,
    )
    .get(clientId) as { max_at: string | null } | undefined;
  if (auditRow?.max_at) candidates.push(auditRow.max_at);

  const hasUnresolvedNameFilter = Boolean(campaignNameContains?.trim());
  if (directAccountId && !hasUnresolvedNameFilter) {
    const changes = listChanges(db, {
      accountId: directAccountId,
      clientLogin: directClientLogin ?? null,
      campaignIds,
      limit: 1,
    });
    if (changes[0]?.at) candidates.push(changes[0].at);
  }

  if (candidates.length === 0) return undefined;
  return candidates.sort((a, b) => b.localeCompare(a))[0];
}

export async function buildPortfolio(
  deps: PortfolioDeps,
  opts?: { includeArchived?: boolean },
): Promise<PortfolioRow[]> {
  const includeArchived = opts?.includeArchived ?? false;
  const clients = listClients(deps.db).filter((c) => includeArchived || c.status !== "archived");
  const ov = await deps.overview(7);
  const projectById = new Map(ov.projects.map((p) => [p.projectId, p]));

  return clients.map((client) => {
    const linkedIds = listClientProjects(deps.db, client.id).map((l) => l.projectId);
    const linkedProjects = linkedIds
      .map((id) => projectById.get(id))
      .filter((p): p is OverviewProjectLike => Boolean(p));

    const acc = client.directAccountId ? deps.getAccount(client.directAccountId) : null;
    const pub = acc ? publicAccount(acc) : null;
    const direct = pub
      ? {
          accountId: pub.id,
          login: pub.login,
          source: pub.source,
          ...(client.directClientLogin ? { clientLogin: client.directClientLogin } : {}),
        }
      : null;

    const metrika =
      client.metrikaAccountId && client.metrikaCounterId
        ? { accountId: client.metrikaAccountId, counterId: client.metrikaCounterId }
        : null;

    const activeHypotheses = listHypotheses(deps.db, {
      clientId: client.id,
      status: "testing",
    }).length;
    const lastWorkAt = findLastWorkAt(
      deps.db,
      client.id,
      client.directAccountId,
      client.directClientLogin,
      client.campaignIds,
      client.campaignNameContains,
    );

    return {
      clientId: client.id,
      title: client.name,
      status: client.status,
      direct,
      metrika,
      automation: {
        projects: linkedIds.length,
        enabledProjects: linkedProjects.filter((p) => p.enabled).length,
        health: computeHealth(linkedProjects),
      },
      activeHypotheses,
      ...(lastWorkAt ? { lastWorkAt } : {}),
    };
  });
}

export async function getClientSummary(
  deps: ClientSummaryDeps,
  input: { clientId: string; days?: number },
): Promise<ClientSummaryResult> {
  const client = getClient(deps.db, input.clientId);
  if (!client || !client.directAccountId) {
    return { error: "directBindingMissing" };
  }
  const days = input.days ?? 7;
  const { from, to } = defaultRange(days, (deps.now ?? (() => Date.now()))());
  try {
    const res = await deps.analyticsFor({
      accountId: client.directAccountId,
      clientLogin: client.directClientLogin,
      clientId: client.id,
      from,
      to,
    });
    const totals = (res.summary as { totals?: { cost?: number; clicks?: number; conversions?: number; cpa?: number } }).totals ?? res.summary;
    return {
      from,
      to,
      cost: totals.cost ?? 0,
      clicks: totals.clicks ?? 0,
      conversions: totals.conversions ?? 0,
      cpa: totals.cpa ?? null,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { error: maskText(msg) };
  }
}
