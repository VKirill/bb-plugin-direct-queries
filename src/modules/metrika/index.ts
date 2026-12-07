export {
  metrikaCounterSchema,
  metrikaGoalSchema,
  metrikaSummarySchema,
  metrikaErrorCodeSchema,
  metrikaErrorSchema,
  type MetrikaCounter,
  type MetrikaGoal,
  type MetrikaSummary,
  type MetrikaErrorCode,
  type MetrikaError,
} from "./models/metrika.ts";

export {
  MetrikaApiError,
  createMetrikaClient,
  type MetrikaErrorKind,
  type MetrikaClientOptions,
  type MetrikaClient,
} from "./services/metrika-client.ts";

export {
  METRIKA_CACHE_NS,
  COUNTERS_TTL_MS,
  SUMMARY_TTL_MS,
  countersKey,
  goalsKey,
  summaryKey,
  getCachedCounters,
  setCachedCounters,
  getCachedGoals,
  setCachedGoals,
  getCachedSummary,
  setCachedSummary,
} from "./repositories/metrika-cache.ts";

export {
  MetrikaServiceError,
  mapMetrikaError,
  createMetrikaService,
  type MetrikaServiceDeps,
  type MetrikaService,
} from "./services/metrika-service.ts";

export { metrikaRpcContract } from "./contract.ts";
export { createMetrikaRpcHandlers } from "./handlers/rpc.ts";
