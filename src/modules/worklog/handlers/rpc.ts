import type Database from "better-sqlite3";
import type { z } from "zod";
import type { worklogRpcContract } from "../contract.ts";
import type { ChangelogStream } from "../models/changelog.ts";
import type {
  WorkLogCategory,
  workLogCreateInputSchema,
  workLogUpdateInputSchema,
} from "../models/work-log.ts";
import { listWorkLogs } from "../repositories/work-log-repo.ts";
import {
  getClientChangelog,
  resolveProjectDirectTargets,
  type ChangelogDirectTarget,
} from "../services/changelog-service.ts";
import { addWorkLog, removeWorkLog, updateWorkLog } from "../services/work-log-service.ts";
import { listClientProjects } from "../../clients/index.ts";
import type { Project } from "../../../../model.ts";

type SerialFn = <T>(fn: () => Promise<T> | T) => Promise<T>;
type WorkLogCreateInput = z.infer<typeof workLogCreateInputSchema>;
type WorkLogUpdateInput = z.infer<typeof workLogUpdateInputSchema>;

export function createWorklogRpcHandlers(
  db: Database.Database,
  serial: SerialFn,
  getProjects?: () => Promise<Project[]> | Project[],
) {
  return {
    "worklog.list": ({
      clientId,
      since,
      until,
      category,
      limit,
    }: {
      clientId: string;
      since?: string;
      until?: string;
      category?: WorkLogCategory;
      limit?: number;
    }) => serial(() => listWorkLogs(db, { clientId, since, until, category, limit })),

    "worklog.add": ({
      entry,
      actor,
    }: {
      entry: WorkLogCreateInput;
      actor?: string;
    }) => serial(() => addWorkLog(db, entry, actor ? { actor } : undefined)),

    "worklog.update": ({
      id,
      patch,
      actor,
    }: {
      id: string;
      patch: WorkLogUpdateInput;
      actor?: string;
    }) => serial(() => updateWorkLog(db, id, patch, actor ? { actor } : undefined)),

    "worklog.remove": ({ id, actor }: { id: string; actor?: string }) =>
      serial(() => ({ removed: removeWorkLog(db, id, actor ? { actor } : undefined) })),

    "changelog.list": ({
      clientId,
      since,
      until,
      streams,
      limit,
    }: {
      clientId: string;
      since?: string;
      until?: string;
      streams?: ChangelogStream[];
      limit?: number;
    }) =>
      serial(async () => {
        let directTargets: ChangelogDirectTarget[] | undefined;
        if (getProjects) {
          const projects = await getProjects();
          directTargets = resolveProjectDirectTargets(db, clientId, projects);
        }
        return getClientChangelog(db, { clientId, since, until, streams, limit, directTargets });
      }),
  } satisfies Record<keyof typeof worklogRpcContract, (...args: never[]) => unknown>;
}
