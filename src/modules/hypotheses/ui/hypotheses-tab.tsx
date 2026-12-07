import { useCallback, useEffect, useState } from "react";
import type { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server.ts";
import type { useStrings } from "../../../../i18n.ts";
import type { hypothesesRpcContract } from "../contract.ts";
import type {
  Hypothesis,
  HypothesisStatus,
} from "../models/hypothesis.ts";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { HypothesisDialog } from "./hypothesis-dialog.tsx";
import { MetricsTable, type MetricKey } from "./metrics-table.tsx";

type StatusFilter = "all" | HypothesisStatus;

function statusLabel(status: HypothesisStatus, t: ReturnType<typeof useStrings>): string {
  if (status === "testing") return t.hypStatusTesting;
  if (status === "worked") return t.hypStatusWorked;
  if (status === "failed") return t.hypStatusFailed;
  return t.hypStatusCancelled;
}

export function HypothesesTab({
  clientId,
  t,
  rpc,
}: {
  clientId: string;
  t: ReturnType<typeof useStrings>;
  rpc: ReturnType<typeof useRpc<typeof rpcContract>>;
}) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [items, setItems] = useState<Hypothesis[] | undefined>(undefined);
  const [error, setError] = useState("");
  const [dialogState, setDialogState] = useState<
    { mode: "create" | "edit" | "close"; hypothesis?: Hypothesis } | undefined
  >(undefined);
  const [snapshottingId, setSnapshottingId] = useState<string | null>(null);

  const load = useCallback(() => {
    setError("");
    (rpc as unknown as ReturnType<typeof useRpc<typeof hypothesesRpcContract>>)
      .call("hypotheses.list", {
        clientId,
        ...(statusFilter !== "all" ? { status: statusFilter } : {}),
      })
      .then(
        (res) => setItems(res as Hypothesis[]),
        (err) => setError(String(err)),
      );
  }, [rpc, clientId, statusFilter]);

  useEffect(load, [load]);

  async function takeSnapshot(hypothesisId: string, side: "before" | "after" | "both") {
    setSnapshottingId(hypothesisId);
    setError("");
    try {
      await (rpc as unknown as ReturnType<typeof useRpc<typeof hypothesesRpcContract>>).call(
        "hypotheses.snapshot",
        { hypothesisId, side },
      );
      load();
    } catch (err) {
      setError(String(err));
    } finally {
      setSnapshottingId(null);
    }
  }

  const filters: Array<{ id: StatusFilter; label: string }> = [
    { id: "all", label: t.hypothesesFilterAll },
    { id: "testing", label: t.hypStatusTesting },
    { id: "worked", label: t.hypStatusWorked },
    { id: "failed", label: t.hypStatusFailed },
    { id: "cancelled", label: t.hypStatusCancelled },
  ];

  const handleManualMetric = async (
    hyp: Hypothesis,
    side: "before" | "after",
    key: MetricKey,
    value: number,
  ) => {
    setError("");
    try {
      await (rpc.call as (method: string, input: unknown) => Promise<unknown>)(
        "hypotheses.setMetrics",
        {
          hypothesisId: hyp.id,
          side,
          metrics: {
            [key]: value,
          },
        },
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className="dq-hypotheses-tab">
      <header className="dq-row-between">
        <h3>{t.hypothesesTitle}</h3>
        <Button type="button" size="sm" onClick={() => setDialogState({ mode: "create" })}>
          {t.hypothesesNew}
        </Button>
      </header>

      <div className="dq-seg" role="group" aria-label={t.hypothesesTitle}>
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            className="dq-seg-item"
            aria-pressed={statusFilter === f.id}
            onClick={() => setStatusFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error ? <p className="dq-error">{error}</p> : null}

      {items === undefined && !error ? (
        <Skeleton className="dq-skel" />
      ) : items && items.length === 0 ? (
        <p className="dq-sub">{t.hypothesesEmpty}</p>
      ) : items ? (
        <div className="dq-hypotheses-list">
          {items.map((hyp) => (
            <article key={hyp.id} className="dq-hypothesis-card">
              <header className="dq-row-between">
                <div className="dq-row">
                  <strong>{hyp.title}</strong>
                  <span className={`dq-badge dq-badge-${hyp.status}`}>
                    {statusLabel(hyp.status, t)}
                  </span>
                </div>
                <div className="dq-row">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={snapshottingId === hyp.id}
                    onClick={() => takeSnapshot(hyp.id, "both")}
                  >
                    {t.hypSnapshotBoth}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setDialogState({ mode: "edit", hypothesis: hyp })}
                  >
                    {t.hypEdit}
                  </Button>
                  {hyp.status === "testing" ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setDialogState({ mode: "close", hypothesis: hyp })}
                    >
                      {t.hypClose}
                    </Button>
                  ) : null}
                </div>
              </header>

              {hyp.idea ? (
                <p className="dq-sub">
                  <strong>{t.hypIdea}:</strong> {hyp.idea}
                </p>
              ) : null}
              {hyp.changeSummary ? (
                <p className="dq-sub">
                  <strong>{t.hypChangeSummary}:</strong> {hyp.changeSummary}
                </p>
              ) : null}
              {hyp.before || hyp.after ? (
                <p className="dq-sub">
                  {hyp.before ? `${t.hypBeforeWindow}: ${hyp.before.from} — ${hyp.before.to}` : ""}
                  {hyp.before && hyp.after ? " · " : ""}
                  {hyp.after ? `${t.hypAfterWindow}: ${hyp.after.from} — ${hyp.after.to}` : ""}
                </p>
              ) : null}

              <MetricsTable
                before={hyp.metricsBefore}
                after={hyp.metricsAfter}
                t={t}
                onManualChange={(side, key, value) => void handleManualMetric(hyp, side, key, value)}
              />

              {hyp.conclusion ? (
                <p className="dq-sub">
                  <strong>{t.hypConclusion}:</strong> {hyp.conclusion}
                </p>
              ) : null}
            </article>
          ))}
        </div>
      ) : null}

      {dialogState ? (
        <HypothesisDialog
          clientId={clientId}
          hypothesis={dialogState.hypothesis}
          mode={dialogState.mode}
          t={t}
          rpc={rpc}
          onClose={() => setDialogState(undefined)}
          onSaved={load}
        />
      ) : null}
    </section>
  );
}
