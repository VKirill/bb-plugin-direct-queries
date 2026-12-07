import { useEffect, useState } from "react";
import type { useStrings } from "../../../../i18n.ts";
import type { HypothesisMetrics } from "../models/metrics.ts";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export type MetricKey =
  | "cost"
  | "clicks"
  | "impressions"
  | "conversions"
  | "cpa"
  | "ctr"
  | "visits"
  | "bounceRate"
  | "metrikaConversions";

function fmtVal(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  return Number.isInteger(val) ? String(val) : val.toFixed(2);
}

function fmtDelta(before: number | null | undefined, after: number | null | undefined): string {
  if (
    before === null ||
    before === undefined ||
    after === null ||
    after === undefined ||
    !Number.isFinite(before) ||
    !Number.isFinite(after)
  ) {
    return "—";
  }
  const diff = after - before;
  const sign = diff > 0 ? "+" : "";
  return `${sign}${Number.isInteger(diff) ? diff : diff.toFixed(2)}`;
}

function MetricInput({
  ariaLabel,
  value,
  onCommit,
}: {
  ariaLabel: string;
  value: number | null | undefined;
  onCommit: (val: number) => void;
}) {
  const [draft, setDraft] = useState(value !== null && value !== undefined ? String(value) : "");

  useEffect(() => {
    setDraft(value !== null && value !== undefined ? String(value) : "");
  }, [value]);

  return (
    <input
      type="number"
      step="any"
      aria-label={ariaLabel}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const val = Number(draft);
        if (draft !== "" && Number.isFinite(val) && val !== value) {
          onCommit(val);
        }
      }}
      className="dq-metric-input"
    />
  );
}

export function MetricsTable({
  before,
  after,
  t,
  onManualChange,
}: {
  before?: HypothesisMetrics;
  after?: HypothesisMetrics;
  t: ReturnType<typeof useStrings>;
  onManualChange?: (side: "before" | "after", key: MetricKey, value: number) => void;
}) {
  if (!before && !after && !onManualChange) return null;

  const rows: Array<{ key: MetricKey; label: string }> = [
    { key: "cost", label: t.metricCost },
    { key: "clicks", label: t.metricClicks },
    { key: "impressions", label: t.metricImpressions },
    { key: "conversions", label: t.metricConversions },
    { key: "cpa", label: t.metricCpa },
    { key: "ctr", label: t.metricCtr },
    { key: "visits", label: t.metricVisits },
    { key: "bounceRate", label: t.metricBounceRate },
    { key: "metrikaConversions", label: t.metricMetrikaConversions },
  ];

  return (
    <>
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t.metricName}</TableHead>
          <TableHead>{t.metricBefore}</TableHead>
          <TableHead>{t.metricAfter}</TableHead>
          <TableHead>{t.metricDelta}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const b = before?.[row.key];
          const a = after?.[row.key];
          return (
            <TableRow key={row.key}>
              <TableCell>{row.label}</TableCell>
              <TableCell>
                {onManualChange ? (
                  <MetricInput
                    ariaLabel={`${row.label} ${t.metricBefore}`}
                    value={b}
                    onCommit={(val) => onManualChange("before", row.key, val)}
                  />
                ) : (
                  fmtVal(b)
                )}
              </TableCell>
              <TableCell>
                {onManualChange ? (
                  <MetricInput
                    ariaLabel={`${row.label} ${t.metricAfter}`}
                    value={a}
                    onCommit={(val) => onManualChange("after", row.key, val)}
                  />
                ) : (
                  fmtVal(a)
                )}
              </TableCell>
              <TableCell>{fmtDelta(b, a)}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
    {(before?.errors?.length || after?.errors?.length) ? (
      <p className="dq-error dq-muted" role="status">
        {[...(before?.errors ?? []), ...(after?.errors ?? [])].join("; ")}
      </p>
    ) : null}
    </>
  );
}
