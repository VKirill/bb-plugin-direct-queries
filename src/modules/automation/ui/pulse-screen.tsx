import { useStrings } from "../../../../i18n.ts";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  STATUS_CLASS,
  STATUS_GLYPH,
  type Overview,
  type Selected,
} from "./run-panel.tsx";

export function PulseScreen({
  t,
  ov,
  onPick,
  onRerun,
  onOpenClients,
}: {
  t: ReturnType<typeof useStrings>;
  ov: Overview | null;
  onPick: (s: Selected) => void;
  onRerun: (projectId: string, jobId: string) => void;
  onOpenClients: () => void;
}) {
  if (ov === null) return <Skeleton className="dq-skel" />;
  if (ov.projects.length === 0) {
    return (
      <section className="dq-empty">
        <h2>{t.emptyTitle}</h2>
        <p>{t.emptyBody}</p>
        <OpenClientsButton onOpen={onOpenClients} />
      </section>
    );
  }
  return (
    <div className="dq-grid-wrap">
      <table className="dq-grid">
        <thead>
          <tr>
            <th>{t.project} / {t.job}</th>
            {ov.days.map((d) => (
              <th key={d}>{d.slice(8)}</th>
            ))}
            <th />
          </tr>
        </thead>
        <tbody>
          {ov.projects.map((p) =>
            p.jobs.map((j, i) => (
              <tr key={`${p.projectId}/${j.jobId}`} className={p.enabled ? "" : "dq-off"}>
                <th>
                  {i === 0 && (
                    <span className="dq-site">
                      {p.site}
                      {p.enabled ? "" : ` (${t.off})`}
                    </span>
                  )}
                  <span className="dq-job">{j.title}</span>
                </th>
                {j.cells.map((c) => (
                  <td key={c.day}>
                    <button
                      type="button"
                      className={`dq-cell ${STATUS_CLASS[c.status] ?? "dq-cell-empty"}`}
                      aria-label={`${j.title} ${c.day}: ${t[c.status as keyof typeof t] ?? c.status} (${c.status})`}
                      onClick={() => onPick({ project: p, job: j, day: c.day })}
                    >
                      {STATUS_GLYPH[c.status] ?? "·"}
                    </button>
                  </td>
                ))}
                <td>
                  <Button variant="outline" size="sm" onClick={() => onRerun(p.projectId, j.jobId)}>
                    {t.rerun}
                  </Button>
                </td>
              </tr>
            )),
          )}
        </tbody>
      </table>
    </div>
  );
}

function OpenClientsButton({ onOpen }: { onOpen: () => void }) {
  const t = useStrings();
  return <Button onClick={onOpen}>{t.openClients}</Button>;
}
