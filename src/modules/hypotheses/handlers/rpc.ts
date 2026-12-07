import type Database from "better-sqlite3";
import type {
  HypothesisCloseStatus,
  HypothesisCreateInput,
  HypothesisStatus,
  HypothesisUpdateInput,
} from "../models/hypothesis.ts";
import type { ManualMetricsInput } from "../models/metrics.ts";
import {
  closeHypothesis,
  createHypothesis,
  getHypothesis,
  listHypotheses,
  updateHypothesis,
} from "../services/hypothesis-service.ts";
import {
  setHypothesisMetrics,
  snapshotHypothesis,
  type DirectMetricsPort,
  type MetrikaMetricsPort,
  type SnapshotSide,
} from "../services/snapshot-service.ts";

type SerialFn = <T>(fn: () => Promise<T> | T) => Promise<T>;

export function createHypothesesRpcHandlers(
  db: Database.Database,
  serial: SerialFn,
  deps: { directMetrics: DirectMetricsPort; metrikaMetrics?: MetrikaMetricsPort },
) {
  return {
    "hypotheses.list": ({
      clientId,
      status,
    }: {
      clientId: string;
      status?: HypothesisStatus;
    }) => serial(() => listHypotheses(db, { clientId, status })),

    "hypotheses.get": ({ id }: { id: string }) =>
      serial(() => getHypothesis(db, id)),

    "hypotheses.save": ({
      id,
      create,
      patch,
      actor,
    }: {
      id?: string;
      create?: HypothesisCreateInput;
      patch?: HypothesisUpdateInput;
      actor?: string;
    }) =>
      serial(() => {
        const opts = actor ? { actor } : undefined;
        if (id && patch) {
          return updateHypothesis(db, id, patch, opts);
        }
        if (create) {
          return createHypothesis(db, create, opts);
        }
        throw new Error("Invalid hypotheses.save payload");
      }),

    "hypotheses.close": ({
      id,
      status,
      conclusion,
      actor,
    }: {
      id: string;
      status: HypothesisCloseStatus;
      conclusion?: string;
      actor?: string;
    }) =>
      serial(() =>
        closeHypothesis(
          db,
          { id, status, conclusion },
          actor ? { actor } : undefined,
        ),
      ),

    "hypotheses.snapshot": ({
      hypothesisId,
      side,
      actor,
    }: {
      hypothesisId: string;
      side: SnapshotSide;
      actor?: string;
    }) =>
      serial(() =>
        snapshotHypothesis(
          db,
          { hypothesisId, side },
          { directMetrics: deps.directMetrics, metrikaMetrics: deps.metrikaMetrics, actor },
        ),
      ),

    "hypotheses.setMetrics": ({
      hypothesisId,
      side,
      metrics,
      actor,
    }: {
      hypothesisId: string;
      side: "before" | "after";
      metrics: ManualMetricsInput;
      actor?: string;
    }) =>
      serial(() =>
        setHypothesisMetrics(
          db,
          { hypothesisId, side, metrics },
          actor ? { actor } : undefined,
        ),
      ),
  };
}
