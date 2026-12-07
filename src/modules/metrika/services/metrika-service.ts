import type Database from "better-sqlite3";
import type { AccountRow } from "../../../../db.ts";
import { maskText } from "../../../../pipeline.ts";
import { getClient } from "../../clients/index.ts";
import type {
  MetrikaCounter,
  MetrikaError,
  MetrikaErrorCode,
  MetrikaGoal,
  MetrikaSummary,
} from "../models/metrika.ts";
import {
  getCachedCounters,
  getCachedGoals,
  getCachedSummary,
  setCachedCounters,
  setCachedGoals,
  setCachedSummary,
  summaryKey,
} from "../repositories/metrika-cache.ts";
import { createMetrikaClient, MetrikaApiError } from "./metrika-client.ts";

export interface MetrikaServiceDeps {
  db: Database.Database;
  getAccount: (id: string) => AccountRow | undefined;
  ensureFresh: (account: AccountRow) => Promise<AccountRow>;
  saveAccount?: (account: AccountRow) => void;
  fetch?: typeof fetch;
  now?: () => number;
}

export class MetrikaServiceError extends Error {
  readonly code: MetrikaErrorCode;

  constructor(code: MetrikaErrorCode, message: string) {
    super(maskText(message));
    this.name = "MetrikaServiceError";
    this.code = code;
  }
}

export function mapMetrikaError(err: unknown): MetrikaError {
  if (err instanceof MetrikaServiceError) {
    return { code: err.code, message: err.message };
  }
  if (err instanceof MetrikaApiError) {
    const codeMap: Record<MetrikaApiError["kind"], MetrikaErrorCode> = {
      scope: "metrikaScope",
      auth: "metrikaAuth",
      notFound: "metrikaNotFound",
      quota: "metrikaQuota",
      http: "metrikaHttp",
    };
    return { code: codeMap[err.kind], message: err.message };
  }
  return {
    code: "metrikaHttp",
    message: maskText(err instanceof Error ? err.message : String(err)).slice(0, 400),
  };
}

export function createMetrikaService(deps: MetrikaServiceDeps) {
  const now = deps.now ?? (() => Date.now());

  async function resolveToken(accountId: string): Promise<string> {
    const account = deps.getAccount(accountId);
    if (!account) {
      throw new MetrikaServiceError("metrikaAuth", `Account ${accountId} not found`);
    }
    if (account.source === "ohmyseo") {
      throw new MetrikaServiceError(
        "metrikaUnsupportedSource",
        "OhMySEO accounts do not support Yandex Metrika",
      );
    }
    const fresh = await deps.ensureFresh(account);
    if (fresh.accessToken !== account.accessToken || fresh.expiresAt !== account.expiresAt) {
      deps.saveAccount?.(fresh);
    }
    return fresh.accessToken;
  }

  async function clientFor(accountId: string) {
    const token = await resolveToken(accountId);
    return createMetrikaClient({ token, fetch: deps.fetch });
  }

  return {
    async listCounters(accountId: string): Promise<MetrikaCounter[]> {
      const ts = now();
      const cached = getCachedCounters(deps.db, accountId, ts);
      if (cached) return cached;

      const client = await clientFor(accountId);
      const counters = await client.counters();
      setCachedCounters(deps.db, accountId, counters, ts);
      return counters;
    },

    async listGoals(accountId: string, counterId: number): Promise<MetrikaGoal[]> {
      const ts = now();
      const cached = getCachedGoals(deps.db, accountId, counterId, ts);
      if (cached) return cached;

      const client = await clientFor(accountId);
      const goals = await client.goals(counterId);
      setCachedGoals(deps.db, accountId, counterId, goals, ts);
      return goals;
    },

    async goalNames(accountId: string, counterId: number): Promise<Record<number, string>> {
      const goals = await this.listGoals(accountId, counterId);
      const map: Record<number, string> = {};
      for (const g of goals) {
        map[g.id] = g.name;
      }
      return map;
    },

    async getSummary({
      accountId,
      counterId,
      from,
      to,
      goalIds,
    }: {
      accountId: string;
      counterId: number;
      from: string;
      to: string;
      goalIds?: number[];
    }): Promise<MetrikaSummary> {
      const resolvedGoalIds =
        goalIds ?? (await this.listGoals(accountId, counterId)).map((g) => g.id);
      const ts = now();
      const key = summaryKey(accountId, counterId, from, to, resolvedGoalIds);
      const cached = getCachedSummary(deps.db, key, ts);
      if (cached) return cached;

      const client = await clientFor(accountId);
      const summary = await client.summary({
        counterId,
        from,
        to,
        goalIds: resolvedGoalIds,
      });
      setCachedSummary(deps.db, key, summary, ts);
      return summary;
    },

    async getClientSummary({
      clientId,
      from,
      to,
    }: {
      clientId: string;
      from: string;
      to: string;
    }): Promise<{ summary: MetrikaSummary } | { error: MetrikaError }> {
      const client = getClient(deps.db, clientId);
      if (!client || !client.metrikaAccountId || !client.metrikaCounterId) {
        return {
          error: {
            code: "metrikaNotBound",
            message: "Client has no Metrika counter bound",
          },
        };
      }
      try {
        const summary = await this.getSummary({
          accountId: client.metrikaAccountId,
          counterId: client.metrikaCounterId,
          from,
          to,
          ...(client.metrikaGoalIds?.length ? { goalIds: client.metrikaGoalIds } : {}),
        });
        return { summary };
      } catch (err) {
        return { error: mapMetrikaError(err) };
      }
    },
  };
}

export type MetrikaService = ReturnType<typeof createMetrikaService>;
