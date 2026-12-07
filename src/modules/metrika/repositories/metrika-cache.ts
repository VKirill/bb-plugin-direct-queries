import type Database from "better-sqlite3";
import { cacheGet, cacheSet } from "../../../../db.ts";
import type { MetrikaCounter, MetrikaGoal, MetrikaSummary } from "../models/metrika.ts";

export const METRIKA_CACHE_NS = "metrika";
export const COUNTERS_TTL_MS = 6 * 60 * 60 * 1000;
export const SUMMARY_TTL_MS = 30 * 60 * 1000;

export function countersKey(accountId: string): string {
  return `${accountId}:counters`;
}

export function goalsKey(accountId: string, counterId: number): string {
  return `${accountId}:goals:${counterId}`;
}

export function summaryKey(
  accountId: string,
  counterId: number,
  from: string,
  to: string,
  goalIds: number[],
): string {
  const sorted = [...new Set(goalIds)].sort((a, b) => a - b).join(",");
  return `${accountId}:summary:${counterId}:${from}:${to}:${sorted}`;
}

export function getCachedCounters(
  db: Database.Database,
  accountId: string,
  now: number,
): MetrikaCounter[] | undefined {
  return cacheGet<MetrikaCounter[]>(db, METRIKA_CACHE_NS, countersKey(accountId), now);
}

export function setCachedCounters(
  db: Database.Database,
  accountId: string,
  counters: MetrikaCounter[],
  now: number,
): void {
  cacheSet(db, METRIKA_CACHE_NS, countersKey(accountId), counters, now + COUNTERS_TTL_MS);
}

export function getCachedGoals(
  db: Database.Database,
  accountId: string,
  counterId: number,
  now: number,
): MetrikaGoal[] | undefined {
  return cacheGet<MetrikaGoal[]>(db, METRIKA_CACHE_NS, goalsKey(accountId, counterId), now);
}

export function setCachedGoals(
  db: Database.Database,
  accountId: string,
  counterId: number,
  goals: MetrikaGoal[],
  now: number,
): void {
  cacheSet(db, METRIKA_CACHE_NS, goalsKey(accountId, counterId), goals, now + COUNTERS_TTL_MS);
}

export function getCachedSummary(
  db: Database.Database,
  key: string,
  now: number,
): MetrikaSummary | undefined {
  return cacheGet<MetrikaSummary>(db, METRIKA_CACHE_NS, key, now);
}

export function setCachedSummary(
  db: Database.Database,
  key: string,
  summary: MetrikaSummary,
  now: number,
): void {
  cacheSet(db, METRIKA_CACHE_NS, key, summary, now + SUMMARY_TTL_MS);
}
