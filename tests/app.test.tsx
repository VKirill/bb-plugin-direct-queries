import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { createElement } from "react";

const calls: Array<{ method: string; input: unknown }> = [];
const routes: Record<string, (input: unknown) => unknown> = {};
const realtime: Record<string, () => void> = {};

vi.mock("@get-bb/plugin-sdk/app", () => ({
  experimental_Icon: () => null,
  definePluginApp: (setup: (app: { slots: { navPanel: (d: { component: unknown }) => void } }) => void) => {
    let component: unknown;
    setup({ slots: { navPanel: (d) => (component = d.component) } });
    return { component };
  },
  useRpc: () => ({
    call: async (method: string, input?: unknown) => {
      calls.push({ method, input });
      return routes[method]?.(input);
    },
  }),
  useRealtime: (event: string, fn: () => void) => {
    realtime[event] = fn;
  },
  experimental_usePluginId: () => "direct-queries",
  experimental_copyToClipboard: async () => true,
}));

import { Page } from "../app.tsx";

const days = ["2026-10-29", "2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04"];
const cells = (status: string) => days.map((day) => ({ day, status }));
const fixture = {
  days,
  projects: [
    {
      projectId: "alpha",
      title: "alpha.example",
      site: "alpha.example",
      enabled: true,
      jobs: [
        { jobId: "night-export", title: "Ночная выгрузка", enabled: true, cells: cells("green") },
        { jobId: "library-sync", title: "Синхронизация минусов", enabled: true, cells: cells("empty") },
      ],
    },
  ],
};
fixture.projects[0].jobs[0].cells[6].status = "failed";

beforeEach(() => {
  calls.length = 0;
  for (const key of Object.keys(realtime)) delete realtime[key];
  document.documentElement.lang = "en";
  document.documentElement.removeAttribute("data-pk-lang");
  document.body.innerHTML = "";
  routes.overview = async () => fixture;
  routes["ledger.list"] = async () => [
    {
      projectId: "alpha", jobId: "night-export", day: "2026-11-04", runId: "r1",
      attempt: 1, trigger: "schedule", stageId: "export", status: "failed",
      startedAt: "2026-11-04T00:00:00Z", finishedAt: "2026-11-04T00:05:00Z",
      firstError: "TimeoutError: read",
    },
  ];
  routes.run = async () => ({ runId: "r2", day: "2026-11-03" });
  routes["projects.list"] = async () => [];
  routes["clients.portfolio"] = async () => [];
  routes.history = async () => [];
  routes["accounts.list"] = async () => [];
  routes.historySync = async () => ({ results: [] });
  routes["settings.get"] = async () => ({ morningLine: { enabled: true, hostId: "h", command: "c {file}", hour: 9 }, timeZone: "Europe/Moscow" });
});

afterEach(() => {
  cleanup();
});

describe("app shell & pulse", () => {
  it("renders exactly 4 top-level screen buttons", async () => {
    render(createElement(Page));
    const nav = screen.getByRole("navigation");
    const buttons = nav.querySelectorAll("button");
    expect(buttons).toHaveLength(4);
    expect(Array.from(buttons).map((b) => b.textContent)).toEqual([
      "Clients",
      "Automation pulse",
      "Connections",
      "Settings",
    ]);
  });

  it("shows a failed cell on 04 and its stage error after click", async () => {
    render(createElement(Page));
    fireEvent.click(screen.getByRole("button", { name: "Automation pulse" }));
    const cell = await screen.findByLabelText(/2026-11-04.*failed/);
    fireEvent.click(cell);
    await screen.findByText(/TimeoutError: read/);
    expect(calls.some((c) => c.method === "ledger.list")).toBe(true);
  });

  it("Rerun calls run with projectId and jobId", async () => {
    render(createElement(Page));
    fireEvent.click(screen.getByRole("button", { name: "Automation pulse" }));
    const rerunButtons = await screen.findAllByRole("button", { name: "Rerun" });
    fireEvent.click(rerunButtons[0]);
    await waitFor(() => {
      expect(calls.some((c) => c.method === "run")).toBe(true);
    });
    const runCall = calls.find((c) => c.method === "run");
    expect(runCall?.input).toEqual({ projectId: "alpha", jobId: "night-export" });
  });

  it("shows the Russian heading with lang=ru", async () => {
    document.documentElement.lang = "ru";
    render(createElement(Page));
    expect(await screen.findByRole("heading", { name: "Панель Яндекс Директ" })).toBeTruthy();
  });

  it("empty overview shows a button that opens the Clients tab", async () => {
    routes.overview = async () => ({ days, projects: [] });
    render(createElement(Page));
    fireEvent.click(screen.getByRole("button", { name: "Automation pulse" }));
    const btn = await screen.findByRole("button", { name: "Open clients" });
    fireEvent.click(btn);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Clients" }).getAttribute("aria-pressed")).toBe("true");
    });
  });
});
