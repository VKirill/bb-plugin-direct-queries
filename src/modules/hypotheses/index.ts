export {
  hypothesisStatusSchema,
  hypothesisCloseStatusSchema,
  windowSchema,
  hypothesisSchema,
  hypothesisCreateInputSchema,
  hypothesisUpdateInputSchema,
  type HypothesisStatus,
  type HypothesisCloseStatus,
  type HypothesisWindow,
  type Hypothesis,
  type HypothesisCreateInput,
  type HypothesisUpdateInput,
} from "./models/hypothesis.ts";

export {
  metricsSourceSchema,
  NUMERIC_METRIC_KEYS,
  metricsSchema,
  emptyMetrics,
  applyManual,
  deltaOf,
  type MetricsSource,
  type NumericMetricKey,
  type HypothesisMetrics,
  type ManualMetricsInput,
  type MetricDelta,
  type MetricsDeltaMap,
} from "./models/metrics.ts";

export { HYPOTHESES_MIGRATIONS } from "./repositories/migrations.ts";

export {
  insertHypothesis,
  getHypothesis as getHypothesisRow,
  updateHypothesisRow,
  listHypotheses as listHypothesisRows,
} from "./repositories/hypotheses-repo.ts";

export {
  createHypothesis,
  updateHypothesis,
  closeHypothesis,
  reopenHypothesis,
  getHypothesis,
  listHypotheses,
  type HypothesisServiceOptions,
} from "./services/hypothesis-service.ts";

export {
  snapshotHypothesis,
  setHypothesisMetrics,
  type DirectTotals,
  type DirectMetricsPort,
  type SnapshotDeps,
  type SnapshotSide,
} from "./services/snapshot-service.ts";

export { hypothesesRpcContract } from "./contract.ts";
export { createHypothesesRpcHandlers } from "./handlers/rpc.ts";
