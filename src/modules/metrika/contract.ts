import { z } from "zod";
import {
  metrikaCounterSchema,
  metrikaErrorSchema,
  metrikaGoalSchema,
  metrikaSummarySchema,
} from "./models/metrika.ts";

export const metrikaRpcContract = {
  "metrika.counters": {
    input: z.object({ accountId: z.string().min(1) }),
    output: z.array(metrikaCounterSchema),
  },
  "metrika.goals": {
    input: z.object({
      accountId: z.string().min(1),
      counterId: z.number().int().positive(),
    }),
    output: z.array(metrikaGoalSchema),
  },
  "metrika.summary": {
    input: z.object({
      clientId: z.string().min(1),
      from: z.string().min(1),
      to: z.string().min(1),
    }),
    output: z.union([
      z.object({ summary: metrikaSummarySchema }),
      z.object({ error: metrikaErrorSchema }),
    ]),
  },
};
