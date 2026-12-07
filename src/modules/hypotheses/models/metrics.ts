import { z } from "zod";

export const metricsSourceSchema = z.enum(["auto", "manual", "mixed"]);
export type MetricsSource = z.infer<typeof metricsSourceSchema>;

export const NUMERIC_METRIC_KEYS = [
  "cost",
  "clicks",
  "impressions",
  "conversions",
  "cpa",
  "ctr",
  "visits",
  "bounceRate",
  "metrikaConversions",
] as const;

export type NumericMetricKey = (typeof NUMERIC_METRIC_KEYS)[number];

export const metricsSchema = z.object({
  cost: z.number().nullable(),
  clicks: z.number().nullable(),
  impressions: z.number().nullable(),
  conversions: z.number().nullable(),
  cpa: z.number().nullable(),
  ctr: z.number().nullable(),
  visits: z.number().nullable().optional(),
  bounceRate: z.number().nullable().optional(),
  metrikaConversions: z.number().nullable().optional(),
  source: metricsSourceSchema,
  manualFields: z.array(z.string()).default([]),
  capturedAt: z.string().optional(),
  attemptedAt: z.string().optional(),
  errors: z.array(z.string()).default([]),
});

export type HypothesisMetrics = z.infer<typeof metricsSchema>;

export type ManualMetricsInput = Partial<Record<NumericMetricKey, number | null>>;

export type MetricDelta = {
  abs: number | null;
  rel: number | null;
};

export type MetricsDeltaMap = Record<NumericMetricKey, MetricDelta>;

export function emptyMetrics(source: MetricsSource = "manual"): HypothesisMetrics {
  return {
    cost: null,
    clicks: null,
    impressions: null,
    conversions: null,
    cpa: null,
    ctr: null,
    source,
    manualFields: [],
    errors: [],
  };
}

/**
 * Merge manual metric overrides into an auto (or existing) metrics snapshot.
 * Fields listed in `manual` are recorded in `manualFields` and preserved on re-snapshot.
 */
export function applyManual(
  auto: HypothesisMetrics | undefined,
  manual: ManualMetricsInput,
  nowIso?: string,
): HypothesisMetrics {
  const base: HypothesisMetrics = auto
    ? { ...auto, manualFields: [...auto.manualFields], errors: [...auto.errors] }
    : emptyMetrics("manual");

  const manualSet = new Set<string>(base.manualFields);
  for (const key of NUMERIC_METRIC_KEYS) {
    if (Object.prototype.hasOwnProperty.call(manual, key) && manual[key] !== undefined) {
      base[key] = manual[key] ?? null;
      manualSet.add(key);
    }
  }

  const manualFields = Array.from(manualSet);
  const hasAutoBase = Boolean(auto && auto.source !== "manual");
  const source: MetricsSource =
    manualFields.length === 0 ? "auto" : hasAutoBase ? "mixed" : "manual";

  return {
    ...base,
    source,
    manualFields,
    capturedAt: nowIso ?? base.capturedAt,
  };
}

/**
 * Compute absolute and relative delta per metric between `before` and `after`.
 * Returns `null` for `abs`/`rel` when either side is `null`/`undefined`, and `rel: null` on zero base.
 */
export function deltaOf(
  before: HypothesisMetrics | undefined,
  after: HypothesisMetrics | undefined,
): MetricsDeltaMap {
  const out = {} as MetricsDeltaMap;
  for (const key of NUMERIC_METRIC_KEYS) {
    const b = before?.[key] ?? null;
    const a = after?.[key] ?? null;
    if (b === null || a === null) {
      out[key] = { abs: null, rel: null };
      continue;
    }
    const abs = a - b;
    const rel = b === 0 ? null : abs / b;
    out[key] = { abs, rel };
  }
  return out;
}
