import { useCallback, useEffect, useState } from "react";
import type { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server.ts";
import type { clientsRpcContract } from "../contract.ts";
import type { useStrings } from "../../../../i18n.ts";
import type { ClientStatus } from "../models/client.ts";
import type { AutomationHealth, PortfolioRow } from "../services/portfolio-service.ts";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ClientCreateDialog } from "./client-create-dialog.tsx";

function statusLabel(t: ReturnType<typeof useStrings>, status: ClientStatus): string {
  switch (status) {
    case "active":
      return t.statusActive;
    case "onboarding":
      return t.statusOnboarding;
    case "paused":
      return t.statusPaused;
    case "archived":
      return t.statusArchived;
  }
}

function healthLabel(t: ReturnType<typeof useStrings>, health: AutomationHealth): string {
  switch (health) {
    case "ok":
      return t.healthOk;
    case "warn":
      return t.healthWarn;
    case "fail":
      return t.healthFail;
    case "none":
      return t.healthNone;
  }
}

export function ClientsScreen({
  t,
  rpc,
  onSelectClient,
}: {
  t: ReturnType<typeof useStrings>;
  rpc: ReturnType<typeof useRpc<typeof rpcContract>>;
  onSelectClient?: (clientId: string) => void;
}) {
  const [rows, setRows] = useState<PortfolioRow[] | null>(null);
  const [summaries, setSummaries] = useState<
    Record<string, { cost?: number; clicks?: number; conversions?: number; cpa?: number | null }>
  >({});
  const [includeArchived, setIncludeArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const reload = useCallback(() => {
    const typedRpc = rpc as unknown as ReturnType<typeof useRpc<typeof clientsRpcContract>>;
    typedRpc
      .call("clients.portfolio", { includeArchived })
      .then((res) => {
        const list = (res as PortfolioRow[]) ?? [];
        setRows(list);
        for (const r of list) {
          if (!r.direct) continue;
          typedRpc
            .call("clients.summary", { clientId: r.clientId, days: 7 })
            .then((s) => {
              if (s && typeof s === "object" && !("error" in s)) {
                setSummaries((prev) => ({ ...prev, [r.clientId]: s }));
              }
            })
            .catch(() => {});
        }
      }, (err) => setError(String(err)));
  }, [rpc, includeArchived]);

  useEffect(reload, [reload]);

  if (rows === null && !error) return <Skeleton className="dq-skel" />;

  return (
    <section className="dq-clients">
      <div className="dq-row-between">
        <div className="dq-row">
          <Switch
            id="dq-show-archived"
            checked={includeArchived}
            onCheckedChange={setIncludeArchived}
          />
          <Label htmlFor="dq-show-archived">{t.showArchived}</Label>
        </div>
        <Button onClick={() => setCreating(true)}>{t.newClient}</Button>
      </div>

      {error && <p className="dq-error">{error}</p>}

      {creating && (
        <ClientCreateDialog
          t={t}
          rpc={rpc}
          onCreated={reload}
          onClose={() => setCreating(false)}
        />
      )}

      {rows && rows.length === 0 ? (
        <section className="dq-empty">
          <h2>{t.noClientsTitle}</h2>
          <p>{t.noClientsBody}</p>
          <Button onClick={() => setCreating(true)}>{t.newClient}</Button>
        </section>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t.clientName}</TableHead>
              <TableHead>{t.clientStatus}</TableHead>
              <TableHead>{t.directConnection}</TableHead>
              <TableHead>{t.metrikaConnection}</TableHead>
              <TableHead>7d</TableHead>
              <TableHead>{t.automationHealth}</TableHead>
              <TableHead>{t.activeHypotheses}</TableHead>
              <TableHead>{t.lastWork}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(rows ?? []).map((row) => (
              <TableRow
                key={row.clientId}
                className={onSelectClient ? "dq-clickable" : undefined}
                onClick={() => onSelectClient?.(row.clientId)}
              >
                <TableCell>{row.title}</TableCell>
                <TableCell>{statusLabel(t, row.status)}</TableCell>
                <TableCell>
                  {row.direct
                    ? `${row.direct.login}${row.direct.clientLogin ? ` (${row.direct.clientLogin})` : ""}`
                    : "—"}
                </TableCell>
                <TableCell>{row.metrika ? `#${row.metrika.counterId}` : "—"}</TableCell>
                <TableCell>
                  {summaries[row.clientId]
                    ? `${Math.round(summaries[row.clientId].cost ?? 0)} / ${summaries[row.clientId].clicks ?? 0} / ${summaries[row.clientId].conversions ?? 0}`
                    : "—"}
                </TableCell>
                <TableCell>
                  {healthLabel(t, row.automation.health)}
                  {row.automation.projects > 0
                    ? ` (${row.automation.enabledProjects}/${row.automation.projects})`
                    : ""}
                </TableCell>
                <TableCell>{row.activeHypotheses}</TableCell>
                <TableCell>{row.lastWorkAt ? row.lastWorkAt.slice(0, 10) : "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
