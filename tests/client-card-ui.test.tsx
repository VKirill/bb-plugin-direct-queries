import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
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

import { ClientCard } from "../src/modules/clients/ui/client-card.tsx";
import { strings } from "../i18n.ts";

const baseClient = {
  id: "c1",
  name: "Acme Corp",
  status: "active" as const,
  monthlyBudget: 100000,
  targetCpa: 1500,
  contacts: "Ivan",
  agreements: "Weekly sync",
  links: { site: "https://acme.test" },
  notes: "Initial notes",
  createdAt: "2026-11-01T00:00:00Z",
  updatedAt: "2026-11-01T00:00:00Z",
};

beforeEach(() => {
  calls.length = 0;
  document.documentElement.lang = "ru";
  document.documentElement.removeAttribute("data-pk-lang");
  document.body.innerHTML = "";
  routes["clients.get"] = async () => ({
    client: baseClient,
    projectIds: [],
  });
  routes["clients.save"] = async (input: unknown) => {
    const payload = input as { client: typeof baseClient };
    return { ...baseClient, ...payload.client, updatedAt: "2026-11-02T00:00:00Z" };
  };
});

describe("client card UI", () => {
  it("renders 5 tab triggers with Russian labels", async () => {
    const rpc = {
      call: async (method: string, input?: unknown) => {
        calls.push({ method, input });
        return routes[method]?.(input);
      },
    };
    render(
      createElement(ClientCard, {
        clientId: "c1",
        t: strings(),
        rpc: rpc as never,
        onBack: () => {},
      }),
    );

    await screen.findByText("Acme Corp");
    const tabs = screen.getAllByRole("tab").map((el) => el.textContent);
    expect(tabs).toEqual([
      "Обзор и поднаготная",
      "Гипотезы и результаты",
      "Чейнджлог и работы",
      "Аналитика и подключения",
      "Автоматизации",
    ]);
  });

  it("edits budget, status, contacts, and links and calls clients.save with the right payload", async () => {
    const rpc = {
      call: async (method: string, input?: unknown) => {
        calls.push({ method, input });
        return routes[method]?.(input);
      },
    };
    render(
      createElement(ClientCard, {
        clientId: "c1",
        t: strings(),
        rpc: rpc as never,
        onBack: () => {},
      }),
    );

    await screen.findByText("Acme Corp");

    fireEvent.change(screen.getByLabelText("Статус"), { target: { value: "paused" } });
    fireEvent.change(screen.getByLabelText("Месячный бюджет"), { target: { value: "250000" } });
    fireEvent.change(screen.getByLabelText("Контакты"), { target: { value: "Petr +7999" } });
    fireEvent.change(screen.getByLabelText("CRM"), { target: { value: "https://crm.acme.test" } });

    fireEvent.click(screen.getByRole("button", { name: "Сохранить поднаготную" }));

    await waitFor(() => {
      expect(calls.some((c) => c.method === "clients.save")).toBe(true);
    });
    const saveCall = calls.find((c) => c.method === "clients.save");
    expect(saveCall?.input).toMatchObject({
      client: {
        id: "c1",
        name: "Acme Corp",
        status: "paused",
        monthlyBudget: 250000,
        contacts: "Petr +7999",
        links: {
          site: "https://acme.test",
          crm: "https://crm.acme.test",
        },
      },
      actor: "ui:dossier",
    });
  });

  it("allows a client without projects to edit client.profile", async () => {
    const rpc = {
      call: async (method: string, input?: unknown) => {
        calls.push({ method, input });
        return routes[method]?.(input);
      },
    };
    render(
      createElement(ClientCard, {
        clientId: "c1",
        t: strings(),
        rpc: rpc as never,
        onBack: () => {},
      }),
    );

    await screen.findByText("Acme Corp");

    fireEvent.change(screen.getByLabelText("Компания"), { target: { value: "Acme Industrial" } });
    fireEvent.change(screen.getByLabelText("География"), { target: { value: "Москва и МО" } });
    fireEvent.click(screen.getByRole("button", { name: "Сохранить паспорт" }));

    await waitFor(() => {
      expect(calls.some((c) => c.method === "clients.save")).toBe(true);
    });
    const saveCall = calls.find((c) => c.method === "clients.save");
    expect(saveCall?.input).toMatchObject({
      client: {
        id: "c1",
        profile: {
          company: "Acme Industrial",
          geo: ["Москва и МО"],
        },
      },
      actor: "ui:passport",
    });
  });

  it("saves Direct and Metrika bindings through clients.save and excludes OhMySEO from Metrika", async () => {
    const t = strings();
    const rpc = {
      call: async (method: string, input?: unknown) => {
        calls.push({ method, input });
        return routes[method]?.(input);
      },
    };
    routes["accounts.list"] = () => [
      { id: "acc-ohmy", login: "ohmy-agency", displayName: "OhMySEO", kind: "ohmyseo" },
      { id: "acc-oauth", login: "yandex-oauth", displayName: "Yandex OAuth", kind: "oauth" },
    ];
    routes["metrika.counters"] = () => [{ id: 555111, name: "Acme Site", site: "acme.ru" }];
    render(createElement(ClientCard, { clientId: "c1", t, rpc: rpc as never, onBack: () => {} }));

    await waitFor(() => expect(screen.getByRole("tab", { name: t.clientTabAnalytics })).toBeTruthy());
    fireEvent.mouseDown(screen.getByRole("tab", { name: t.clientTabAnalytics }), { button: 0 });

    await waitFor(() => expect(screen.getByLabelText(t.directAccount)).toBeTruthy());

    const metrikaSelect = screen.getByLabelText(t.metrikaAccount) as HTMLSelectElement;
    const metrikaOptions = Array.from(metrikaSelect.options).map((o) => o.value);
    expect(metrikaOptions).not.toContain("acc-ohmy");
    expect(metrikaOptions).toContain("acc-oauth");

    fireEvent.change(screen.getByLabelText(t.directAccount), { target: { value: "acc-ohmy" } });
    fireEvent.change(screen.getByLabelText(t.directClientLogin), { target: { value: "client-login" } });
    fireEvent.change(metrikaSelect, { target: { value: "acc-oauth" } });

    await waitFor(() => expect(screen.getByRole("option", { name: "Acme Site (555111)" })).toBeTruthy());
    fireEvent.change(screen.getByLabelText(t.metrikaCounter), { target: { value: "555111" } });

    fireEvent.click(screen.getByRole("button", { name: t.saveBindings }));

    await waitFor(() => {
      const saveCall = calls.find((c) => c.method === "clients.save");
      expect(saveCall).toBeTruthy();
      const saved = (saveCall?.input as { client: typeof baseClient & { directAccountId?: string; directClientLogin?: string; metrikaAccountId?: string; metrikaCounterId?: number } }).client;
      expect(saved.directAccountId).toBe("acc-ohmy");
      expect(saved.directClientLogin).toBe("client-login");
      expect(saved.metrikaAccountId).toBe("acc-oauth");
      expect(saved.metrikaCounterId).toBe(555111);
    });
  });

  it("shows metrikaScopeHint when metrika.summary returns metrikaScope", async () => {
    const t = strings();
    const rpc = {
      call: async (method: string, input?: unknown) => {
        calls.push({ method, input });
        return routes[method]?.(input);
      },
    };
    routes["clients.get"] = () => ({
      client: {
        ...baseClient,
        metrikaAccountId: "acc-oauth",
        metrikaCounterId: 555111,
      },
      projectIds: [],
    });
    routes["metrika.summary"] = () => ({ error: { code: "metrikaScope", message: "403 Forbidden" } });
    render(createElement(ClientCard, { clientId: "c1", t, rpc: rpc as never, onBack: () => {} }));

    await waitFor(() => expect(screen.getByRole("tab", { name: t.clientTabAnalytics })).toBeTruthy());
    fireEvent.mouseDown(screen.getByRole("tab", { name: t.clientTabAnalytics }), { button: 0 });

    await waitFor(() => expect(screen.getByText(t.metrikaScopeHint)).toBeTruthy());
  });

  it("shows visits, bounce rate, and conversions on the Metrika card", async () => {
    const t = strings();
    const rpc = {
      call: async (method: string, input?: unknown) => {
        calls.push({ method, input });
        return routes[method]?.(input);
      },
    };
    routes["clients.get"] = () => ({
      client: {
        ...baseClient,
        metrikaAccountId: "acc-oauth",
        metrikaCounterId: 555111,
      },
      projectIds: [],
    });
    routes["metrika.summary"] = () => ({
      summary: { visits: 1234, bounceRate: 24.5, goalReaches: {}, conversions: 42 },
    });
    render(createElement(ClientCard, { clientId: "c1", t, rpc: rpc as never, onBack: () => {} }));

    await waitFor(() => expect(screen.getByRole("tab", { name: t.clientTabAnalytics })).toBeTruthy());
    fireEvent.mouseDown(screen.getByRole("tab", { name: t.clientTabAnalytics }), { button: 0 });

    await waitFor(() => {
      expect(screen.getByText("1234")).toBeTruthy();
      expect(screen.getByText("24.5%")).toBeTruthy();
      expect(screen.getByText("42")).toBeTruthy();
    });
  });

  it("R42: BindingsEditor rejects malformed or partial campaign IDs without clearing saved campaignIds, and accepts blank or valid input", async () => {
    const { BindingsEditor } = await import("../src/modules/clients/ui/bindings-editor.tsx");
    const t = strings();
    const saveCalls: unknown[] = [];
    const rpc = {
      call: async (method: string, input?: unknown) => {
        if (method === "accounts.list") return [{ id: "acc-1", login: "owner" }];
        if (method === "clients.save") {
          saveCalls.push(input);
          return (input as { client: typeof baseClient }).client;
        }
        return {};
      },
    };
    const onSaved = vi.fn();
    render(
      createElement(BindingsEditor, {
        client: { ...baseClient, directAccountId: "acc-1", campaignIds: [42] },
        t,
        rpc: rpc as never,
        onSaved,
      }),
    );

    const input = await screen.findByDisplayValue("42");
    const saveBtn = screen.getByRole("button", { name: t.saveBindings });

    // Malformed: 42;99 -> error, no save
    fireEvent.change(input, { target: { value: "42;99" } });
    fireEvent.click(saveBtn);
    await waitFor(() => expect(screen.getByText(/Invalid campaign IDs/)).toBeTruthy());
    expect(saveCalls).toHaveLength(0);

    // Partial: 42,abc -> error, no save
    fireEvent.change(input, { target: { value: "42,abc" } });
    fireEvent.click(saveBtn);
    await waitFor(() => expect(screen.getByText(/Invalid campaign IDs/)).toBeTruthy());
    expect(saveCalls).toHaveLength(0);

    // Valid: 42, 99 -> saves [42, 99]
    fireEvent.change(input, { target: { value: "42, 99" } });
    fireEvent.click(saveBtn);
    await waitFor(() => expect(saveCalls).toHaveLength(1));
    expect(saveCalls[0]).toEqual({
      client: { id: baseClient.id, campaignIds: [42, 99] },
    });
    expect((saveCalls[0] as { client: { campaignIds: number[] | null } }).client.campaignIds).toEqual([42, 99]);

    // Blank: "" -> clears to null
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.click(saveBtn);
    await waitFor(() => expect(saveCalls).toHaveLength(2));
    expect((saveCalls[1] as { client: { campaignIds: number[] | null } }).client.campaignIds).toBeNull();
  });
});
