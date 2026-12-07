import type { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server.ts";
import type { useStrings } from "../../../../i18n.ts";
import type { ClientRecord } from "../models/client.ts";
import { DossierForm } from "./dossier-form.tsx";

export function OverviewTab({
  client,
  projectIds,
  passportProjectId,
  t,
  rpc,
  onSaved,
}: {
  client: ClientRecord;
  projectIds: string[];
  passportProjectId?: string;
  t: ReturnType<typeof useStrings>;
  rpc: ReturnType<typeof useRpc<typeof rpcContract>>;
  onSaved: (updated: ClientRecord) => void;
}) {
  return (
    <DossierForm
      key={client.updatedAt}
      client={client}
      projectIds={projectIds}
      passportProjectId={passportProjectId}
      t={t}
      rpc={rpc}
      onSaved={onSaved}
    />
  );
}
