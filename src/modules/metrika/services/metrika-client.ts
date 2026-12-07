import { maskText } from "../../../../pipeline.ts";
import type { MetrikaCounter, MetrikaGoal, MetrikaSummary } from "../models/metrika.ts";

export type MetrikaErrorKind = "scope" | "auth" | "notFound" | "quota" | "http";

export class MetrikaApiError extends Error {
  readonly kind: MetrikaErrorKind;
  readonly status: number;

  constructor(kind: MetrikaErrorKind, status: number, message: string) {
    super(maskText(message));
    this.name = "MetrikaApiError";
    this.kind = kind;
    this.status = status;
  }
}

export interface MetrikaClientOptions {
  token: string;
  fetch?: typeof fetch;
  baseUrl?: string;
}

const DEFAULT_BASE_URL = "https://api-metrika.yandex.net";
const MAX_METRICS_PER_REQUEST = 20;

function mapStatusToKind(status: number): MetrikaErrorKind {
  if (status === 403) return "scope";
  if (status === 401) return "auth";
  if (status === 404) return "notFound";
  if (status === 429) return "quota";
  return "http";
}

function redactToken(text: string, token: string): string {
  if (!token) return text;
  return text.split(token).join("[redacted]");
}

export function createMetrikaClient({
  token,
  fetch: fetchFn = globalThis.fetch,
  baseUrl = DEFAULT_BASE_URL,
}: MetrikaClientOptions) {
  const base = baseUrl.replace(/\/+$/, "");

  async function get<T>(path: string): Promise<T> {
    const url = `${base}${path}`;
    const res = await fetchFn(url, {
      method: "GET",
      headers: {
        Authorization: `OAuth ${token}`,
      },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      const detail = redactToken(body || res.statusText || "Request failed", token);
      throw new MetrikaApiError(
        mapStatusToKind(res.status),
        res.status,
        `Metrika API ${res.status}: ${detail}`.slice(0, 400),
      );
    }
    return (await res.json()) as T;
  }

  return {
    async counters(): Promise<MetrikaCounter[]> {
      const data = await get<{
        counters?: Array<{ id: number; name?: string; site?: string }>;
      }>("/management/v1/counters");
      return (data.counters ?? []).map((c) => ({
        id: c.id,
        name: c.name ?? "",
        site: c.site ?? "",
      }));
    },

    async goals(counterId: number): Promise<MetrikaGoal[]> {
      const data = await get<{
        goals?: Array<{ id: number; name?: string; type?: string }>;
      }>(`/management/v1/counter/${counterId}/goals`);
      return (data.goals ?? []).map((g) => ({
        id: g.id,
        name: g.name ?? "",
        type: g.type ?? "",
      }));
    },

    async summary({
      counterId,
      from,
      to,
      goalIds = [],
    }: {
      counterId: number;
      from: string;
      to: string;
      goalIds?: number[];
    }): Promise<MetrikaSummary> {
      const baseMetrics = ["ym:s:visits", "ym:s:bounceRate"];
      const uniqueGoals = [...new Set(goalIds)];
      const firstGoalSliceCount = MAX_METRICS_PER_REQUEST - baseMetrics.length;
      const firstGoals = uniqueGoals.slice(0, firstGoalSliceCount);
      const remainingGoals = uniqueGoals.slice(firstGoalSliceCount);

      const batches: Array<{ metrics: string[]; goals: number[]; hasBase: boolean }> = [
        {
          metrics: [...baseMetrics, ...firstGoals.map((id) => `ym:s:goal${id}reaches`)],
          goals: firstGoals,
          hasBase: true,
        },
      ];

      for (let i = 0; i < remainingGoals.length; i += MAX_METRICS_PER_REQUEST) {
        const chunk = remainingGoals.slice(i, i + MAX_METRICS_PER_REQUEST);
        batches.push({
          metrics: chunk.map((id) => `ym:s:goal${id}reaches`),
          goals: chunk,
          hasBase: false,
        });
      }

      let visits = 0;
      let bounceRate = 0;
      const goalReaches: Record<number, number> = {};

      for (const batch of batches) {
        const params = new URLSearchParams({
          ids: String(counterId),
          date1: from,
          date2: to,
          metrics: batch.metrics.join(","),
          accuracy: "full",
        });
        const data = await get<{ totals?: number[] }>(`/stat/v1/data?${params.toString()}`);
        const totals = data.totals ?? [];
        const offset = batch.hasBase ? baseMetrics.length : 0;
        if (batch.hasBase) {
          visits = Number(totals[0] ?? 0);
          bounceRate = Number(totals[1] ?? 0);
        }
        batch.goals.forEach((goalId, idx) => {
          goalReaches[goalId] = Number(totals[offset + idx] ?? 0);
        });
      }

      const conversions = Object.values(goalReaches).reduce((sum, n) => sum + n, 0);
      return { visits, bounceRate, goalReaches, conversions };
    },
  };
}

export type MetrikaClient = ReturnType<typeof createMetrikaClient>;
