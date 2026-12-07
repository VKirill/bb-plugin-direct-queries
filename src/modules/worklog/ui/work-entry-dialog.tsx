import { useState, type FormEvent } from "react";
import type { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server.ts";
import type { useStrings } from "../../../../i18n.ts";
import type { worklogRpcContract } from "../contract.ts";
import { workLogCategorySchema, type WorkLogCategory } from "../models/work-log.ts";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

function categoryLabel(category: WorkLogCategory, t: ReturnType<typeof useStrings>): string {
  const map: Record<WorkLogCategory, string> = {
    setup: t.workCatSetup,
    audit: t.workCatAudit,
    optimization: t.workCatOptimization,
    negatives: t.workCatNegatives,
    placements: t.workCatPlacements,
    bids: t.workCatBids,
    creatives: t.workCatCreatives,
    analytics: t.workCatAnalytics,
    communication: t.workCatCommunication,
    other: t.workCatOther,
  };
  return map[category];
}

export interface WorkEntryInitial {
  id: string;
  category: WorkLogCategory;
  summary: string;
  details?: string;
  durationMin?: number;
}

export function WorkEntryDialog({
  clientId,
  initial,
  t,
  rpc,
  onClose,
  onSaved,
}: {
  clientId: string;
  initial?: WorkEntryInitial;
  t: ReturnType<typeof useStrings>;
  rpc: ReturnType<typeof useRpc<typeof rpcContract>>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [category, setCategory] = useState<WorkLogCategory>(initial?.category ?? "optimization");
  const [summary, setSummary] = useState(initial?.summary ?? "");
  const [details, setDetails] = useState(initial?.details ?? "");
  const [durationRaw, setDurationRaw] = useState(
    initial?.durationMin !== undefined ? String(initial.durationMin) : "",
  );
  const [campaignsRaw, setCampaignsRaw] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!summary.trim()) return;
    setSaving(true);
    setError("");
    try {
      const trimmedDuration = durationRaw.trim();
      const parsedDuration = trimmedDuration !== "" ? Number(trimmedDuration) : undefined;
      const campaignIds = campaignsRaw
        .split(",")
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);

      const workRpc = rpc as unknown as ReturnType<typeof useRpc<typeof worklogRpcContract>>;
      if (initial) {
        await workRpc.call("worklog.update", {
          id: initial.id,
          patch: {
            category,
            summary: summary.trim(),
            details: details.trim() || undefined,
            durationMin:
              parsedDuration !== undefined && Number.isFinite(parsedDuration)
                ? Math.round(parsedDuration)
                : null,
          },
        });
      } else {
        await workRpc.call("worklog.add", {
          entry: {
            clientId,
            category,
            summary: summary.trim(),
            ...(details.trim() ? { details: details.trim() } : {}),
            ...(parsedDuration !== undefined && Number.isFinite(parsedDuration)
              ? { durationMin: Math.round(parsedDuration) }
              : {}),
            ...(campaignIds.length > 0 ? { campaignIds } : {}),
          },
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent aria-label={t.workDialogTitle}>
        <DialogHeader>
          <DialogTitle>{t.workDialogTitle}</DialogTitle>
        </DialogHeader>

        <form className="dq-form" onSubmit={handleSubmit}>
          <div className="dq-field">
            <Label htmlFor="work-category">{t.workCategory}</Label>
            <select
              id="work-category"
              className="dq-select"
              value={category}
              onChange={(e) => setCategory(e.target.value as WorkLogCategory)}
            >
              {workLogCategorySchema.options.map((opt) => (
                <option key={opt} value={opt}>
                  {categoryLabel(opt, t)}
                </option>
              ))}
            </select>
          </div>

          <div className="dq-field">
            <Label htmlFor="work-summary">{t.workSummary}</Label>
            <Input
              id="work-summary"
              required
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
          </div>

          <div className="dq-field">
            <Label htmlFor="work-details">{t.workDetails}</Label>
            <Textarea
              id="work-details"
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
            />
          </div>

          <div className="dq-grid-2">
            <div className="dq-field">
              <Label htmlFor="work-duration">{t.workDurationMin}</Label>
              <Input
                id="work-duration"
                type="number"
                min={0}
                max={1440}
                value={durationRaw}
                onChange={(e) => setDurationRaw(e.target.value)}
              />
            </div>

            <div className="dq-field">
              <Label htmlFor="work-campaigns">{t.workCampaignIds}</Label>
              <Input
                id="work-campaigns"
                value={campaignsRaw}
                onChange={(e) => setCampaignsRaw(e.target.value)}
              />
            </div>
          </div>

          {error ? <p className="dq-error">{error}</p> : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t.workCancel}
            </Button>
            <Button type="submit" disabled={saving || !summary.trim()}>
              {t.workSave}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
