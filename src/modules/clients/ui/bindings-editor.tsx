import { useEffect, useState } from "react";
import type { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server.ts";
import type { clientsRpcContract } from "../contract.ts";
import type { metrikaRpcContract, MetrikaCounter } from "../../metrika/ui.ts";
import type { ClientRecord } from "../models/client.ts";
import type { useStrings } from "../../../../i18n.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Strings = ReturnType<typeof useStrings>;
type Rpc = ReturnType<typeof useRpc<typeof rpcContract>>;

interface MetrikaGoal {
  id: number;
  name: string;
}

interface AccountItem {
  id: string;
  login: string;
  displayName?: string;
  isAgency?: boolean;
  source?: "oauth" | "ohmyseo";
  kind?: "oauth" | "ohmyseo";
}

import { parseCampaignIds } from "../../../shared/parse-campaign-ids.ts";

export function BindingsEditor({
  client,
  t,
  rpc,
  onSaved,
}: {
  client: ClientRecord;
  t: Strings;
  rpc: Rpc;
  onSaved: (updated: ClientRecord) => void;
}) {
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [directAccountId, setDirectAccountId] = useState(client.directAccountId ?? "");
  const [directClientLogin, setDirectClientLogin] = useState(client.directClientLogin ?? "");
  const [campaignIdsText, setCampaignIdsText] = useState((client.campaignIds ?? []).join(", "));
  const [campaignNameContains, setCampaignNameContains] = useState(
    client.campaignNameContains ?? "",
  );
  const [metrikaAccountId, setMetrikaAccountId] = useState(client.metrikaAccountId ?? "");
  const [metrikaCounterId, setMetrikaCounterId] = useState(
    client.metrikaCounterId ? String(client.metrikaCounterId) : "",
  );
  const [metrikaGoalIds, setMetrikaGoalIds] = useState<number[]>(client.metrikaGoalIds ?? []);
  const [counters, setCounters] = useState<MetrikaCounter[]>([]);
  const [goals, setGoals] = useState<MetrikaGoal[]>([]);
  const [countersError, setCountersError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    rpc.call("accounts.list", null).then(
      (res) => setAccounts((res as AccountItem[] | undefined) ?? []),
      () => setAccounts([]),
    );
  }, [rpc]);

  const loadCounters = (accountId: string) => {
    if (!accountId) {
      setCounters([]);
      return;
    }
    setCountersError("");
    (rpc as unknown as ReturnType<typeof useRpc<typeof metrikaRpcContract>>)
      .call("metrika.counters", { accountId })
      .then(
        (res) => setCounters((res as MetrikaCounter[] | undefined) ?? []),
        (err) => {
          const msg = String(err);
          setCountersError(msg.includes("metrikaScope") ? t.metrikaScopeHint : msg);
        },
      );
  };

  useEffect(() => {
    const counterNum = Number(metrikaCounterId);
    if (!metrikaAccountId || !Number.isInteger(counterNum) || counterNum <= 0) {
      setGoals([]);
      return;
    }
    (rpc as unknown as ReturnType<typeof useRpc<typeof metrikaRpcContract>>)
      .call("metrika.goals", { accountId: metrikaAccountId, counterId: counterNum })
      .then(
        (res) => setGoals((res as MetrikaGoal[] | undefined) ?? []),
        () => setGoals([]),
      );
  }, [rpc, metrikaAccountId, metrikaCounterId]);

  const toggleGoal = (goalId: number) => {
    setMetrikaGoalIds((prev) =>
      prev.includes(goalId) ? prev.filter((id) => id !== goalId) : [...prev, goalId],
    );
  };

  const metrikaAccounts = accounts.filter(
    (acc) => acc.source !== "ohmyseo" && acc.kind !== "ohmyseo",
  );

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedCampaigns = parseCampaignIds(campaignIdsText);
    if (parsedCampaigns.error) {
      setSaved(false);
      setError(parsedCampaigns.error);
      return;
    }
    setSaving(true);
    setSaved(false);
    setError("");
    const counterNum = Number(metrikaCounterId);
    const nextDirectAccountId = directAccountId || null;
    const nextDirectClientLogin = directClientLogin.trim() || null;
    const nextCampaignIds = parsedCampaigns.ids;
    const nextCampaignNameContains = campaignNameContains.trim() || null;
    const nextMetrikaAccountId = metrikaAccountId || null;
    const nextMetrikaCounterId =
      Number.isInteger(counterNum) && counterNum > 0 ? counterNum : null;
    const nextMetrikaGoalIds = metrikaGoalIds.length > 0 ? metrikaGoalIds : null;

    const arraysEqual = (a: number[] | null | undefined, b: number[] | null | undefined) => {
      if (!a && !b) return true;
      if (!a || !b || a.length !== b.length) return false;
      return a.every((v, i) => v === b[i]);
    };

    const payload: Record<string, unknown> = { id: client.id };
    if (nextDirectAccountId !== (client.directAccountId ?? null)) {
      payload.directAccountId = nextDirectAccountId;
    }
    if (nextDirectClientLogin !== (client.directClientLogin ?? null)) {
      payload.directClientLogin = nextDirectClientLogin;
    }
    if (!arraysEqual(nextCampaignIds, client.campaignIds ?? null)) {
      payload.campaignIds = nextCampaignIds;
    }
    if (nextCampaignNameContains !== (client.campaignNameContains ?? null)) {
      payload.campaignNameContains = nextCampaignNameContains;
    }
    if (nextMetrikaAccountId !== (client.metrikaAccountId ?? null)) {
      payload.metrikaAccountId = nextMetrikaAccountId;
    }
    if (nextMetrikaCounterId !== (client.metrikaCounterId ?? null)) {
      payload.metrikaCounterId = nextMetrikaCounterId;
    }
    if (!arraysEqual(nextMetrikaGoalIds, client.metrikaGoalIds ?? null)) {
      payload.metrikaGoalIds = nextMetrikaGoalIds;
    }
    (rpc as unknown as ReturnType<typeof useRpc<typeof clientsRpcContract>>)
      .call("clients.save", { client: payload })
      .then(
        (res) => {
          setSaving(false);
          setSaved(true);
          onSaved(res as ClientRecord);
        },
        (err) => {
          setSaving(false);
          setError(String(err));
        },
      );
  };

  return (
    <form className="dq-card dq-bindings-editor" onSubmit={handleSave}>
      <div className="dq-grid-2">
        <div className="dq-field">
          <h3>{t.directConnection}</h3>
          <Label htmlFor="dq-bind-direct-account">{t.directAccount}</Label>
          <select
            id="dq-bind-direct-account"
            className="dq-select"
            value={directAccountId}
            onChange={(e) => setDirectAccountId(e.target.value)}
          >
            <option value="">—</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.displayName ? `${acc.displayName} (${acc.login})` : acc.login}
              </option>
            ))}
          </select>

          <Label htmlFor="dq-bind-direct-login">{t.directClientLogin}</Label>
          <Input
            id="dq-bind-direct-login"
            value={directClientLogin}
            onChange={(e) => setDirectClientLogin(e.target.value)}
          />

          <Label htmlFor="dq-bind-campaigns">{t.campaignIds}</Label>
          <Input
            id="dq-bind-campaigns"
            value={campaignIdsText}
            onChange={(e) => setCampaignIdsText(e.target.value)}
            placeholder="12345, 67890"
          />

          <Label htmlFor="dq-bind-campaign-name">{t.nameContains}</Label>
          <Input
            id="dq-bind-campaign-name"
            value={campaignNameContains}
            onChange={(e) => setCampaignNameContains(e.target.value)}
            placeholder="Brand"
          />
        </div>

        <div className="dq-field">
          <h3>{t.metrikaConnection}</h3>
          <Label htmlFor="dq-bind-metrika-account">{t.metrikaAccount}</Label>
          <select
            id="dq-bind-metrika-account"
            className="dq-select"
            value={metrikaAccountId}
            onChange={(e) => {
              const next = e.target.value;
              setMetrikaAccountId(next);
              loadCounters(next);
            }}
          >
            <option value="">—</option>
            {metrikaAccounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.displayName ? `${acc.displayName} (${acc.login})` : acc.login}
              </option>
            ))}
          </select>

          <div className="dq-row">
            <Label htmlFor="dq-bind-metrika-counter">{t.metrikaCounter}</Label>
            {metrikaAccountId && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => loadCounters(metrikaAccountId)}
              >
                {t.loadCounters}
              </Button>
            )}
          </div>

          {counters.length > 0 ? (
            <select
              id="dq-bind-metrika-counter"
              className="dq-select"
              value={metrikaCounterId}
              onChange={(e) => setMetrikaCounterId(e.target.value)}
            >
              <option value="">—</option>
              {counters.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name} ({c.id})
                </option>
              ))}
            </select>
          ) : (
            <Input
              id="dq-bind-metrika-counter"
              type="number"
              value={metrikaCounterId}
              onChange={(e) => setMetrikaCounterId(e.target.value)}
              placeholder="12345678"
            />
          )}

          {countersError && (
            <p className="dq-error" role="alert">
              {countersError}
            </p>
          )}

          {goals.length > 0 && (
            <div className="dq-field" data-testid="metrika-goals-select">
              <Label>{t.metrikaCounter}</Label>
              <div className="dq-goal-list">
                {goals.map((g) => (
                  <label key={g.id} className="dq-row">
                    <input
                      type="checkbox"
                      checked={metrikaGoalIds.includes(g.id)}
                      onChange={() => toggleGoal(g.id)}
                    />
                    <span>
                      {g.name} ({g.id})
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="dq-row">
        <Button type="submit" disabled={saving}>
          {t.saveBindings}
        </Button>
        {saved && <span className="dq-sub">{t.bindingsSaved}</span>}
        {error && <span className="dq-error">{error}</span>}
      </div>
    </form>
  );
}
