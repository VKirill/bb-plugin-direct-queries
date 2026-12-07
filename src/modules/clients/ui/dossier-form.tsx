import { useEffect, useRef, useState, type FormEvent } from "react";
import type { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server.ts";
import type { clientsRpcContract } from "../contract.ts";
import type { useStrings } from "../../../../i18n.ts";
import type { ClientRecord, ClientStatus } from "../models/client.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function asList(raw: string): string[] {
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function asText(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value.join(", ");
  return value ?? "";
}

function parseOptionalNumber(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function optionalText(raw: string): string | undefined {
  const trimmed = raw.trim();
  return trimmed ? trimmed : undefined;
}

export function DossierForm({
  client,
  projectIds = [],
  passportProjectId,
  t,
  rpc,
  onSaved,
}: {
  client: ClientRecord;
  projectIds?: string[];
  passportProjectId?: string;
  t: ReturnType<typeof useStrings>;
  rpc: ReturnType<typeof useRpc<typeof rpcContract>>;
  onSaved: (updated: ClientRecord) => void;
}) {
  const authoritativeProjectId = passportProjectId ?? projectIds[0];
  const [name, setName] = useState(client.name);
  const [status, setStatus] = useState<ClientStatus>(client.status);
  const [monthlyBudget, setMonthlyBudget] = useState(
    client.monthlyBudget !== undefined ? String(client.monthlyBudget) : "",
  );
  const [targetCpa, setTargetCpa] = useState(
    client.targetCpa !== undefined ? String(client.targetCpa) : "",
  );
  const [contacts, setContacts] = useState(client.contacts ?? "");
  const [agreements, setAgreements] = useState(client.agreements ?? "");
  const [linkSite, setLinkSite] = useState(client.links?.site ?? "");
  const [linkSheet, setLinkSheet] = useState(client.links?.sheet ?? "");
  const [linkCrm, setLinkCrm] = useState(client.links?.crm ?? "");
  const [linkChat, setLinkChat] = useState(client.links?.chat ?? "");
  const [linkFolder, setLinkFolder] = useState(client.links?.folder ?? "");
  const [notes, setNotes] = useState(client.notes ?? "");

  const [site, setSite] = useState(client.profile?.site ?? "");
  const [company, setCompany] = useState(client.profile?.company ?? "");
  const [buyer, setBuyer] = useState(client.profile?.buyer ?? "");
  const [offers, setOffers] = useState(asText(client.profile?.offers));
  const [goal, setGoal] = useState(client.profile?.advertising_goal ?? "");
  const [boundaries, setBoundaries] = useState(asText(client.profile?.boundaries));
  const [geo, setGeo] = useState(asText(client.profile?.geo));

  const [savingDossier, setSavingDossier] = useState(false);
  const [savingPassport, setSavingPassport] = useState(false);
  const [passportLoading, setPassportLoading] = useState(Boolean(authoritativeProjectId));
  const [passportLoadError, setPassportLoadError] = useState(false);
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const baseProfileRef = useRef(client.profile);

  useEffect(() => {
    baseProfileRef.current = client.profile;
    if (!authoritativeProjectId) {
      setPassportLoading(false);
      setPassportLoadError(false);
      return;
    }
    let active = true;
    setPassportLoading(true);
    setPassportLoadError(false);
    void (async () => {
      try {
        const res = (await rpc.call("passportGet", { projectId: authoritativeProjectId })) as {
          passport?: ClientRecord["profile"] | null;
        };
        if (!active || !res?.passport) return;
        baseProfileRef.current = res.passport;
        setSite(res.passport.site ?? "");
        setCompany(res.passport.company ?? "");
        setBuyer(res.passport.buyer ?? "");
        setOffers(asText(res.passport.offers));
        setGoal(res.passport.advertising_goal ?? "");
        setBoundaries(asText(res.passport.boundaries));
        setGeo(asText(res.passport.geo));
      } catch (err) {
        if (active) {
          setPassportLoadError(true);
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (active) setPassportLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [client.id, authoritativeProjectId]);

  const clientsRpc = rpc as unknown as ReturnType<typeof useRpc<typeof clientsRpcContract>>;

  const handleSaveDossier = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSavingDossier(true);
    setError("");
    setSavedMsg("");
    try {
      const updated = (await clientsRpc.call("clients.save", {
        client: {
          id: client.id,
          name: name.trim(),
          status,
          monthlyBudget: parseOptionalNumber(monthlyBudget) ?? null,
          targetCpa: parseOptionalNumber(targetCpa) ?? null,
          contacts: optionalText(contacts) ?? null,
          agreements: optionalText(agreements) ?? null,
          links: {
            site: optionalText(linkSite),
            sheet: optionalText(linkSheet),
            crm: optionalText(linkCrm),
            chat: optionalText(linkChat),
            folder: optionalText(linkFolder),
          },
          notes: optionalText(notes) ?? null,
        },
        actor: "ui:dossier",
      })) as ClientRecord;
      onSaved(updated);
      setSavedMsg(t.saved);
    } catch (err) {
      setError(String(err));
    } finally {
      setSavingDossier(false);
    }
  };

  const handleSavePassport = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPassport(true);
    setError("");
    setSavedMsg("");
    try {
      const nextProfile = {
        ...baseProfileRef.current,
        site: site.trim(),
        company: company.trim(),
        buyer: buyer.trim(),
        offers: asList(offers),
        advertising_goal: goal.trim(),
        boundaries: asList(boundaries),
        geo: asList(geo),
        updated_at: new Date().toISOString(),
      };
      if (authoritativeProjectId) {
        try {
          await rpc.call("passportSet", { projectId: authoritativeProjectId, passport: nextProfile });
        } catch (err) {
          if (!String(err).includes("pipelineMissing")) {
            throw err;
          }
        }
      }
      baseProfileRef.current = nextProfile;
      const updated = (await clientsRpc.call("clients.save", {
        client: {
          id: client.id,
          name: name.trim() || client.name,
          profile: nextProfile,
        },
        actor: "ui:passport",
      })) as ClientRecord;
      onSaved(updated);
      setSavedMsg(t.saved);
    } catch (err) {
      setError(String(err));
    } finally {
      setSavingPassport(false);
    }
  };

  return (
    <div className="dq-dossier-grid">
      {error && <p className="dq-error">{error}</p>}
      {savedMsg && <p className="dq-sub">{savedMsg}</p>}

      <form className="dq-card dq-form" onSubmit={handleSaveDossier}>
        <h3>{t.dossierSection}</h3>
        <div className="dq-field">
          <Label htmlFor="dq-dossier-name">{t.clientName}</Label>
          <Input
            id="dq-dossier-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>
        <div className="dq-field">
          <Label htmlFor="dq-dossier-status">{t.clientStatus}</Label>
          <select
            id="dq-dossier-status"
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
          <Label htmlFor="dq-dossier-budget">{t.monthlyBudget}</Label>
          <Input
            id="dq-dossier-budget"
            type="number"
            min="0"
            value={monthlyBudget}
            onChange={(e) => setMonthlyBudget(e.target.value)}
          />
        </div>
        <div className="dq-field">
          <Label htmlFor="dq-dossier-cpa">{t.targetCpa}</Label>
          <Input
            id="dq-dossier-cpa"
            type="number"
            min="0"
            value={targetCpa}
            onChange={(e) => setTargetCpa(e.target.value)}
          />
        </div>
        <div className="dq-field">
          <Label htmlFor="dq-dossier-contacts">{t.contacts}</Label>
          <Input
            id="dq-dossier-contacts"
            value={contacts}
            onChange={(e) => setContacts(e.target.value)}
          />
        </div>
        <div className="dq-field">
          <Label htmlFor="dq-dossier-agreements">{t.agreements}</Label>
          <textarea
            id="dq-dossier-agreements"
            className="dq-textarea"
            rows={2}
            value={agreements}
            onChange={(e) => setAgreements(e.target.value)}
          />
        </div>

        <h4>{t.links}</h4>
        <div className="dq-field">
          <Label htmlFor="dq-link-site">{t.linkSite}</Label>
          <Input id="dq-link-site" value={linkSite} onChange={(e) => setLinkSite(e.target.value)} />
        </div>
        <div className="dq-field">
          <Label htmlFor="dq-link-sheet">{t.linkSheet}</Label>
          <Input id="dq-link-sheet" value={linkSheet} onChange={(e) => setLinkSheet(e.target.value)} />
        </div>
        <div className="dq-field">
          <Label htmlFor="dq-link-crm">{t.linkCrm}</Label>
          <Input id="dq-link-crm" value={linkCrm} onChange={(e) => setLinkCrm(e.target.value)} />
        </div>
        <div className="dq-field">
          <Label htmlFor="dq-link-chat">{t.linkChat}</Label>
          <Input id="dq-link-chat" value={linkChat} onChange={(e) => setLinkChat(e.target.value)} />
        </div>
        <div className="dq-field">
          <Label htmlFor="dq-link-folder">{t.linkFolder}</Label>
          <Input id="dq-link-folder" value={linkFolder} onChange={(e) => setLinkFolder(e.target.value)} />
        </div>

        <div className="dq-field">
          <Label htmlFor="dq-dossier-notes">{t.notes}</Label>
          <textarea
            id="dq-dossier-notes"
            className="dq-textarea"
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="dq-actions">
          <Button type="submit" disabled={savingDossier}>
            {t.saveDossier}
          </Button>
        </div>
      </form>

      <form className="dq-card dq-form" onSubmit={handleSavePassport}>
        <h3>{t.businessPassport}</h3>
        <div className="dq-field">
          <Label htmlFor="dq-passport-site">{t.passportSite}</Label>
          <Input id="dq-passport-site" value={site} onChange={(e) => setSite(e.target.value)} />
        </div>
        <div className="dq-field">
          <Label htmlFor="dq-passport-company">{t.passportCompany}</Label>
          <Input id="dq-passport-company" value={company} onChange={(e) => setCompany(e.target.value)} />
        </div>
        <div className="dq-field">
          <Label htmlFor="dq-passport-buyer">{t.passportBuyer}</Label>
          <Input id="dq-passport-buyer" value={buyer} onChange={(e) => setBuyer(e.target.value)} />
        </div>
        <div className="dq-field">
          <Label htmlFor="dq-passport-offers">{t.passportOffers}</Label>
          <Input id="dq-passport-offers" value={offers} onChange={(e) => setOffers(e.target.value)} />
        </div>
        <div className="dq-field">
          <Label htmlFor="dq-passport-goal">{t.passportGoal}</Label>
          <Input id="dq-passport-goal" value={goal} onChange={(e) => setGoal(e.target.value)} />
        </div>
        <div className="dq-field">
          <Label htmlFor="dq-passport-boundaries">{t.passportBoundaries}</Label>
          <Input
            id="dq-passport-boundaries"
            value={boundaries}
            onChange={(e) => setBoundaries(e.target.value)}
          />
        </div>
        <div className="dq-field">
          <Label htmlFor="dq-passport-geo">{t.passportGeo}</Label>
          <Input id="dq-passport-geo" value={geo} onChange={(e) => setGeo(e.target.value)} />
        </div>

        <div className="dq-actions">
          <Button type="submit" disabled={savingPassport || passportLoading || (Boolean(authoritativeProjectId) && passportLoadError)}>
            {t.savePassport}
          </Button>
        </div>
      </form>
    </div>
  );
}
