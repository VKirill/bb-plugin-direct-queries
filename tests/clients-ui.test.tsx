import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { createElement } from "react";

const calls: Array<{ method: string; input: unknown }> = [];
const routes: Record<string, (input: unknown) => unknown> = {};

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
  useRealtime: () => {},
  experimental_usePluginId: () => "direct-queries",
  experimental_copyToClipboard: async () => true,
}));

import { Page } from "../app.tsx";
import { ClientsScreen } from "../src/modules/clients/ui/clients-screen.tsx";
import { strings } from "../i18n.ts";

beforeEach(() => {
  calls.length = 0;
  document.documentElement.lang = "en";
  document.documentElement.removeAttribute("data-pk-lang");
  document.body.innerHTML = "";
  routes.overview = async () => ({ days: [], projects: [] });
  routes["clients.portfolio"] = async () => [
    {
      clientId: "c1",
      title: "Acme Corp",
      status: "active",
      direct: { accountId: "a1", login: "agency", source: "yandex", clientLogin: "acme-direct" },
      metrika: { accountId: "a2", counterId: 123456 },
      automation: { projects: 1, enabledProjects: 1, health: "ok" },
      activeHypotheses: 2,
      lastWorkAt: "2026-11-03T10:00:00Z",
    },
  ];
  routes["clients.save"] = async () => ({ id: "c2", name: "Beta LLC" });
});

afterEach(() => {
  cleanup();
});

describe("clients UI", () => {
  it("renders exactly 4 top-level screen buttons in Page", () => {
    render(createElement(Page));
    const nav = screen.getByRole("navigation");
    expect(nav.querySelectorAll("button")).toHaveLength(4);
  });

  it("renders portfolio rows from clients.portfolio", async () => {
    const rpc = {
      call: async (method: string, input?: unknown) => {
        calls.push({ method, input });
        return routes[method]?.(input);
      },
    };
    render(createElement(ClientsScreen, { t: strings(), rpc: rpc as never }));
    await screen.findByText("Acme Corp");
    expect(screen.getByText("Active")).toBeTruthy();
    expect(screen.getByText("agency (acme-direct)")).toBeTruthy();
    expect(screen.getByText("#123456")).toBeTruthy();
    expect(screen.getByText("OK (1/1)")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.getByText("2026-11-03")).toBeTruthy();
  });

  it("creates a client via ClientCreateDialog and reloads portfolio", async () => {
    const rpc = {
      call: async (method: string, input?: unknown) => {
        calls.push({ method, input });
        return routes[method]?.(input);
      },
    };
    render(createElement(ClientsScreen, { t: strings(), rpc: rpc as never }));
    await screen.findByText("Acme Corp");

    fireEvent.click(screen.getByRole("button", { name: "New client" }));
    fireEvent.change(screen.getByLabelText("Client name"), { target: { value: "Beta LLC" } });
    fireEvent.click(screen.getByRole("button", { name: "Create client" }));

    await waitFor(() => {
      expect(calls.some((c) => c.method === "clients.save")).toBe(true);
    });
    const saveCall = calls.find((c) => c.method === "clients.save");
    expect((saveCall?.input as { client: { name: string } }).client.name).toBe("Beta LLC");
    expect(calls.filter((c) => c.method === "clients.portfolio").length).toBeGreaterThanOrEqual(2);
  });
});
