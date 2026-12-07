// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnalyticsTab } from "../components/analytics.tsx";
import { en } from "../i18n.ts";
import { AutomationsTab } from "../src/modules/automation/ui/automations-tab.tsx";

afterEach(cleanup);

describe("AutomationsTab and locked AnalyticsTab", () => {
  it("passes clientId when saving a new automation from AutomationsTab", async () => {
    const calls: Array<{ method: string; args: unknown }> = [];
    const rpc = {
      call: vi.fn(async (method: string, args: unknown) => {
        calls.push({ method, args });
        if (method === "accounts.list") return [];
        if (method === "projects.save") return { id: "p1" };
        return {};
      }),
    } as unknown as Parameters<typeof AutomationsTab>[0]["rpc"];

    render(<AutomationsTab clientId="client-42" projectIds={[]} t={en} rpc={rpc} />);

    fireEvent.click(screen.getByRole("button", { name: /\+ /i }));
    fireEvent.click(screen.getByRole("button", { name: en.save }));

    await waitFor(() => {
      const saveCall = calls.find((c) => c.method === "projects.save");
      expect(saveCall).toBeDefined();
      expect((saveCall?.args as { clientId?: string }).clientId).toBe("client-42");
    });
  });

  it("locks AnalyticsTab to client binding, hides pickers, preserves clientLogin, and passes campaignIds", async () => {
    const calls: Array<{ method: string; args: unknown }> = [];
    const rpc = {
      call: vi.fn(async (method: string, args: unknown) => {
        calls.push({ method, args });
        if (method === "accounts.list") {
          return [{ id: "acc-1", login: "agency", isAgency: true, expiresAt: 0, source: "yandex" }];
        }
        if (method === "analytics") {
          return {
            period: { from: "2026-04-01", to: "2026-04-07" },
            summary: {
              totals: { cost: 100, clicks: 10, impressions: 100, conversions: 2, cpa: 50, ctr: 10, cpc: 10 },
              byDay: [],
              byCampaign: [],
              byGoal: [],
            },
            recommendations: [],
          };
        }
        return {};
      }),
    } as unknown as Parameters<typeof AnalyticsTab>[0]["rpc"];

    render(
      <AnalyticsTab
        t={en}
        rpc={rpc}
        clientId="client-42"
        defaultAccountId="acc-1"
        defaultClientLogin="sub-login"
        lockToClientBinding
        campaignIds={[101, 202]}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: en.show })).toBeTruthy();
    });

    // Pickers are hidden when locked
    expect(screen.queryAllByRole("combobox")).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: en.show }));

    await waitFor(() => {
      const analyticsCall = calls.find((c) => c.method === "analytics");
      expect(analyticsCall?.args).toMatchObject({
        accountId: "acc-1",
        clientLogin: "sub-login",
        clientId: "client-42",
        campaignIds: [101, 202],
      });
    });
  });

  it("renders existing pipeline and legacy projects with flat clients.list without crashing", async () => {
    const rpc = {
      call: vi.fn(async (method: string) => {
        if (method === "overview") {
          return {
            days: [],
            projects: [
              { projectId: "p-pipe", title: "Pipeline Project", enabled: true, jobs: [{ jobId: "night", title: "Night" }] },
              { projectId: "p-legacy", title: "Legacy Project", enabled: false, jobs: [{ jobId: "sync", title: "Sync" }] },
            ],
          };
        }
        if (method === "projects.list") {
          return [
            { id: "p-pipe", title: "Pipeline Project", enabled: true, pipeline: { accountId: "a1", time: "01:00" } },
            { id: "p-legacy", title: "Legacy Project", enabled: false, hostId: "h1", cwd: "/tmp", jobs: [] },
          ];
        }
        if (method === "clients.list") {
          return [
            { id: "client-42", name: "Current Client" },
            { id: "client-99", name: "Other Client" },
          ];
        }
        if (method === "accounts.list") return [];
        return {};
      }),
    } as unknown as Parameters<typeof AutomationsTab>[0]["rpc"];

    render(<AutomationsTab clientId="client-42" projectIds={["p-pipe", "p-legacy"]} t={en} rpc={rpc} />);

    await waitFor(() => {
      expect(screen.getByText("Pipeline Project")).toBeTruthy();
      expect(screen.getByText("Legacy Project")).toBeTruthy();
    });
    expect(screen.getAllByRole("option", { name: "Other Client" })).toHaveLength(2);
  });

  it("R11: emptyPipeline preserves full client passport including non_target and placement_rules", async () => {
    const { emptyPipeline } = await import("../components/pipeline-form.tsx");
    const seeded = emptyPipeline({
      accountId: "acc-1",
      profile: {
        site: "https://acme.test",
        company: "Acme",
        buyer: "Retail",
        offers: ["Widget"],
        advertising_goal: "Leads",
        boundaries: ["No freebies"],
        non_target: ["wholesale"],
        placement_rules: ["exclude kids apps"],
      },
    });
    expect(seeded.pipeline?.profile?.non_target).toEqual(["wholesale"]);
    expect(seeded.pipeline?.profile?.placement_rules).toEqual(["exclude kids apps"]);
  });
});
