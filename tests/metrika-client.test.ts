import { describe, expect, it, vi } from "vitest";
import { createMetrikaClient, MetrikaApiError } from "../src/modules/metrika/index.ts";

describe("metrika-client", () => {
  it("lists counters via GET with OAuth header", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          counters: [{ id: 101, name: "Main Site", site: "example.ru" }],
        }),
        { status: 200 },
      ),
    );
    const client = createMetrikaClient({
      token: "y0_secret_token_123",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const counters = await client.counters();
    expect(counters).toEqual([{ id: 101, name: "Main Site", site: "example.ru" }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api-metrika.yandex.net/management/v1/counters");
    expect(init.method).toBe("GET");
    expect((init.headers as Record<string, string>).Authorization).toBe("OAuth y0_secret_token_123");
  });

  it("lists goals for a counter via GET", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          goals: [
            { id: 1, name: "Lead", type: "url" },
            { id: 2, name: "Call", type: "action" },
          ],
        }),
        { status: 200 },
      ),
    );
    const client = createMetrikaClient({
      token: "tok",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const goals = await client.goals(101);
    expect(goals).toEqual([
      { id: 1, name: "Lead", type: "url" },
      { id: 2, name: "Call", type: "action" },
    ]);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api-metrika.yandex.net/management/v1/counter/101/goals");
    expect(init.method).toBe("GET");
  });

  it("chunks summary requests so each has at most 20 metrics", async () => {
    const goalIds = Array.from({ length: 25 }, (_, i) => i + 1);
    const fetchMock = vi.fn(async (url: string) => {
      const parsed = new URL(url);
      const metrics = (parsed.searchParams.get("metrics") ?? "").split(",");
      expect(metrics.length).toBeLessThanOrEqual(20);
      if (metrics[0] === "ym:s:visits") {
        // 2 base + 18 goals
        return new Response(
          JSON.stringify({ totals: [1000, 25.5, ...Array(18).fill(2)] }),
          { status: 200 },
        );
      }
      // remaining 7 goals
      return new Response(
        JSON.stringify({ totals: Array(7).fill(3) }),
        { status: 200 },
      );
    });

    const client = createMetrikaClient({
      token: "tok",
      fetch: fetchMock as unknown as typeof fetch,
    });

    const summary = await client.summary({
      counterId: 101,
      from: "2026-01-01",
      to: "2026-01-07",
      goalIds,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const call of fetchMock.mock.calls) {
      const [, init] = call as unknown as [string, RequestInit];
      expect(init.method).toBe("GET");
    }
    expect(summary.visits).toBe(1000);
    expect(summary.bounceRate).toBe(25.5);
    expect(summary.conversions).toBe(18 * 2 + 7 * 3);
    expect(summary.goalReaches[1]).toBe(2);
    expect(summary.goalReaches[25]).toBe(3);
  });

  it("maps HTTP errors to typed MetrikaApiError and never leaks token", async () => {
    const token = "custom-secret-token-xyz";
    const cases: Array<[number, MetrikaApiError["kind"]]> = [
      [403, "scope"],
      [401, "auth"],
      [404, "notFound"],
      [429, "quota"],
      [502, "http"],
    ];

    for (const [status, expectedKind] of cases) {
      const fetchMock = vi.fn(async () =>
        new Response(`Error with ${token} and y0_AgAAAA12345`, { status }),
      );
      const client = createMetrikaClient({
        token,
        fetch: fetchMock as unknown as typeof fetch,
      });

      let caught: unknown;
      try {
        await client.counters();
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(MetrikaApiError);
      const err = caught as MetrikaApiError;
      expect(err.kind).toBe(expectedKind);
      expect(err.status).toBe(status);
      expect(err.message).not.toContain(token);
    }
  });
});
