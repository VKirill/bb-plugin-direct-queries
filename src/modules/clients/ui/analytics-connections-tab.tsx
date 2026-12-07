import type { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server.ts";
import type { ClientRecord } from "../models/client.ts";
import type { useStrings } from "../../../../i18n.ts";
import { BindingsEditor } from "./bindings-editor.tsx";
import { MetrikaCard } from "../../metrika/ui.ts";
import { AnalyticsTab } from "../../../../components/analytics.tsx";

type Strings = ReturnType<typeof useStrings>;
type Rpc = ReturnType<typeof useRpc<typeof rpcContract>>;

export function AnalyticsConnectionsTab({
  client,
  t,
  rpc,
  onSaved,
}: {
  client: ClientRecord;
  t: Strings;
  rpc: Rpc;
  onSaved: (updated: ClientRecord) => void;
}) {
  return (
    <div className="dq-stack">
      <BindingsEditor client={client} t={t} rpc={rpc} onSaved={onSaved} />
      <MetrikaCard client={client} t={t} rpc={rpc} />
      <AnalyticsTab
        t={t}
        rpc={rpc}
        clientId={client.id}
        defaultAccountId={client.directAccountId}
        defaultClientLogin={client.directClientLogin}
        lockToClientBinding
        campaignIds={client.campaignIds}
      />
    </div>
  );
}
