import { useCallback, useEffect, useState } from "react";
import type { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server.ts";
import type { metrikaRpcContract } from "../contract.ts";
import type { MetrikaError, MetrikaSummary } from "../models/metrika.ts";
import type { ClientRecord } from "../../clients/ui.ts";
import type { useStrings } from "../../../../i18n.ts";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

type Strings = ReturnType<typeof useStrings>;
type Rpc = ReturnType<typeof useRpc<typeof rpcContract>>;

function localDate(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function MetrikaCard({
  client,
  t,
  rpc,
}: {
  client: ClientRecord;
  t: Strings;
  rpc: Rpc;
}) {
  const [days, setDays] = useState<7 | 30>(7);
  const [summary, setSummary] = useState<MetrikaSummary | null>(null);
  const [error, setError] = useState<MetrikaError | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(() => {
    if (!client.metrikaAccountId || !client.metrikaCounterId) return;
    setLoading(true);
    setError(null);
    const now = Date.now();
    const from = localDate(now - (days - 1) * 24 * 60 * 60 * 1000);
    const to = localDate(now);
    (rpc as unknown as ReturnType<typeof useRpc<typeof metrikaRpcContract>>)
      .call("metrika.summary", { clientId: client.id, from, to })
      .then(
        (res) => {
          if (res && "summary" in res) {
            setSummary(res.summary as MetrikaSummary);
          } else if (res && "error" in res) {
            setError(res.error as MetrikaError);
            setSummary(null);
          }
          setLoading(false);
        },
        (err) => {
          setError({ code: "metrikaHttp", message: String(err) });
          setLoading(false);
        },
      );
  }, [rpc, client.id, client.metrikaAccountId, client.metrikaCounterId, days]);

  useEffect(() => {
    load();
  }, [load]);

  if (!client.metrikaAccountId || !client.metrikaCounterId) {
    return (
      <section className="dq-card dq-metrika-card">
        <h3>{t.metrikaConnection}</h3>
        <p className="dq-sub">{t.metrikaNotBound}</p>
      </section>
    );
  }

  return (
    <section className="dq-card dq-metrika-card">
      <div className="dq-row-between">
        <h3>
          {t.metrikaConnection} (#{client.metrikaCounterId})
        </h3>
        <div className="dq-row">
          <Button
            type="button"
            size="sm"
            variant={days === 7 ? "default" : "outline"}
            onClick={() => setDays(7)}
          >
            {t.last7Days}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={days === 30 ? "default" : "outline"}
            onClick={() => setDays(30)}
          >
            30d
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={load} disabled={loading}>
            ↻
          </Button>
        </div>
      </div>

      {loading && !summary && !error && <Skeleton className="dq-skel" />}

      {error && (
        <p className="dq-error" role="alert">
          {error.code === "metrikaScope" ? t.metrikaScopeHint : error.message}
        </p>
      )}

      {summary && (
        <div className="dq-kpis">
          <div className="dq-kpi">
            <span className="dq-sub">{t.metrikaVisits}</span>
            <strong>{summary.visits}</strong>
          </div>
          <div className="dq-kpi">
            <span className="dq-sub">{t.metrikaBounceRate}</span>
            <strong>{summary.bounceRate.toFixed(1)}%</strong>
          </div>
          <div className="dq-kpi">
            <span className="dq-sub">{t.conversions}</span>
            <strong>{summary.conversions}</strong>
          </div>
        </div>
      )}
    </section>
  );
}
