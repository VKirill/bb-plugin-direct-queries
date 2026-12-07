import { useCallback, useEffect, useState } from "react";
import type { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server.ts";
import type { clientsRpcContract } from "../contract.ts";
import type { useStrings } from "../../../../i18n.ts";
import type { ClientRecord } from "../models/client.ts";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { OverviewTab } from "./overview-tab.tsx";
import { ChangelogTab } from "../../worklog/ui.ts";
import { HypothesesTab } from "../../hypotheses/ui.ts";
import { AnalyticsConnectionsTab } from "./analytics-connections-tab.tsx";
import { AutomationsTab } from "../../automation/index.ts";

export type ClientCardTab = "overview" | "hypotheses" | "changelog" | "analytics" | "automations";

interface ClientDetail {
  client: ClientRecord;
  projectIds: string[];
  passportProjectId?: string;
}

export function ClientCard({
  clientId,
  t,
  rpc,
  onBack,
}: {
  clientId: string;
  t: ReturnType<typeof useStrings>;
  rpc: ReturnType<typeof useRpc<typeof rpcContract>>;
  onBack: () => void;
}) {
  const [detail, setDetail] = useState<ClientDetail | null | undefined>(undefined);
  const [activeTab, setActiveTab] = useState<ClientCardTab>("overview");
  const [error, setError] = useState("");

  const reload = useCallback(() => {
    (rpc as unknown as ReturnType<typeof useRpc<typeof clientsRpcContract>>)
      .call("clients.get", { clientId })
      .then((res) => setDetail((res as ClientDetail | null) ?? null), (err) => setError(String(err)));
  }, [rpc, clientId]);

  useEffect(reload, [reload]);

  if (detail === undefined && !error) return <Skeleton className="dq-skel" />;

  if (error) {
    return (
      <section className="dq-client-card">
        <Button variant="outline" size="sm" onClick={onBack}>
          {t.backToClients}
        </Button>
        <p className="dq-error">{error}</p>
      </section>
    );
  }

  if (!detail) {
    return (
      <section className="dq-client-card">
        <Button variant="outline" size="sm" onClick={onBack}>
          {t.backToClients}
        </Button>
        <p className="dq-sub">{t.clientNotFound}</p>
      </section>
    );
  }

  const tabs: Array<{ id: ClientCardTab; label: string }> = [
    { id: "overview", label: t.clientTabOverview },
    { id: "hypotheses", label: t.clientTabHypotheses },
    { id: "changelog", label: t.clientTabChangelog },
    { id: "analytics", label: t.clientTabAnalytics },
    { id: "automations", label: t.clientTabAutomations },
  ];

  return (
    <section className="dq-client-card">
      <header className="dq-row-between">
        <div className="dq-row">
          <Button variant="outline" size="sm" onClick={onBack}>
            {t.backToClients}
          </Button>
          <h2>{detail.client.name}</h2>
        </div>
      </header>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as ClientCardTab)}>
        <TabsList className="dq-tabs">
          {tabs.map((item) => (
            <TabsTrigger key={item.id} value={item.id}>
              {item.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="overview">
          <OverviewTab
            client={detail.client}
            projectIds={detail.projectIds}
            passportProjectId={detail.passportProjectId}
            t={t}
            rpc={rpc}
            onSaved={(updated) => setDetail((prev) => (prev ? { ...prev, client: updated } : prev))}
          />
        </TabsContent>
        <TabsContent value="hypotheses">
          <HypothesesTab clientId={detail.client.id} t={t} rpc={rpc} />
        </TabsContent>
        <TabsContent value="changelog">
          <ChangelogTab clientId={detail.client.id} t={t} rpc={rpc} />
        </TabsContent>
        <TabsContent value="analytics">
          <AnalyticsConnectionsTab
            client={detail.client}
            t={t}
            rpc={rpc}
            onSaved={(updated) => setDetail((prev) => (prev ? { ...prev, client: updated } : prev))}
          />
        </TabsContent>
        <TabsContent value="automations">
          <AutomationsTab
            clientId={detail.client.id}
            projectIds={detail.projectIds}
            client={detail.client}
            t={t}
            rpc={rpc}
            onMembershipChange={reload}
          />
        </TabsContent>
      </Tabs>
    </section>
  );
}
