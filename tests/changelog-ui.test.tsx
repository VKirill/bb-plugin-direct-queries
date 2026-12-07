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

import { ChangelogTab } from "../src/modules/worklog/ui/changelog-tab.tsx";
import { strings } from "../i18n.ts";

describe("changelog UI", () => {
  const t = strings();

  afterEach(cleanup);

  beforeEach(() => {
    calls.length = 0;
    for (const k of Object.keys(routes)) delete routes[k];
    routes["changelog.list"] = () => ({
      items: [
        {
          id: "w1",
          stream: "work",
          at: "2026-12-01T10:00:00.000Z",
          actor: "user",
          title: "Собрали минус-слова",
          durationMin: 45,
        },
      ],
      summary: {
        totalItems: 3,
        directCount: 1,
        panelCount: 1,
        workCount: 1,
        totalDurationMin: 45,
      },
    });
    routes["worklog.add"] = (input) => ({
      id: "w2",
      clientId: "c1",
      at: "2026-12-02T10:00:00.000Z",
      author: "user",
      source: "manual",
      category: "optimization",
      summary: (input as { entry: { summary: string } }).entry.summary,
      createdAt: "2026-12-02T10:00:00.000Z",
      updatedAt: "2026-12-02T10:00:00.000Z",
    });
  });

  it("refetches changelog.list with since/until when date range changes and renders summary totals", async () => {
    const rpc = { call: async (m: string, i?: unknown) => { calls.push({ method: m, input: i }); return routes[m]?.(i); } };
    render(createElement(ChangelogTab, { clientId: "c1", t, rpc: rpc as never }));

    await waitFor(() => {
      expect(screen.getByTestId("changelog-summary")).toBeTruthy();
    });

    const summary = screen.getByTestId("changelog-summary");
    expect(summary.textContent).toContain("3");
    expect(summary.textContent).toContain(`45 ${t.changelogMinutesUnit}`);

    fireEvent.change(screen.getByLabelText(t.changelogFrom), {
      target: { value: "2026-12-01" },
    });
    fireEvent.change(screen.getByLabelText(t.changelogTo), {
      target: { value: "2026-12-07" },
    });

    await waitFor(() => {
      const listCalls = calls.filter((c) => c.method === "changelog.list");
      expect(listCalls.some((c) => {
        const inp = c.input as Record<string, unknown>;
        return inp.since === "2026-12-01" && inp.until === "2026-12-07";
      })).toBe(true);
    });
  });

  it("sends durationMin in worklog.add only when filled", async () => {
    const rpc = { call: async (m: string, i?: unknown) => { calls.push({ method: m, input: i }); return routes[m]?.(i); } };
    render(createElement(ChangelogTab, { clientId: "c1", t, rpc: rpc as never }));

    await waitFor(() => {
      expect(screen.getByText(t.changelogAddWork)).toBeTruthy();
    });

    // Submit without durationMin
    fireEvent.click(screen.getByText(t.changelogAddWork));
    fireEvent.change(screen.getByLabelText(t.workSummary), {
      target: { value: "Проверка ставок" },
    });
    fireEvent.click(screen.getByText(t.workSave));

    await waitFor(() => {
      const addCalls = calls.filter((c) => c.method === "worklog.add");
      expect(addCalls.length).toBe(1);
      const entry = (addCalls[0]!.input as { entry: Record<string, unknown> }).entry;
      expect("durationMin" in entry).toBe(false);
    });

    // Submit with durationMin
    fireEvent.click(screen.getByText(t.changelogAddWork));
    fireEvent.change(screen.getByLabelText(t.workSummary), {
      target: { value: "Чистка площадок" },
    });
    fireEvent.change(screen.getByLabelText(t.workDurationMin), {
      target: { value: "30" },
    });
    fireEvent.click(screen.getByText(t.workSave));

    await waitFor(() => {
      const addCalls = calls.filter((c) => c.method === "worklog.add");
      expect(addCalls.length).toBe(2);
      const entry = (addCalls[1]!.input as { entry: Record<string, unknown> }).entry;
      expect(entry.durationMin).toBe(30);
    });
  });
});
