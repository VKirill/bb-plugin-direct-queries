export {
  workLogCategorySchema,
  workLogSourceSchema,
  workLogSchema,
  workLogCreateInputSchema,
  workLogUpdateInputSchema,
  type WorkLogCategory,
  type WorkLogSource,
  type WorkLogEntry,
  type WorkLogCreateInput,
  type WorkLogUpdateInput,
} from "./models/work-log.ts";

export {
  changelogStreamSchema,
  changelogItemSchema,
  changelogSummarySchema,
  changelogResultSchema,
  type ChangelogStream,
  type ChangelogItem,
  type ChangelogSummary,
  type ChangelogResult,
} from "./models/changelog.ts";

export { WORKLOG_MIGRATIONS } from "./repositories/migrations.ts";

export {
  insertWorkLog,
  getWorkLog,
  updateWorkLogRow,
  softDeleteWorkLog,
  listWorkLogs,
  type WorkLogFilter,
} from "./repositories/work-log-repo.ts";

export {
  addWorkLog,
  updateWorkLog,
  removeWorkLog,
  type WorkLogServiceOptions,
} from "./services/work-log-service.ts";

export {
  getClientChangelog,
  resolveProjectDirectTargets,
  type ChangelogDirectTarget,
  type ChangelogQuery,
} from "./services/changelog-service.ts";

export { worklogRpcContract } from "./contract.ts";

export { createWorklogRpcHandlers } from "./handlers/rpc.ts";
