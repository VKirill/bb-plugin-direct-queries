import type { Database } from "better-sqlite3";
import type { AccountRow } from "../../../../db.ts";
import type { DirectClient } from "../../../../direct.ts";
import { maskText } from "../../../../pipeline.ts";
import type { Project } from "../../../../model.ts";
import {
  closeHypothesis,
  createHypothesis,
  hypothesisCloseStatusSchema,
  hypothesisStatusSchema,
  listHypotheses,
  snapshotHypothesis,
  type SnapshotSide,
} from "../../hypotheses/index.ts";
import type { MetrikaService } from "../../metrika/index.ts";
import {
  addWorkLog,
  getClientChangelog,
  resolveProjectDirectTargets,
  workLogCategorySchema,
} from "../../worklog/index.ts";
import { listClients } from "../repositories/clients-repo.ts";
import { buildClientBrief } from "../services/brief-service.ts";
import { listClientsWithProjects } from "../services/client-service.ts";

export interface CliResult {
  exitCode: number;
  stdout?: string;
  stderr?: string;
}

export interface ClientCliDeps {
  db: Database;
  serial: <T>(fn: () => Promise<T> | T) => Promise<T>;
  now?: () => string;
  loadProjects?: () => Promise<Project[]>;
  getAccount?: (accountId: string) => AccountRow | null | undefined;
  directClientFor?: (account: AccountRow, clientLogin?: string) => Promise<DirectClient>;
  metrika?: Pick<MetrikaService, "listCounters" | "listGoals" | "getSummary">;
  overview?: import("../services/brief-service.ts").BriefDeps["overview"];
  directMetrics?: (input: {
    binding: { accountId: string; clientLogin?: string };
    from: string;
    to: string;
    campaignIds?: number[];
  }) => Promise<{
    cost: number;
    clicks: number;
    impressions: number;
    conversions: number;
    cpa: number | null;
    ctr: number | null;
  }>;
  metrikaMetrics?: (input: {
    binding: { accountId: string; counterId: number };
    from: string;
    to: string;
  }) => Promise<{
    visits: number;
    conversions: number;
    bounceRate: number | null;
  }>;
}

function flagValue(argv: string[], name: string): string | undefined {
  const idx = argv.indexOf(name);
  if (idx === -1) return undefined;
  const val = argv[idx + 1];
  if (val === undefined || val.startsWith("--")) return undefined;
  return val;
}

function resolveOrigin(argv: string[]): { source: "cli" | "agent"; actor: string } {
  const agent = flagValue(argv, "--agent");
  if (agent) return { source: "agent", actor: agent };
  return { source: "cli", actor: "cli" };
}

function resolveClient(db: Database, idOrName: string) {
  const all = listClients(db);
  return all.find((c) => c.id === idOrName) ?? all.find((c) => c.name === idOrName) ?? null;
}

function parseDateWindow(raw: string): { from: string; to: string } | null {
  const parts = raw.split("..");
  if (parts.length !== 2) return null;
  const [from, to] = parts;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return null;
  return { from, to };
}

function formatBriefMarkdown(brief: Awaited<ReturnType<typeof buildClientBrief>>): string {
  const lines: string[] = [];
  lines.push(`# ${brief.client.title} (${brief.client.id}) [${brief.client.status}]`);
  if (brief.client.monthlyBudget !== undefined || brief.client.targetCpa !== undefined) {
    lines.push(
      `Budget: ${brief.client.monthlyBudget ?? "—"} | Target CPA: ${brief.client.targetCpa ?? "—"}`,
    );
  }
  if (brief.client.contacts) lines.push(`Contacts: ${brief.client.contacts}`);
  if (brief.client.agreements) lines.push(`Agreements: ${brief.client.agreements}`);
  if (brief.connections.direct) {
    lines.push(
      `Direct: account=${brief.connections.direct.accountId ?? "—"} login=${brief.connections.direct.clientLogin ?? "—"} campaigns=${brief.connections.direct.campaignFilter?.join(",") || (brief.connections.direct.campaignNameContains ? `name~${brief.connections.direct.campaignNameContains}` : "all")}`,
    );
  }
  if (brief.connections.metrika) {
    lines.push(
      `Metrika: account=${brief.connections.metrika.accountId ?? "—"} counter=${brief.connections.metrika.counterId ?? "—"}`,
    );
  }
  if (brief.client.notes) {
    lines.push("", "## Notes", brief.client.notes);
  }
  lines.push("", `## Active Hypotheses (${brief.hypotheses.active.length})`);
  for (const h of brief.hypotheses.active) {
    lines.push(`- ${h.id} [${h.status}] ${h.title}`);
  }
  return lines.join("\n");
}

const CLIENT_USAGE =
  "usage: bb direct-queries client <list|brief|work|hypothesis> ...";

export async function runClientCli(argv: string[], deps: ClientCliDeps): Promise<CliResult> {
  try {
    const sub = argv[0];
    switch (sub) {
      case "list": {
        const includeAll = argv.includes("--all");
        const rows = await deps.serial(() => listClientsWithProjects(deps.db));
        const filtered = includeAll ? rows : rows.filter((c) => c.status !== "archived");
        if (argv.includes("--json")) {
          return { exitCode: 0, stdout: JSON.stringify(filtered) };
        }
        const lines = filtered.map(
          (c) => `${c.id} [${c.status}] ${c.name} (projects: ${c.projectIds.length})`,
        );
        return { exitCode: 0, stdout: lines.join("\n") };
      }

      case "brief": {
        const target = argv[1];
        if (!target || target.startsWith("--")) {
          return {
            exitCode: 1,
            stderr: "usage: bb direct-queries client brief <client> [--days N] [--json]",
          };
        }
        const daysRaw = flagValue(argv, "--days");
        let days: number | undefined;
        if (daysRaw !== undefined) {
          days = Number(daysRaw);
          if (!Number.isInteger(days) || days <= 0) {
            return {
              exitCode: 1,
              stderr: "usage: bb direct-queries client brief <client> [--days N] [--json]",
            };
          }
        }
        const client = resolveClient(deps.db, target);
        if (!client) return { exitCode: 1, stderr: "clientMissing" };
        const run = deps.serial ?? ((fn: () => Promise<unknown>) => fn());
        const brief = (await run(() =>
          buildClientBrief(
            {
              db: deps.db,
              loadProjects: deps.loadProjects ?? (async () => []),
              overview: deps.overview ?? (async () => ({ days: [], projects: [] })),
              getAccount: deps.getAccount ?? (() => null),
              metrika: deps.metrika,
            },
            { clientId: client.id, days },
          ),
        )) as Awaited<ReturnType<typeof buildClientBrief>>;
        if (argv.includes("--json")) {
          return { exitCode: 0, stdout: JSON.stringify(brief) };
        }
        return { exitCode: 0, stdout: formatBriefMarkdown(brief) };
      }

      case "work": {
        const action = argv[1];
        if (action === "add") {
          const usage =
            "usage: bb direct-queries client work add <client> --title T --category C [--minutes N] [--comment X] [--at ISO] [--campaigns id,id] [--agent NAME]";
          const target = argv[2];
          const title = flagValue(argv, "--title");
          const categoryRaw = flagValue(argv, "--category");
          if (!target || target.startsWith("--") || !title || !categoryRaw) {
            return { exitCode: 1, stderr: usage };
          }
          const categoryParsed = workLogCategorySchema.safeParse(categoryRaw);
          if (!categoryParsed.success) {
            return { exitCode: 1, stderr: usage };
          }
          const minutesRaw = flagValue(argv, "--minutes") ?? flagValue(argv, "--duration");
          let durationMin: number | undefined;
          if (minutesRaw !== undefined) {
            durationMin = Number(minutesRaw);
            if (!Number.isInteger(durationMin) || durationMin < 0) {
              return { exitCode: 1, stderr: usage };
            }
          }
          const comment = flagValue(argv, "--comment");
          const at = flagValue(argv, "--at");
          const campaignsRaw = flagValue(argv, "--campaigns");
          const campaignIds = campaignsRaw
            ? campaignsRaw
                .split(",")
                .map((s) => Number(s.trim()))
                .filter((n) => Number.isInteger(n) && n > 0)
            : undefined;
          const origin = resolveOrigin(argv);
          const client = resolveClient(deps.db, target);
          if (!client) return { exitCode: 1, stderr: "clientMissing" };

          const entry = await deps.serial(() =>
            addWorkLog(
              deps.db,
              {
                clientId: client.id,
                summary: title,
                category: categoryParsed.data,
                durationMin,
                details: comment,
                at,
                campaignIds,
                source: origin.source === "agent" ? "agent" : "manual",
                author: origin.actor,
              },
              { actor: origin.actor, now: deps.now ? () => new Date(deps.now!()) : undefined },
            ),
          );
          return { exitCode: 0, stdout: `added work ${entry.id}: ${entry.summary}` };
        }

        if (action === "list") {
          const usage =
            "usage: bb direct-queries client work list <client> [--from D] [--to D] [--json]";
          const target = argv[2];
          if (!target || target.startsWith("--")) {
            return { exitCode: 1, stderr: usage };
          }
          const from = flagValue(argv, "--from");
          const to = flagValue(argv, "--to");
          const client = resolveClient(deps.db, target);
          if (!client) return { exitCode: 1, stderr: "clientMissing" };
          const result = await deps.serial(async () => {
            const projects = deps.loadProjects ? await deps.loadProjects() : [];
            return getClientChangelog(deps.db, {
              clientId: client.id,
              since: from,
              until: to,
              now: deps.now ? () => Date.parse(deps.now!()) : undefined,
              directTargets: resolveProjectDirectTargets(deps.db, client.id, projects),
            });
          });
          if (argv.includes("--json")) {
            return { exitCode: 0, stdout: JSON.stringify(result) };
          }
          const lines = result.items.map(
            (i) =>
              `${i.at} [${i.stream}] ${i.title}${i.durationMin ? ` (${i.durationMin}m)` : ""}`,
          );
          lines.push(`${result.summary.totalItems} entries, ${result.summary.totalDurationMin} min`);
          return { exitCode: 0, stdout: lines.join("\n") };
        }

        return {
          exitCode: 1,
          stderr: "usage: bb direct-queries client work <add|list> ...",
        };
      }

      case "hypothesis": {
        const action = argv[1];
        if (action === "add") {
          const usage =
            "usage: bb direct-queries client hypothesis add <client> --title T [--idea X] [--change X] [--campaigns id,id] [--before D..D] [--after D..D] [--agent NAME]";
          const target = argv[2];
          const title = flagValue(argv, "--title");
          if (!target || target.startsWith("--") || !title) {
            return { exitCode: 1, stderr: usage };
          }
          const idea = flagValue(argv, "--idea");
          const changeSummary = flagValue(argv, "--change");
          const campaignsRaw = flagValue(argv, "--campaigns");
          const campaignIds = campaignsRaw
            ? campaignsRaw
                .split(",")
                .map((s) => Number(s.trim()))
                .filter((n) => Number.isInteger(n) && n > 0)
            : undefined;
          const beforeRaw = flagValue(argv, "--before");
          const afterRaw = flagValue(argv, "--after");
          const beforeWindow = beforeRaw ? parseDateWindow(beforeRaw) : undefined;
          if (beforeRaw && !beforeWindow) return { exitCode: 1, stderr: usage };
          const afterWindow = afterRaw ? parseDateWindow(afterRaw) : undefined;
          if (afterRaw && !afterWindow) return { exitCode: 1, stderr: usage };

          const origin = resolveOrigin(argv);
          const client = resolveClient(deps.db, target);
          if (!client) return { exitCode: 1, stderr: "clientMissing" };

          const h = await deps.serial(() =>
            createHypothesis(
              deps.db,
              {
                clientId: client.id,
                title,
                idea,
                changeSummary,
                campaignIds,
                before: beforeWindow ?? undefined,
                after: afterWindow ?? undefined,
              },
              { actor: origin.actor, now: deps.now ? () => new Date(deps.now!()) : undefined },
            ),
          );
          return { exitCode: 0, stdout: `added hypothesis ${h.id}: ${h.title}` };
        }

        if (action === "list") {
          const usage =
            "usage: bb direct-queries client hypothesis list <client> [--status S] [--json]";
          const target = argv[2];
          if (!target || target.startsWith("--")) {
            return { exitCode: 1, stderr: usage };
          }
          const statusRaw = flagValue(argv, "--status");
          let status: ReturnType<typeof hypothesisStatusSchema.parse> | undefined;
          if (statusRaw !== undefined) {
            const parsed = hypothesisStatusSchema.safeParse(statusRaw);
            if (!parsed.success) return { exitCode: 1, stderr: usage };
            status = parsed.data;
          }
          const client = resolveClient(deps.db, target);
          if (!client) return { exitCode: 1, stderr: "clientMissing" };
          const rows = await deps.serial(() =>
            listHypotheses(deps.db, { clientId: client.id, ...(status ? { status } : {}) }),
          );
          if (argv.includes("--json")) {
            return { exitCode: 0, stdout: JSON.stringify(rows) };
          }
          return {
            exitCode: 0,
            stdout: rows.map((r) => `${r.id} [${r.status}] ${r.title}`).join("\n"),
          };
        }

        if (action === "snapshot") {
          const usage =
            "usage: bb direct-queries client hypothesis snapshot <id> [--side before|after|both]";
          const id = argv[2];
          if (!id || id.startsWith("--")) {
            return { exitCode: 1, stderr: usage };
          }
          const sideRaw = flagValue(argv, "--side") ?? "both";
          if (sideRaw !== "before" && sideRaw !== "after" && sideRaw !== "both") {
            return { exitCode: 1, stderr: usage };
          }
          const origin = resolveOrigin(argv);
          if (!deps.directMetrics) {
            return { exitCode: 1, stderr: "directMetricsUnavailable" };
          }
          const h = await deps.serial(() =>
            snapshotHypothesis(
              deps.db,
              { hypothesisId: id, side: sideRaw as SnapshotSide },
              {
                directMetrics: deps.directMetrics!,
                metrikaMetrics: deps.metrikaMetrics,
                actor: origin.actor,
                now: deps.now ? () => new Date(deps.now!()) : undefined,
              },
            ),
          );
          const errors = [
            ...(sideRaw === "before" || sideRaw === "both" ? (h.metricsBefore?.errors ?? []) : []),
            ...(sideRaw === "after" || sideRaw === "both" ? (h.metricsAfter?.errors ?? []) : []),
          ];
          if (errors.length > 0) {
            return {
              exitCode: 1,
              stderr: `snapshot ${h.id} (${sideRaw}) failed: ${errors.join("; ")}`,
            };
          }
          return { exitCode: 0, stdout: `snapshot ${h.id} (${sideRaw})` };
        }

        if (action === "close") {
          const usage =
            "usage: bb direct-queries client hypothesis close <id> --status worked|failed|cancelled --conclusion X";
          const id = argv[2];
          const statusRaw = flagValue(argv, "--status");
          const conclusion = flagValue(argv, "--conclusion");
          if (!id || id.startsWith("--") || !statusRaw || !conclusion) {
            return { exitCode: 1, stderr: usage };
          }
          const statusParsed = hypothesisCloseStatusSchema.safeParse(statusRaw);
          if (!statusParsed.success) {
            return { exitCode: 1, stderr: usage };
          }
          const origin = resolveOrigin(argv);
          const h = await deps.serial(() =>
            closeHypothesis(
              deps.db,
              { id, status: statusParsed.data, conclusion },
              { actor: origin.actor, now: deps.now ? () => new Date(deps.now!()) : undefined },
            ),
          );
          return { exitCode: 0, stdout: `closed ${h.id} [${h.status}]` };
        }

        return {
          exitCode: 1,
          stderr: "usage: bb direct-queries client hypothesis <add|list|snapshot|close> ...",
        };
      }

      default:
        return { exitCode: 1, stderr: CLIENT_USAGE };
    }
  } catch (e) {
    return { exitCode: 1, stderr: maskText(e instanceof Error ? e.message : "failed") };
  }
}
