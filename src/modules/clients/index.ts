export {
  clientStatusSchema,
  clientLinksSchema,
  clientSchema,
  clientProjectLinkSchema,
  type ClientStatus,
  type ClientLinks,
  type ClientRecord,
  type ClientProjectLink,
} from "./models/client.ts";

export {
  clientAuditEntrySchema,
  type ClientAuditEntry,
  type ClientAuditFilter,
} from "./models/audit.ts";

export { CLIENT_MIGRATIONS } from "./repositories/migrations.ts";

export {
  upsertClient,
  getClient,
  listClients,
  deleteClient,
  linkProject,
  unlinkProject,
  listClientProjects,
  getProjectClientId,
} from "./repositories/clients-repo.ts";

export { appendClientAudit, listClientAudit } from "./repositories/audit-repo.ts";

export { diffClientFields, recordClientDiff } from "./services/audit-diff.ts";

export {
  createClient,
  updateClient,
  getClientDetail,
  listClientsWithProjects,
  removeClient,
  attachProject,
  detachProject,
  type ServiceOptions,
  type CreateClientInput,
  type UpdateClientPatch,
} from "./services/client-service.ts";

export {
  migrateProjectsToClients,
  type MigrationResult,
} from "./services/migrate-projects.ts";

export {
  clientsRpcContract,
  clientWithProjectsSchema,
  clientDetailSchema,
  clientSaveInputSchema,
} from "./contract.ts";

export {
  briefPassportSchema,
  briefDirectConnectionSchema,
  briefMetrikaConnectionSchema,
  briefAutomationJobSchema,
  briefAutomationProjectSchema,
  clientBriefSchema,
  type ClientBrief,
} from "./models/brief.ts";

export {
  buildPortfolio,
  getClientSummary,
  type AutomationHealth,
  type OverviewProjectLike,
  type PortfolioDeps,
  type PortfolioRow,
  type ClientSummaryDeps,
  type ClientSummaryResult,
} from "./services/portfolio-service.ts";

export { buildClientBrief, type BriefDeps } from "./services/brief-service.ts";

export { createClientsRpcHandlers, type ClientsRpcDeps } from "./handlers/rpc.ts";
export { runClientCli, type ClientCliDeps, type CliResult } from "./handlers/cli.ts";
