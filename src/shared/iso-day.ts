const ISO_DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Checks whether `value` is a valid calendar date in `YYYY-MM-DD` format.
 */
export function isIsoDay(value: string): boolean {
  const match = ISO_DAY_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/**
 * Normalizes and validates an ISO day (`YYYY-MM-DD`).
 * Throws an Error with `code = "invalidDay"` if malformed.
 */
export function assertIsoDay(value: string): string {
  const trimmed = value.trim();
  if (!isIsoDay(trimmed)) {
    const err = new Error(`Invalid ISO day: ${value}`) as Error & { code: string };
    err.code = "invalidDay";
    throw err;
  }
  return trimmed;
}
