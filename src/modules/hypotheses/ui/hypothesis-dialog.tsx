import { useState, type FormEvent } from "react";
import type { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server.ts";
import { parseCampaignIds } from "../../../shared/parse-campaign-ids.ts";
import type { useStrings } from "../../../../i18n.ts";
import type { hypothesesRpcContract } from "../contract.ts";
import {
  hypothesisCloseStatusSchema,
  type Hypothesis,
  type HypothesisCloseStatus,
} from "../models/hypothesis.ts";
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

export function HypothesisDialog({
  clientId,
  hypothesis,
  mode,
  t,
  rpc,
  onClose,
  onSaved,
}: {
  clientId: string;
  hypothesis?: Hypothesis;
  mode: "create" | "edit" | "close";
  t: ReturnType<typeof useStrings>;
  rpc: ReturnType<typeof useRpc<typeof rpcContract>>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(hypothesis?.title ?? "");
  const [idea, setIdea] = useState(hypothesis?.idea ?? "");
  const [changeSummary, setChangeSummary] = useState(hypothesis?.changeSummary ?? "");
  const [beforeFrom, setBeforeFrom] = useState(hypothesis?.before?.from ?? "");
  const [beforeTo, setBeforeTo] = useState(hypothesis?.before?.to ?? "");
  const [afterFrom, setAfterFrom] = useState(hypothesis?.after?.from ?? "");
  const [afterTo, setAfterTo] = useState(hypothesis?.after?.to ?? "");
  const [campaignIdsText, setCampaignIdsText] = useState(
    hypothesis?.campaignIds?.join(", ") ?? "",
  );
  const [workLogIdsText, setWorkLogIdsText] = useState(
    hypothesis?.workLogIds?.join(", ") ?? "",
  );
  const [conclusion, setConclusion] = useState(hypothesis?.conclusion ?? "");
  const [closeStatus, setCloseStatus] = useState<HypothesisCloseStatus>("worked");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const dialogTitle =
    mode === "create"
      ? t.hypDialogNewTitle
      : mode === "edit"
        ? t.hypDialogEditTitle
        : t.hypDialogCloseTitle;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const typedRpc = rpc as unknown as ReturnType<typeof useRpc<typeof hypothesesRpcContract>>;
      if (mode === "close" && hypothesis) {
        await typedRpc.call("hypotheses.close", {
          id: hypothesis.id,
          status: closeStatus,
          conclusion: conclusion.trim() || undefined,
        });
      } else {
        const parsedBefore = parseWindow(t.hypBeforeWindow, beforeFrom, beforeTo);
        if (parsedBefore.error) {
          setError(parsedBefore.error);
          setSaving(false);
          return;
        }
        const parsedAfter = parseWindow(t.hypAfterWindow, afterFrom, afterTo);
        if (parsedAfter.error) {
          setError(parsedAfter.error);
          setSaving(false);
          return;
        }
        const before = parsedBefore.window;
        const after = parsedAfter.window;
        const parsedCampaigns = parseCampaignIds(campaignIdsText);
        if (parsedCampaigns.error) {
          setError(parsedCampaigns.error);
          setSaving(false);
          return;
        }
        const campaignIds = parsedCampaigns.ids ?? [];
        const workLogIds = workLogIdsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);

        if (mode === "edit" && hypothesis) {
          await typedRpc.call("hypotheses.save", {
            id: hypothesis.id,
            patch: {
              title: title.trim(),
              idea: idea.trim(),
              changeSummary: changeSummary.trim(),
              campaignIds,
              workLogIds,
              before: before ?? null,
              after: after ?? null,
              conclusion: conclusion.trim(),
            },
          });
        } else {
          await typedRpc.call("hypotheses.save", {
            clientId,
            create: {
              clientId,
              title: title.trim(),
              idea: idea.trim(),
              changeSummary: changeSummary.trim(),
              campaignIds,
              workLogIds,
              ...(before ? { before } : {}),
              ...(after ? { after } : {}),
              conclusion: conclusion.trim(),
            },
          });
        }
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
      <DialogContent aria-label={dialogTitle}>
        <DialogHeader>
          <DialogTitle>{dialogTitle}</DialogTitle>
        </DialogHeader>

        <form className="dq-form" onSubmit={handleSubmit}>
          {mode === "close" ? (
            <div className="dq-field">
              <Label htmlFor="hyp-close-status">{t.clientStatus}</Label>
              <select
                id="hyp-close-status"
                className="dq-select"
                value={closeStatus}
                onChange={(e) => setCloseStatus(e.target.value as HypothesisCloseStatus)}
              >
                {hypothesisCloseStatusSchema.options.map((st) => (
                  <option key={st} value={st}>
                    {st === "worked"
                      ? t.hypStatusWorked
                      : st === "failed"
                        ? t.hypStatusFailed
                        : t.hypStatusCancelled}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <>
              <div className="dq-field">
                <Label htmlFor="hyp-title">{t.hypTitleLabel}</Label>
                <Input
                  id="hyp-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              <div className="dq-field">
                <Label htmlFor="hyp-idea">{t.hypIdea}</Label>
                <textarea
                  id="hyp-idea"
                  className="dq-textarea"
                  rows={2}
                  value={idea}
                  onChange={(e) => setIdea(e.target.value)}
                />
              </div>

              <div className="dq-field">
                <Label htmlFor="hyp-change">{t.hypChangeSummary}</Label>
                <textarea
                  id="hyp-change"
                  className="dq-textarea"
                  rows={2}
                  value={changeSummary}
                  onChange={(e) => setChangeSummary(e.target.value)}
                />
              </div>

              <div className="dq-grid-2">
                <div className="dq-field">
                  <Label htmlFor="hyp-before-from">{t.hypBeforeWindow}</Label>
                  <div className="dq-row">
                    <Input
                      id="hyp-before-from"
                      type="date"
                      value={beforeFrom}
                      onChange={(e) => setBeforeFrom(e.target.value)}
                    />
                    <Input
                      id="hyp-before-to"
                      type="date"
                      value={beforeTo}
                      onChange={(e) => setBeforeTo(e.target.value)}
                    />
                  </div>
                </div>

                <div className="dq-field">
                  <Label htmlFor="hyp-after-from">{t.hypAfterWindow}</Label>
                  <div className="dq-row">
                    <Input
                      id="hyp-after-from"
                      type="date"
                      value={afterFrom}
                      onChange={(e) => setAfterFrom(e.target.value)}
                    />
                    <Input
                      id="hyp-after-to"
                      type="date"
                      value={afterTo}
                      onChange={(e) => setAfterTo(e.target.value)}
                    />
                  </div>
                </div>
                <div className="dq-field">
                  <Label htmlFor="hyp-campaign-ids">Campaign IDs</Label>
                  <Input
                    id="hyp-campaign-ids"
                    value={campaignIdsText}
                    onChange={(e) => setCampaignIdsText(e.target.value)}
                    placeholder="101, 102"
                  />
                </div>

                <div className="dq-field">
                  <Label htmlFor="hyp-work-log-ids">Work log IDs</Label>
                  <Input
                    id="hyp-work-log-ids"
                    value={workLogIdsText}
                    onChange={(e) => setWorkLogIdsText(e.target.value)}
                    placeholder="wl_1, wl_2"
                  />
                </div>
              </div>
            </>
          )}

          <div className="dq-field">
            <Label htmlFor="hyp-conclusion">{t.hypConclusion}</Label>
            <Textarea
              id="hyp-conclusion"
              rows={2}
              value={conclusion}
              onChange={(e) => setConclusion(e.target.value)}
            />
          </div>

          {error ? <p className="dq-error">{error}</p> : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t.hypCancel}
            </Button>
            <Button type="submit" disabled={saving || (mode !== "close" && !title.trim())}>
              {t.hypSave}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function parseWindow(
  label: string,
  from: string,
  to: string,
): { window?: { from: string; to: string }; error?: string } {
  const f = from.trim();
  const t = to.trim();
  if (!f && !t) return {};
  if (f && !t) return { error: `${label}: missing end date` };
  if (!f && t) return { error: `${label}: missing start date` };
  return { window: { from: f, to: t } };
}
