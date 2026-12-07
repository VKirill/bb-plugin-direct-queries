import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { createElement } from "react";

const calls: Array<{ method: string; input: unknown }> = [];
const routes: Record<string, (input: unknown) => unknown> = {};

vi.mock("@get-bb/plugin-sdk/app", () => ({
  experimental_Icon: () => null,
  useRpc: () => ({
    call: async (method: string, input?: unknown) => {
      calls.push({ method, input });
      return routes[method]?.(input);
    },
  }),
}));

import { HypothesesTab } from "../src/modules/hypotheses/ui/hypotheses-tab.tsx";
import { strings } from "../i18n.ts";

describe("hypotheses UI", () => {
  const t = strings();

  afterEach(cleanup);

  beforeEach(() => {
    calls.length = 0;
    for (const k of Object.keys(routes)) delete routes[k];
    routes["hypotheses.list"] = () => [
      {
        id: "h1",
        clientId: "c1",
        title: "Минус-слова на РСЯ",
        idea: "Снизить нецелевые клики",
        changeSummary: "Добавили 20 минус-площадок",
        campaignIds: [],
        workLogIds: [],
        changeIds: [],
        before: { from: "2026-11-01", to: "2026-11-15" },
        after: { from: "2026-11-16", to: "2026-11-30" },
        status: "testing",
        conclusion: "",
        metricsBefore: { cost: 10000, clicks: 500, conversions: 10, cpa: 1000 },
        metricsAfter: { cost: 8000, clicks: 450, conversions: 16, cpa: 500 },
        createdAt: "2026-11-01T00:00:00.000Z",
        updatedAt: "2026-11-30T00:00:00.000Z",
      },
    ];
    routes["hypotheses.snapshot"] = (input) => routes["hypotheses.list"]!(input);
    routes["hypotheses.save"] = (input) => ({
      id: "h2",
      ...(input as Record<string, unknown>),
    });
    routes["hypotheses.close"] = (input) => ({
      id: "h1",
      ...(input as Record<string, unknown>),
    });
  });

  it("renders hypothesis card with metrics table and triggers snapshot", async () => {
    const rpc = { call: async (m: string, i?: unknown) => { calls.push({ method: m, input: i }); return routes[m]?.(i); } };
    render(createElement(HypothesesTab, { clientId: "c1", t, rpc: rpc as never }));

    await waitFor(() => {
      expect(screen.getByText("Минус-слова на РСЯ")).toBeTruthy();
    });

    expect(screen.getByDisplayValue("10000")).toBeTruthy();
    expect(screen.getByDisplayValue("8000")).toBeTruthy();

    fireEvent.click(screen.getByText(t.hypSnapshotBoth));
    await waitFor(() => {
      expect(calls.some((c) => c.method === "hypotheses.snapshot")).toBe(true);
    });
  });

  it("creates a new hypothesis via dialog", async () => {
    const rpc = { call: async (m: string, i?: unknown) => { calls.push({ method: m, input: i }); return routes[m]?.(i); } };
    render(createElement(HypothesesTab, { clientId: "c1", t, rpc: rpc as never }));

    await waitFor(() => {
      expect(screen.getByText(t.hypothesesNew)).toBeTruthy();
    });

    fireEvent.click(screen.getByText(t.hypothesesNew));
    fireEvent.change(screen.getByLabelText(t.hypTitleLabel), {
      target: { value: "Новая ставка" },
    });
    fireEvent.click(screen.getByText(t.hypSave));

    await waitFor(() => {
      const saveCalls = calls.filter((c) => c.method === "hypotheses.save");
      expect(saveCalls.length).toBe(1);
    });
  });

  it("rejects malformed campaign IDs before saving and allows blank input to clear scope", async () => {
    const rpc = { call: async (m: string, i?: unknown) => { calls.push({ method: m, input: i }); return routes[m]?.(i); } };
    render(createElement(HypothesesTab, { clientId: "c1", t, rpc: rpc as never }));

    await waitFor(() => {
      expect(screen.getByText(t.hypothesesNew)).toBeTruthy();
    });

    fireEvent.click(screen.getByText(t.hypothesesNew));
    fireEvent.change(screen.getByLabelText(t.hypTitleLabel), {
      target: { value: "Тест кампаний" },
    });
    fireEvent.change(screen.getByLabelText("Campaign IDs"), {
      target: { value: "42;99" },
    });
    fireEvent.click(screen.getByText(t.hypSave));

    await waitFor(() => {
      expect(screen.getByText(/Invalid campaign IDs/)).toBeTruthy();
    });
    expect(calls.filter((c) => c.method === "hypotheses.save").length).toBe(0);

    fireEvent.change(screen.getByLabelText("Campaign IDs"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByText(t.hypSave));

    await waitFor(() => {
      const saveCalls = calls.filter((c) => c.method === "hypotheses.save");
      expect(saveCalls.length).toBe(1);
      expect((saveCalls[0].input as { create: { campaignIds: number[] } }).create.campaignIds).toEqual([]);
    });
  });

  it("rejects half-filled measurement period before saving", async () => {
    const rpc = { call: async (m: string, i?: unknown) => { calls.push({ method: m, input: i }); return routes[m]?.(i); } };
    render(createElement(HypothesesTab, { clientId: "c1", t, rpc: rpc as never }));
    await waitFor(() => {
      expect(screen.getByText(t.hypothesesNew)).toBeTruthy();
    });
    fireEvent.click(screen.getByText(t.hypothesesNew));
    fireEvent.change(screen.getByLabelText(t.hypTitleLabel), {
      target: { value: "Half window test" },
    });
    const beforeFrom = document.getElementById("hyp-before-from") as HTMLInputElement;
    fireEvent.change(beforeFrom, { target: { value: "2026-03-01" } });
    fireEvent.click(screen.getByText(t.hypSave));

    expect(await screen.findByText(/missing end date/i)).toBeTruthy();
    expect(calls.filter((c) => c.method === "hypotheses.save").length).toBe(0);
  });
});
