import { useEffect, useMemo, useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server.ts";
import type { en } from "../../../../i18n.ts";
import { AccountsTab, type AccountBoundClients } from "../../../../components/accounts.tsx";
import { HistoryTab } from "../../../../components/history.tsx";
import type { ClientRecord } from "../models/client.ts";

type Rpc = ReturnType<typeof useRpc<typeof rpcContract>>;
type Strings = typeof en;

export function ConnectionsScreen({ t, rpc }: { t: Strings; rpc: Rpc }) {
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [counterNames, setCounterNames] = useState<Record<number, string>>({});

  useEffect(() => {
    let active = true;
    const callAny = rpc.call as (method: string, input?: unknown) => Promise<unknown>;
    void Promise.resolve(callAny("clients.list", undefined))
      .then((res) => {
        if (!active || !Array.isArray(res)) return;
        const list = res as ClientRecord[];
        setClients(list);
        const accountIds = Array.from(
          new Set(list.map((c) => c.metrikaAccountId).filter((id): id is string => Boolean(id))),
        );
        for (const accountId of accountIds) {
          void Promise.resolve(callAny("metrika.counters", { accountId }))
            .then((counters) => {
              if (!active || !Array.isArray(counters)) return;
              setCounterNames((prev) => {
                const next = { ...prev };
                for (const c of counters as Array<{ id: number; name: string }>) {
                  next[c.id] = c.name;
                }
                return next;
              });
            })
            .catch(() => {});
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [rpc]);

  const boundClients = useMemo(() => {
    const map: Record<string, AccountBoundClients> = {};
    const ensure = (id: string) => {
      if (!map[id]) map[id] = { direct: [], metrika: [] };
      return map[id];
    };
    for (const c of clients) {
      if (c.directAccountId) {
        ensure(c.directAccountId).direct.push({
          id: c.id,
          name: c.name,
          clientLogin: c.directClientLogin,
        });
      }
      if (c.metrikaAccountId && c.metrikaCounterId) {
        ensure(c.metrikaAccountId).metrika.push({
          id: c.id,
          name: c.name,
          counterName: counterNames[c.metrikaCounterId] ?? `#${c.metrikaCounterId}`,
        });
      }
    }
    return map;
  }, [clients, counterNames]);

  return (
    <div className="dq-connections-screen">
      <AccountsTab t={t} rpc={rpc} boundClients={boundClients} />
      <HistoryTab t={t} rpc={rpc} />
    </div>
  );
}
