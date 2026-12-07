import { addDays, moscowParts } from "../../slots.ts";
import { assertIsoDay } from "./iso-day.ts";

const MOSCOW_OFFSET_MS = 3 * 60 * 60 * 1000;

export interface MoscowDayRange {
  from: string;
  to: string;
  /** Inclusive start of `from` in Moscow time as UTC ISO string. */
  startIso: string;
  /** Exclusive end of `to` (start of `to + 1 day`) in Moscow time as UTC ISO string. */
  endExclusiveIso: string;
  /** Inclusive start of `from` in Moscow time as epoch ms. */
  startMs: number;
  /** Exclusive end of `to` in Moscow time as epoch ms. */
  endExclusiveMs: number;
}

/**
 * Converts a UTC ISO string or epoch ms to its Moscow calendar day (`YYYY-MM-DD`).
 */
export function moscowDay(instant: string | number): string {
  const ms = typeof instant === "number" ? instant : Date.parse(instant);
  return moscowParts(ms).date;
}

/**
 * Converts a Moscow calendar day (`YYYY-MM-DD`) to UTC epoch ms at 00:00:00.000 MSK.
 */
export function moscowDayStartMs(day: string): number {
  const valid = assertIsoDay(day);
  const utcMidnight = Date.parse(`${valid}T00:00:00.000Z`);
  return utcMidnight - MOSCOW_OFFSET_MS;
}

/**
 * Converts a Moscow calendar day (`YYYY-MM-DD`) to UTC ISO string at 00:00:00.000 MSK.
 */
export function moscowDayStartIso(day: string): string {
  return new Date(moscowDayStartMs(day)).toISOString();
}

/**
 * Validates and resolves a Moscow day range `[from, to]` (inclusive).
 * Throws an Error with `code = "badPeriod"` when `from > to`,
 * or `code = "invalidDay"` when either date is malformed.
 */
export function moscowRange(from: string, to: string): MoscowDayRange {
  const validFrom = assertIsoDay(from);
  const validTo = assertIsoDay(to);
  if (validFrom > validTo) {
    const err = new Error(`Invalid period: from (${validFrom}) > to (${validTo})`) as Error & {
      code: string;
    };
    err.code = "badPeriod";
    throw err;
  }
  const startMs = moscowDayStartMs(validFrom);
  const endExclusiveMs = moscowDayStartMs(addDays(validTo, 1));
  return {
    from: validFrom,
    to: validTo,
    startIso: new Date(startMs).toISOString(),
    endExclusiveIso: new Date(endExclusiveMs).toISOString(),
    startMs,
    endExclusiveMs,
  };
}

/**
 * Returns a Moscow day range ending on `now`'s Moscow date, spanning `days` days (default 7).
 */
export function defaultRange(days = 7, now: number = Date.now()): MoscowDayRange {
  const count = Math.max(1, Math.floor(days));
  const today = moscowParts(now).date;
  const from = addDays(today, -(count - 1));
  return moscowRange(from, today);
}
