import { useCallback, useEffect, useState } from "react";
import { definePluginApp, useRealtime, useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "./server.ts";
import type { Project, Settings } from "./model.ts";
import { strings, useStrings } from "./i18n.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { KeysPanel } from "@/components/keys.tsx";
import { PipelineForm } from "@/components/pipeline-form.tsx";
import { ClientsScreen } from "@/src/modules/clients/ui/clients-screen.tsx";
import { ClientCard } from "@/src/modules/clients/ui/client-card.tsx";
import { ConnectionsScreen } from "@/src/modules/clients/ui/connections-screen.tsx";
import { SettingsScreen } from "@/src/modules/settings/index.ts";
import { PulseScreen, RunPanel, type Overview, type Selected } from "@/src/modules/automation/index.ts";
import "./app.css";

type Tab = "clients" | "pulse" | "accounts" | "settings";

export function Page() {
  const rpc = useRpc<typeof rpcContract>();
  const t = useStrings();
  const [tab, setTab] = useState<Tab>("clients");
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [ov, setOv] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Selected | null>(null);

  const reload = useCallback(() => {
    rpc.call("overview", { days: 7 }).then((d) => setOv(d as Overview), (e) => setError(String(e)));
  }, [rpc]);
  useEffect(reload, [reload]);
  useRealtime("changed", reload);

  const tabLabel: Record<Tab, string> = {
    clients: t.clientsTab,
    pulse: t.pulseTab,
    accounts: t.connectionsTab,
    settings: t.settingsTab,
  };

  return (
    <div className="dq-root">
      <header className="dq-strip">
        <h1>{t.title}</h1>
        <nav className="dq-seg dq-tabs">
          {(["clients", "pulse", "accounts", "settings"] as const).map((k) => (
            <button
              key={k}
              type="button"
              className="dq-seg-item"
              aria-pressed={tab === k}
              onClick={() => {
                setTab(k);
                setSelectedClientId(null);
              }}
            >
              {tabLabel[k]}
            </button>
          ))}
        </nav>
      </header>
      {error && <p className="dq-error">{error}</p>}
      {tab === "clients" &&
        (selectedClientId ? (
          <ClientCard
            clientId={selectedClientId}
            t={t}
            rpc={rpc}
            onBack={() => setSelectedClientId(null)}
          />
        ) : (
          <ClientsScreen t={t} rpc={rpc} onSelectClient={setSelectedClientId} />
        ))}
      {tab === "pulse" && (
        <PulseScreen
          t={t}
          ov={ov}
          onPick={setSelected}
          onRerun={(p, j) => void rpc.call("run", { projectId: p, jobId: j }).then(reload)}
          onOpenClients={() => setTab("clients")}
        />
      )}
      {tab === "accounts" && <ConnectionsScreen t={t} rpc={rpc} />}
      {tab === "settings" && <SettingsScreen t={t} rpc={rpc} />}
      {selected && <RunPanel t={t} rpc={rpc} sel={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

export default definePluginApp((app) => {
  app.slots.navPanel({ id: "direct-queries", title: strings().title, icon: "direct-queries/brand", path: "direct-queries", component: Page });
});
