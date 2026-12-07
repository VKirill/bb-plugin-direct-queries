import type Database from "better-sqlite3";
import { maskText } from "../../../../pipeline.ts";
import {
  appendClientAudit,
  getClientDetail,
} from "../../clients/index.ts";

export type DirectBinding = {
  accountId: string;
  clientLogin?: string;
  campaignFilter?: { mode?: "all" | "include" | "exclude"; ids?: number[] };
  campaignNameContains?: string;
};
import type { Hypothesis } from "../models/hypothesis.ts";
import {
  applyManual,
  emptyMetrics,
  NUMERIC_METRIC_KEYS,
  type HypothesisMetrics,
  type ManualMetricsInput,
} from "../models/metrics.ts";
import {
  getHypothesis,
  updateHypothesisRow,
} from "../repositories/hypotheses-repo.ts";

export type DirectTotals = {
  cost: number;
  clicks: number;
  impressions: number;
  conversions: number;
  cpa: number | null;
  ctr: number | null;
};

export type DirectMetricsPort = (params: {
  binding: DirectBinding;
  from: string;
  to: string;
  campaignIds?: number[];
}) => Promise<DirectTotals>;

export type MetrikaBinding = {
  accountId: string;
  counterId: number;
  goalIds?: number[];
};

export type MetrikaTotals = {
  visits: number;
  conversions: number;
  bounceRate: number | null;
};

export type MetrikaMetricsPort = (params: {
  binding: MetrikaBinding;
  from: string;
  to: string;
}) => Promise<MetrikaTotals>;

export type SnapshotDeps = {
  directMetrics: DirectMetricsPort;
  metrikaMetrics?: MetrikaMetricsPort;
  now?: () => Date;
  actor?: string;
};

export type SnapshotSide = "before" | "after" | "both";

function extractManualOverrides(
  existing: HypothesisMetrics | undefined,
): ManualMetricsInput {
  if (!existing || existing.manualFields.length === 0) return {};
  const overrides: ManualMetricsInput = {};
  for (const field of existing.manualFields) {
    if ((NUMERIC_METRIC_KEYS as readonly string[]).includes(field)) {
      const key = field as keyof ManualMetricsInput;
      overrides[key] = existing[key] ?? null;
    }
  }
  return overrides;
}

async function captureSide(
  hypothesis: Hypothesis,
  side: "before" | "after",
  binding: DirectBinding | null,
  metrikaBinding: MetrikaBinding | null,
  deps: SnapshotDeps,
  ts: string,
): Promise<HypothesisMetrics> {
  const window = side === "before" ? hypothesis.before : hypothesis.after;
  if (!window) {
    throw new Error("badPeriod");
  }
  const existing = side === "before" ? hypothesis.metricsBefore : hypothesis.metricsAfter;
  const manualOverrides = extractManualOverrides(existing);

  let auto: HypothesisMetrics = {
    ...emptyMetrics("auto"),
    capturedAt: existing?.capturedAt,
    attemptedAt: ts,
    errors: [],
  };

  if (!binding) {
    auto.errors.push("directBindingMissing");
    if (existing) {
      auto.cost = existing.cost;
      auto.clicks = existing.clicks;
      auto.impressions = existing.impressions;
      auto.conversions = existing.conversions;
      auto.cpa = existing.cpa;
      auto.ctr = existing.ctr;
    }
  } else {
    const campaignIds =
      hypothesis.campaignIds.length > 0
        ? hypothesis.campaignIds
        : binding.campaignFilter?.ids;

    try {
      const totals = await deps.directMetrics({
        binding,
        from: window.from,
        to: window.to,
        campaignIds,
      });
      auto = {
        ...auto,
        cost: totals.cost,
        clicks: totals.clicks,
        impressions: totals.impressions,
        conversions: totals.conversions,
        cpa: totals.cpa,
        ctr: totals.ctr,
        capturedAt: ts,
      };
    } catch (err) {
      auto.errors.push(maskText(err instanceof Error ? err.message : String(err)));
      if (existing) {
        auto.cost = existing.cost;
        auto.clicks = existing.clicks;
        auto.impressions = existing.impressions;
        auto.conversions = existing.conversions;
        auto.cpa = existing.cpa;
        auto.ctr = existing.ctr;
      }
    }
  }

  if (metrikaBinding && deps.metrikaMetrics) {
    try {
      const m = await deps.metrikaMetrics({
        binding: metrikaBinding,
        from: window.from,
        to: window.to,
      });
      auto.visits = m.visits;
      auto.bounceRate = m.bounceRate;
      auto.metrikaConversions = m.conversions;
      auto.capturedAt = ts;
    } catch (err) {
      const code =
        err && typeof err === "object" && "code" in err && typeof err.code === "string"
          ? err.code
          : maskText(err instanceof Error ? err.message : String(err));
      auto.errors.push(code);
      if (existing) {
        auto.visits = existing.visits;
        auto.bounceRate = existing.bounceRate;
        auto.metrikaConversions = existing.metrikaConversions;
      }
    }
  } else if (existing) {
    auto.visits = existing.visits;
    auto.bounceRate = existing.bounceRate;
    auto.metrikaConversions = existing.metrikaConversions;
  }

  return Object.keys(manualOverrides).length > 0
    ? applyManual(auto, manualOverrides, auto.capturedAt ?? existing?.capturedAt ?? ts)
    : auto;
}

export async function snapshotHypothesis(
  db: Database.Database,
  input: { hypothesisId: string; side: SnapshotSide },
  deps: SnapshotDeps,
): Promise<Hypothesis> {
  const existing = getHypothesis(db, input.hypothesisId);
  if (!existing) throw new Error(`Hypothesis not found: ${input.hypothesisId}`);

  const detail = getClientDetail(db, existing.clientId);
  const binding: DirectBinding | null = detail?.client.directAccountId
    ? {
        accountId: detail.client.directAccountId,
        clientLogin: detail.client.directClientLogin,
        ...(detail.client.campaignIds && detail.client.campaignIds.length > 0
          ? { campaignFilter: { mode: "include", ids: detail.client.campaignIds } }
          : {}),
        ...(detail.client.campaignNameContains?.trim()
          ? { campaignNameContains: detail.client.campaignNameContains.trim() }
          : {}),
      }
    : null;
  const metrikaBinding: MetrikaBinding | null =
    detail?.client.metrikaAccountId && detail?.client.metrikaCounterId
      ? {
          accountId: detail.client.metrikaAccountId,
          counterId: detail.client.metrikaCounterId,
          ...(detail.client.metrikaGoalIds?.length
            ? { goalIds: detail.client.metrikaGoalIds }
            : {}),
        }
      : null;
  const ts = (deps.now ? deps.now() : new Date()).toISOString();

  const captureBefore = input.side === "before" || (input.side === "both" && Boolean(existing.before));
  const captureAfter = input.side === "after" || (input.side === "both" && Boolean(existing.after));
  if (!captureBefore && !captureAfter) {
    throw new Error("windowMissing");
  }

  let metricsBefore = existing.metricsBefore;
  let metricsAfter = existing.metricsAfter;

  if (captureBefore) {
    metricsBefore = await captureSide(existing, "before", binding, metrikaBinding, deps, ts);
  }
  if (captureAfter) {
    metricsAfter = await captureSide(existing, "after", binding, metrikaBinding, deps, ts);
  }

  const updated = updateHypothesisRow(db, {
    ...existing,
    metricsBefore,
    metricsAfter,
    updatedAt: ts,
  });

  appendClientAudit(db, {
    clientId: updated.clientId,
    at: ts,
    actor: deps.actor ?? "panel",
    action: "hypothesis.snapshot",
    field:
      input.side === "before"
        ? "metricsBefore"
        : input.side === "after"
          ? "metricsAfter"
          : "metrics",
    note: updated.id,
  });

  return updated;
}

export function setHypothesisMetrics(
  db: Database.Database,
  input: {
    hypothesisId: string;
    side: "before" | "after";
    metrics: ManualMetricsInput;
  },
  opts?: { now?: () => Date; actor?: string },
): Hypothesis {
  const existing = getHypothesis(db, input.hypothesisId);
  if (!existing) throw new Error(`Hypothesis not found: ${input.hypothesisId}`);

  const ts = (opts?.now ? opts.now() : new Date()).toISOString();
  const currentSide =
    input.side === "before" ? existing.metricsBefore : existing.metricsAfter;
  const merged = applyManual(currentSide, input.metrics, ts);

  const updated = updateHypothesisRow(db, {
    ...existing,
    metricsBefore: input.side === "before" ? merged : existing.metricsBefore,
    metricsAfter: input.side === "after" ? merged : existing.metricsAfter,
    updatedAt: ts,
  });

  appendClientAudit(db, {
    clientId: updated.clientId,
    at: ts,
    actor: opts?.actor ?? "panel",
    action: "hypothesis.setMetrics",
    field: input.side === "before" ? "metricsBefore" : "metricsAfter",
    note: updated.id,
  });

  return updated;
}
