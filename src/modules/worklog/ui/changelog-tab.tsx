import { useCallback, useEffect, useState } from "react";
import type { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server.ts";
import type { useStrings } from "../../../../i18n.ts";
import type { worklogRpcContract } from "../contract.ts";
import type { ChangelogResult, ChangelogStream } from "../models/changelog.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { WorkEntryDialog, type WorkEntryInitial } from "./work-entry-dialog.tsx";

type StreamFilter = "all" | ChangelogStream;

function streamLabel(stream: ChangelogStream, t: ReturnType<typeof useStrings>): string {
  if (stream === "direct") return t.changelogStreamDirect;
  if (stream === "panel") return t.changelogStreamPanel;
  return t.changelogStreamWork;
}

export function ChangelogTab({
  clientId,
  t,
  rpc,
}: {
  clientId: string;
  t: ReturnType<typeof useStrings>;
  rpc: ReturnType<typeof useRpc<typeof rpcContract>>;
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [stream, setStream] = useState<StreamFilter>("all");
  const [data, setData] = useState<ChangelogResult | undefined>(undefined);
  const [error, setError] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingWork, setEditingWork] = useState<WorkEntryInitial | null>(null);

  const load = useCallback(() => {
    setError("");
    (rpc as unknown as ReturnType<typeof useRpc<typeof worklogRpcContract>>)
      .call("changelog.list", {
        clientId,
        ...(from ? { since: from } : {}),
        ...(to ? { until: to } : {}),
        ...(stream !== "all" ? { streams: [stream] } : {}),
      })
      .then(
        (res) => setData(res as ChangelogResult),
        (err) => setError(String(err)),
      );
  }, [rpc, clientId, from, to, stream]);

  useEffect(load, [load]);

  const streams: Array<{ id: StreamFilter; label: string }> = [
    { id: "all", label: t.changelogAllStreams },
    { id: "direct", label: t.changelogStreamDirect },
    { id: "panel", label: t.changelogStreamPanel },
    { id: "work", label: t.changelogStreamWork },
  ];

  return (
    <section className="dq-changelog-tab">
      <header className="dq-row-between">
        <h3>{t.changelogTitle}</h3>
        <Button type="button" size="sm" onClick={() => setDialogOpen(true)}>
          {t.changelogAddWork}
        </Button>
      </header>

      <div className="dq-row dq-filters">
        <div className="dq-field-inline">
          <Label htmlFor="changelog-from">{t.changelogFrom}</Label>
          <Input
            id="changelog-from"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>

        <div className="dq-field-inline">
          <Label htmlFor="changelog-to">{t.changelogTo}</Label>
          <Input
            id="changelog-to"
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>

        <div className="dq-seg" role="group" aria-label={t.changelogAllStreams}>
          {streams.map((s) => (
            <button
              key={s.id}
              type="button"
              className="dq-seg-item"
              aria-pressed={stream === s.id}
              onClick={() => setStream(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {data ? (
        <div className="dq-summary-bar" data-testid="changelog-summary">
          <span>
            {t.changelogSummaryTotal}: <strong>{data.summary.totalItems}</strong>
          </span>
          <span>
            {t.changelogSummaryDirect}: <strong>{data.summary.directCount}</strong>
          </span>
          <span>
            {t.changelogSummaryPanel}: <strong>{data.summary.panelCount}</strong>
          </span>
          <span>
            {t.changelogSummaryWork}: <strong>{data.summary.workCount}</strong>
          </span>
          <span>
            {t.changelogSummaryMinutes}:{" "}
            <strong>
              {data.summary.totalDurationMin} {t.changelogMinutesUnit}
            </strong>
          </span>
        </div>
      ) : null}

      {error ? <p className="dq-error">{error}</p> : null}

      {data === undefined && !error ? (
        <Skeleton className="dq-skel" />
      ) : data && data.items.length === 0 ? (
        <p className="dq-sub">{t.changelogEmpty}</p>
      ) : data ? (
        <ul className="dq-changelog-list">
          {data.items.map((item) => (
            <li key={item.id} className="dq-changelog-item">
              <div className="dq-row-between">
                <div className="dq-row">
                  <span className={`dq-badge dq-badge-${item.stream}`}>
                    {streamLabel(item.stream, t)}
                  </span>
                  <strong>{item.title}</strong>
                </div>
                <div className="dq-row dq-sub">
                  {item.durationMin !== undefined ? (
                    <span>
                      {item.durationMin} {t.changelogMinutesUnit}
                    </span>
                  ) : null}
                  <span>{item.actor}</span>
                  <span>{item.at.slice(0, 16).replace("T", " ")}</span>
                  {item.stream === "work" && item.id.startsWith("work:") ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-label={`edit-${item.id}`}
                        onClick={() => {
                          setEditingWork({
                            id: item.id.slice("work:".length),
                            category: (item.category ??
                              "optimization") as WorkEntryInitial["category"],
                            summary: item.title,
                            details: item.details,
                            durationMin: item.durationMin,
                          });
                          setDialogOpen(true);
                        }}
                      >
                        ✎
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-label={`delete-${item.id}`}
                        onClick={() => {
                          const workRpc = rpc as unknown as ReturnType<
                            typeof useRpc<typeof worklogRpcContract>
                          >;
                          void workRpc
                            .call("worklog.remove", { id: item.id.slice("work:".length) })
                            .then(() => load(), (err) => setError(String(err)));
                        }}
                      >
                        ×
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
              {item.meta && (item.meta.before !== undefined || item.meta.after !== undefined) ? (
                <p className="dq-sub">
                  {String(item.meta.before ?? "—")} → {String(item.meta.after ?? "—")}
                </p>
              ) : null}
              {item.details ? <p className="dq-sub">{item.details}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}

      {dialogOpen ? (
        <WorkEntryDialog
          clientId={clientId}
          initial={editingWork ?? undefined}
          t={t}
          rpc={rpc}
          onClose={() => {
            setDialogOpen(false);
            setEditingWork(null);
          }}
          onSaved={load}
        />
      ) : null}
    </section>
  );
}
