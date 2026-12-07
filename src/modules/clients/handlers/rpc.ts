import type { Database } from "better-sqlite3";
import type { AccountRow } from "../../../../db.ts";
import type { Project } from "../../../../model.ts";
import type { MetrikaService } from "../../metrika/index.ts";
import { listClientAudit } from "../repositories/audit-repo.ts";
import { getClient, getProjectClientId } from "../repositories/clients-repo.ts";
import { buildClientBrief, selectAuthoritativePassportProject } from "../services/brief-service.ts";
import {
  attachProject,
  createClient,
  detachProject,
  getClientDetail,
  listClientsWithProjects,
  removeClient,
  updateClient,
} from "../services/client-service.ts";
import {
  buildPortfolio,
  getClientSummary,
  type OverviewProjectLike,
} from "../services/portfolio-service.ts";
import type { z } from "zod";
import type { clientsRpcContract, clientSaveInputSchema } from "../contract.ts";

type SerialFn = <T>(fn: () => Promise<T> | T) => Promise<T>;
type ClientSaveInput = z.infer<typeof clientSaveInputSchema>;

export interface ClientsRpcDeps {
  overview?: (days?: number) => Promise<{ days: string[]; projects: OverviewProjectLike[] }>;
  getAccount?: (accountId: string) => AccountRow | null | undefined;
  analyticsFor?: (input: {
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
  loadProjects?: () => Promise<Project[]>;
  metrika?: Pick<MetrikaService, "listCounters" | "listGoals">;
  now?: () => number;
}

export function createClientsRpcHandlers(db: Database, serial: SerialFn, deps: ClientsRpcDeps = {}) {
  return {
    "clients.list": (input?: { status?: "active" | "onboarding" | "paused" | "archived" }) =>
      serial(() => listClientsWithProjects(db, input?.status ? { status: input.status } : undefined)),

    "clients.get": ({ clientId }: { clientId: string }) =>
      serial(async () => {
        const detail = getClientDetail(db, clientId);
        if (!detail) return null;
        let passportProjectId: string | undefined;
        if (deps.loadProjects && detail.projectIds.length > 0) {
          const allProjects = await deps.loadProjects();
          const byId = new Map(allProjects.map((p) => [p.id, p]));
          const linked = detail.projectIds
            .map((id) => byId.get(id))
            .filter((p): p is NonNullable<typeof p> => p !== undefined);
          passportProjectId = selectAuthoritativePassportProject(linked)?.id;
        }
        return { ...detail, passportProjectId };
      }),

    "clients.save": ({
      client,
      actor,
      note,
    }: {
      client: ClientSaveInput;
      actor?: string;
      note?: string;
    }) =>
      serial(() => {
        if (client.id && getClient(db, client.id)) {
          return updateClient(db, client.id, client as Parameters<typeof updateClient>[2], {
            actor,
            note,
          });
        }
        const cleaned = Object.fromEntries(
          Object.entries(client).filter(([, v]) => v !== null),
        ) as Parameters<typeof createClient>[1];
        if (!cleaned.name) {
          throw new Error("Client name is required when creating a client");
        }
        return createClient(db, cleaned, { actor, note });
      }),

    "clients.linkProject": ({
      clientId,
      projectId,
      actor,
    }: {
      clientId: string;
      projectId: string;
      actor?: string;
    }) =>
      serial(async () => {
        if (deps.loadProjects) {
          const projects = await deps.loadProjects();
          if (!projects.some((p) => p.id === projectId)) {
            throw new Error(`Project "${projectId}" not found`);
          }
        }
        return attachProject(db, clientId, projectId, { actor });
      }),

    "clients.unlinkProject": ({ projectId, actor }: { projectId: string; actor?: string }) =>
      serial(() => {
        const clientId = getProjectClientId(db, projectId);
        if (!clientId) return { unlinked: false };
        return {
          unlinked: detachProject(db, clientId, projectId, {
            actor: actor ?? "rpc:clients.unlinkProject",
          }),
        };
      }),

    "clients.audit": ({
      clientId,
      since,
      until,
      limit,
    }: {
      clientId: string;
      since?: string;
      until?: string;
      limit?: number;
    }) => serial(() => listClientAudit(db, { clientId, since, until, limit })),

    "clients.portfolio": (input?: { includeArchived?: boolean }) =>
      serial(() =>
        buildPortfolio(
          {
            db,
            overview: deps.overview ?? (async () => ({ days: [], projects: [] })),
            getAccount: deps.getAccount ?? (() => null),
          },
          input,
        ),
      ),

    "clients.summary": (input: { clientId: string; days?: number }) =>
      serial(() =>
        getClientSummary(
          {
            db,
            analyticsFor:
              deps.analyticsFor ??
              (async () => {
                throw new Error("analyticsUnavailable");
              }),
            now: deps.now,
          },
          input,
        ),
      ),

    "clients.brief": (input: { clientId: string; days?: number }) =>
      serial(() =>
        buildClientBrief(
          {
            db,
            loadProjects: deps.loadProjects ?? (async () => []),
            overview: deps.overview ?? (async () => ({ days: [], projects: [] })),
            getAccount: deps.getAccount ?? (() => null),
            metrika: deps.metrika,
            now: deps.now,
          },
          input,
        ),
      ),
  } satisfies Record<keyof typeof clientsRpcContract, (...args: never[]) => unknown>;
}
