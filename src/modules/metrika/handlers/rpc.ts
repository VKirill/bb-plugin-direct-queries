import type { MetrikaService } from "../services/metrika-service.ts";

export function createMetrikaRpcHandlers(
  service: MetrikaService,
  serial: <T>(fn: () => Promise<T>) => Promise<T> = (fn) => fn(),
) {
  return {
    "metrika.counters": ({ accountId }: { accountId: string }) =>
      serial(() => service.listCounters(accountId)),

    "metrika.goals": ({
      accountId,
      counterId,
    }: {
      accountId: string;
      counterId: number;
    }) => serial(() => service.listGoals(accountId, counterId)),

    "metrika.summary": ({
      clientId,
      from,
      to,
    }: {
      clientId: string;
      from: string;
      to: string;
    }) => serial(() => service.getClientSummary({ clientId, from, to })),
  };
}
