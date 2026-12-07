import { describe, expect, it } from "vitest";
import { assertIsoDay, isIsoDay } from "../src/shared/iso-day.ts";
import { defaultRange, moscowDayStartIso, moscowRange } from "../src/shared/moscow-range.ts";

describe("iso-day", () => {
  it("validates calendar ISO days", () => {
    expect(isIsoDay("2026-12-07")).toBe(true);
    expect(isIsoDay("2024-02-29")).toBe(true);
    expect(isIsoDay("2026-02-29")).toBe(false);
    expect(isIsoDay("2026-13-01")).toBe(false);
    expect(isIsoDay("2026-12-7")).toBe(false);
    expect(isIsoDay("not-a-day")).toBe(false);
  });

  it("throws invalidDay on malformed day", () => {
    expect(() => assertIsoDay("2026-02-30")).toThrowError(/Invalid ISO day/);
    try {
      assertIsoDay("2026-02-30");
    } catch (err) {
      expect((err as { code?: string }).code).toBe("invalidDay");
    }
  });
});

describe("moscow-range", () => {
  it("resolves UTC boundary for Moscow midnight", () => {
    expect(moscowDayStartIso("2026-12-07")).toBe("2026-12-06T21:00:00.000Z");
  });

  it("resolves a normal multi-day range", () => {
    const r = moscowRange("2026-12-01", "2026-12-07");
    expect(r.from).toBe("2026-12-01");
    expect(r.to).toBe("2026-12-07");
    expect(r.startIso).toBe("2026-11-30T21:00:00.000Z");
    expect(r.endExclusiveIso).toBe("2026-12-07T21:00:00.000Z");
  });

  it("supports single-day range when from === to", () => {
    const r = moscowRange("2026-12-07", "2026-12-07");
    expect(r.startIso).toBe("2026-12-06T21:00:00.000Z");
    expect(r.endExclusiveIso).toBe("2026-12-07T21:00:00.000Z");
    expect(r.endExclusiveMs - r.startMs).toBe(24 * 60 * 60 * 1000);
  });

  it("throws badPeriod when from > to", () => {
    try {
      moscowRange("2026-12-08", "2026-12-07");
      expect.fail("Expected moscowRange to throw");
    } catch (err) {
      expect((err as { code?: string }).code).toBe("badPeriod");
    }
  });

  it("throws invalidDay when range contains malformed day", () => {
    try {
      moscowRange("2026-12-01", "2026-99-01");
      expect.fail("Expected moscowRange to throw");
    } catch (err) {
      expect((err as { code?: string }).code).toBe("invalidDay");
    }
  });

  it("computes defaultRange with injected now near Moscow midnight", () => {
    // 2026-12-06T20:59:59.000Z === 2026-12-06 23:59:59 MSK
    const beforeMidnight = Date.parse("2026-12-06T20:59:59.000Z");
    const rBefore = defaultRange(7, beforeMidnight);
    expect(rBefore.to).toBe("2026-12-06");
    expect(rBefore.from).toBe("2026-11-30");

    // 2026-12-06T21:00:01.000Z === 2026-12-07 00:00:01 MSK
    const afterMidnight = Date.parse("2026-12-06T21:00:01.000Z");
    const rAfter = defaultRange(7, afterMidnight);
    expect(rAfter.to).toBe("2026-12-07");
    expect(rAfter.from).toBe("2026-12-01");
  });
});
