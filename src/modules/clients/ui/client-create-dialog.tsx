import { useState, type FormEvent } from "react";
import type { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server.ts";
import type { clientsRpcContract } from "../contract.ts";
import type { useStrings } from "../../../../i18n.ts";
import type { ClientStatus } from "../models/client.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ClientCreateDialog({
  t,
  rpc,
  onCreated,
  onClose,
}: {
  t: ReturnType<typeof useStrings>;
  rpc: ReturnType<typeof useRpc<typeof rpcContract>>;
  onCreated: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [status, setStatus] = useState<ClientStatus>("active");
  const [monthlyBudget, setMonthlyBudget] = useState("");
  const [targetCpa, setTargetCpa] = useState("");
  const [contacts, setContacts] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving(true);
    setError("");
    try {
      await (rpc as unknown as ReturnType<typeof useRpc<typeof clientsRpcContract>>).call("clients.save", {
        client: {
          name: trimmed,
          status,
          monthlyBudget: monthlyBudget ? Number(monthlyBudget) : undefined,
          targetCpa: targetCpa ? Number(targetCpa) : undefined,
          contacts: contacts.trim() || undefined,
          notes: notes.trim() || undefined,
        },
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="dq-section dq-client-create" aria-label={t.newClient}>
      <header className="dq-row-between">
        <h2>{t.newClient}</h2>
        <Button type="button" variant="ghost" size="sm" onClick={onClose} aria-label={t.close}>
          ×
        </Button>
      </header>
      <form className="dq-form" onSubmit={(e) => void submit(e)}>
        <div className="dq-field">
          <Label htmlFor="dq-client-name">{t.clientName}</Label>
          <Input
            id="dq-client-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>
        <div className="dq-field">
          <Label htmlFor="dq-client-status">{t.clientStatus}</Label>
          <select
            id="dq-client-status"
            className="dq-select"
            value={status}
            onChange={(e) => setStatus(e.target.value as ClientStatus)}
          >
            <option value="active">{t.statusActive}</option>
            <option value="onboarding">{t.statusOnboarding}</option>
            <option value="paused">{t.statusPaused}</option>
            <option value="archived">{t.statusArchived}</option>
          </select>
        </div>
        <div className="dq-field">
          <Label htmlFor="dq-client-budget">{t.monthlyBudget}</Label>
          <Input
            id="dq-client-budget"
            type="number"
            min="0"
            value={monthlyBudget}
            onChange={(e) => setMonthlyBudget(e.target.value)}
          />
        </div>
        <div className="dq-field">
          <Label htmlFor="dq-client-cpa">{t.targetCpa}</Label>
          <Input
            id="dq-client-cpa"
            type="number"
            min="0"
            value={targetCpa}
            onChange={(e) => setTargetCpa(e.target.value)}
          />
        </div>
        <div className="dq-field">
          <Label htmlFor="dq-client-contacts">{t.contacts}</Label>
          <Input
            id="dq-client-contacts"
            value={contacts}
            onChange={(e) => setContacts(e.target.value)}
          />
        </div>
        <div className="dq-field">
          <Label htmlFor="dq-client-notes">{t.notes}</Label>
          <Input
            id="dq-client-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
        {error && <p className="dq-err">{error}</p>}
        <div className="dq-actions">
          <Button type="submit" disabled={saving || !name.trim()}>
            {saving ? t.loading : t.createClient}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            {t.close}
          </Button>
        </div>
      </form>
    </section>
  );
}
