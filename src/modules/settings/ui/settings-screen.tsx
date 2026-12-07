import { useEffect, useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server.ts";
import type { Settings } from "../../../../model.ts";
import type { en } from "../../../../i18n.ts";
import { KeysPanel } from "../../../../components/keys.tsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";

type Rpc = ReturnType<typeof useRpc<typeof rpcContract>>;
type Strings = typeof en;

export function SettingsScreen({ t, rpc }: { t: Strings; rpc: Rpc }) {
  const [s, setS] = useState<Settings | null>(null);
  const [preview, setPreview] = useState("");
  useEffect(() => {
    rpc.call("settings.get", null).then((r) => setS(r as Settings));
  }, [rpc]);
  if (s === null) return <Skeleton className="dq-skel" />;
  const m = s.morningLine;
  const tg = s.telegram ?? { enabled: false, chatId: "" };
  const upd = (next: Partial<Settings["morningLine"]>) =>
    setS({ ...s, morningLine: { ...m, ...next } });
  const updTg = (next: Partial<Settings["telegram"]>) =>
    setS({ ...s, telegram: { ...tg, ...next } });
  return (
    <div className="dq-section">
      <KeysPanel t={t} rpc={rpc} />
      <section className="dq-panel">
        <div className="dq-panel-head">
          <h3>{t.morningLine}</h3>
        </div>
        <div className="dq-panel-body">
          <div className="dq-field">
            <Label>{t.telegramEnabled}</Label>
            <Switch checked={tg.enabled} onCheckedChange={(v) => updTg({ enabled: v })} />
          </div>
          <div className="dq-field">
            <Label>{t.telegramChat}</Label>
            <Input value={tg.chatId} onChange={(e) => updTg({ chatId: e.target.value })} />
          </div>
          <div className="dq-field">
            <Label>{t.enabled}</Label>
            <Switch checked={m.enabled} onCheckedChange={(v) => upd({ enabled: v })} />
          </div>
          <div className="dq-field">
            <Label>{t.morningHost}</Label>
            <Input value={m.hostId} onChange={(e) => upd({ hostId: e.target.value })} />
          </div>
          <div className="dq-field">
            <Label>{t.morningCommand}</Label>
            <Input value={m.command} onChange={(e) => upd({ command: e.target.value })} />
          </div>
          <div className="dq-field">
            <Label>{t.morningHour}</Label>
            <Input
              type="number"
              min={0}
              max={23}
              value={m.hour}
              onChange={(e) => upd({ hour: Number(e.target.value) })}
            />
          </div>
          <div className="dq-actions">
            <Button onClick={() => void rpc.call("settings.save", s).then((r) => setS(r as Settings))}>
              {t.save}
            </Button>
            <Button
              variant="outline"
              onClick={() => void rpc.call("morning.preview", null).then((r) => setPreview((r as { text: string }).text))}
            >
              {t.preview}
            </Button>
          </div>
          {preview && <pre className="dq-preview">{preview}</pre>}
        </div>
      </section>
    </div>
  );
}
