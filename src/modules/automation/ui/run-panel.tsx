import { useEffect, useState } from "react";
import type { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server.ts";
import type { LedgerRow } from "../../../../model.ts";
import type { useStrings } from "../../../../i18n.ts";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableRow, TableCell } from "@/components/ui/table";

export type Cell = { day: string; status: string };
export type OverviewJob = {
  jobId: string;
  title: string;
  enabled: boolean;
  cells: Cell[];
  lastRun?: { runId: string; day: string; trigger: string; status: string; finishedAt?: string };
};
export type OverviewProject = {
  projectId: string;
  title: string;
  site: string;
  enabled: boolean;
  jobs: OverviewJob[];
};
export type Overview = { days: string[]; projects: OverviewProject[] };
export type Selected = { project: OverviewProject; job: OverviewJob; day: string };

export const STATUS_CLASS: Record<string, string> = {
  green: "dq-cell-ok",
  amber: "dq-cell-amber",
  red: "dq-cell-fail",
  grey: "dq-cell-grey",
  empty: "dq-cell-empty",
  running: "dq-cell-run",
};

export const STATUS_GLYPH: Record<string, string> = {
  green: "●",
  amber: "◐",
  red: "●",
  grey: "◌",
  empty: "·",
  running: "…",
};

export function RunPanel({
  t,
  rpc,
  sel,
  onClose,
}: {
  t: ReturnType<typeof useStrings>;
  rpc: ReturnType<typeof useRpc<typeof rpcContract>>;
  sel: Selected;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<LedgerRow[] | null>(null);
  useEffect(() => {
    rpc
      .call("ledger.list", { projectId: sel.project.projectId, day: sel.day, limit: 200 })
      .then((r) =>
        setRows(
          (r as LedgerRow[])
            .filter((x) => x.jobId === sel.job.jobId)
            .sort((a, b) => a.startedAt.localeCompare(b.startedAt)),
        ),
      );
  }, [rpc, sel]);

  return (
    <aside className="dq-drawer">
      <header>
        <h2>
          {sel.project.site} · {sel.job.title} · {sel.day}
        </h2>
        <Button variant="ghost" size="sm" onClick={onClose} aria-label={t.close}>
          ×
        </Button>
      </header>
      {rows === null ? (
        <Skeleton className="dq-skel" />
      ) : (
        <Table>
          <TableBody>
            {rows.map((r, i) => (
              <TableRow key={i}>
                <TableCell>{r.stageId}</TableCell>
                <TableCell>{r.status}</TableCell>
                <TableCell>
                  {r.rowsIn ?? "—"} → {r.rowsOut ?? "—"}
                </TableCell>
                <TableCell>{r.durationSec !== undefined ? `${r.durationSec}s` : ""}</TableCell>
                <TableCell>{r.paid ? Object.values(r.paid).filter(Boolean).join("+") : ""}</TableCell>
                <TableCell>{r.judge ?? ""}</TableCell>
                <TableCell className="dq-err">{r.firstError ?? ""}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </aside>
  );
}
