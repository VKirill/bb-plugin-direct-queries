import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { createElement } from "react";

const calls: Array<{ method: string; input: unknown }> = [];
const routes: Record<string, (input: unknown) => unknown> = {};

const rpcClient = {
  call: async (method: string, input?: unknown) => {
    calls.push({ method, input });
    return routes[method]?.(input);
  },
};

vi.mock("@get-bb/plugin-sdk/app", () => ({
  experimental_Icon: () => null,
  definePluginApp: (setup: (app: { slots: { navPanel: (d: { component: unknown }) => void } }) => void) => {
    let component: unknown;
    setup({ slots: { navPanel: (d) => (component = d.component) } });
    return { component };
  },
  useRpc: () => rpcClient,
  useRealtime: () => undefined,
  experimental_usePluginId: () => "direct-queries",
  experimental_copyToClipboard: async () => true,
}));

import { Page } from "../app.tsx";

beforeEach(() => {
  calls.length = 0;
  document.documentElement.lang = "en";
  document.documentElement.removeAttribute("data-pk-lang");
  document.body.innerHTML = "";
  routes["clients.portfolio"] = async () => [];
  routes.overview = async () => ({ days: [], projects: [] });
  routes["oauth.redirectUri"] = async () => ({ uri: "https://bb.example/oauth/callback" });
  routes["accounts.list"] = async () => [
    {
      id: "acc-yandex",
      login: "agency-login",
      isAgency: true,
      expiresAt: Date.now() + 86_400_000,
      source: "yandex",
    },
    {
      id: "acc-ohmy",
      login: "ohmy-login",
      isAgency: false,
      expiresAt: Date.now() + 86_400_000,
      source: "ohmyseo",
    },
  ];
  routes["clients.list"] = async () => [
    {
      id: "c1",
      name: "Alpha Dental",
      status: "active",
      links: {},
      directAccountId: "acc-yandex",
      directClientLogin: "alpha-direct",
      metrikaAccountId: "acc-yandex",
      metrikaCounterId: 123456,
      createdAt: "2026-10-01T00:00:00Z",
      updatedAt: "2026-10-01T00:00:00Z",
    },
    {
      id: "c2",
      name: "Beta Auto",
      status: "active",
      links: {},
      directAccountId: "acc-ohmy",
      createdAt: "2026-10-01T00:00:00Z",
      updatedAt: "2026-10-01T00:00:00Z",
    },
  ];
  routes["metrika.counters"] = async () => [
    { id: 123456, name: "Alpha Site Counter" },
  ];
  routes.history = async () => [];
  routes.historySync = async () => ({ results: [] });
  routes["secrets.status"] = async () => ({
    decisionKey: true,
    typesafeKey: true,
    xmlstockUser: true,
    xmlstockKey: true,
    googleClientId: true,
    googleClientSecret: true,
    googleRefreshToken: true,
    telegramBotToken: true,
    ohmyseoAuth: false,
  });
  routes["settings.get"] = async () => ({
    morningLine: { enabled: false, hostId: "", command: "", hour: 9 },
    telegram: { enabled: false, chatId: "" },
    timeZone: "Europe/Moscow",
  });
});

describe("connections and settings screens", () => {
  it("lists bound Direct and Metrika clients, shows Direct-only badge for OhMySEO, and keeps manual historySync", async () => {
    document.documentElement.lang = "ru";
    render(createElement(Page));
    fireEvent.click(await screen.findByRole("button", { name: "Подключения" }));

    await screen.findByText(/Alpha Dental \(alpha-direct\)/);
    await screen.findByText(/Alpha Dental \(Alpha Site Counter\)/);
    await screen.findByText(/Beta Auto/);
    expect(screen.getByText("только Директ")).toBeTruthy();

    const syncButton = await screen.findByRole("button", { name: "Обновить из Директа" });
    fireEvent.click(syncButton);
    await waitFor(() => {
      expect(calls.some((c) => c.method === "historySync")).toBe(true);
    });
  });

  it("renders ohmyseoAuth in Settings", async () => {
    render(createElement(Page));
    fireEvent.click(await screen.findByRole("button", { name: "Settings" }));
    await screen.findByText(/OhMySEO auth token/);
    expect(screen.getByText(/OHMY_SEO_MCP_AUTH/)).toBeTruthy();
  });
});
