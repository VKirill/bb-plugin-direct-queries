import { z } from "zod";

export const metrikaCounterSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  site: z.string(),
});
export type MetrikaCounter = z.infer<typeof metrikaCounterSchema>;

export const metrikaGoalSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  type: z.string(),
});
export type MetrikaGoal = z.infer<typeof metrikaGoalSchema>;

export const metrikaSummarySchema = z.object({
  visits: z.number(),
  bounceRate: z.number(),
  goalReaches: z.record(z.string(), z.number()),
  conversions: z.number(),
});
export interface MetrikaSummary {
  visits: number;
  bounceRate: number;
  goalReaches: Record<number, number>;
  conversions: number;
}

export const metrikaErrorCodeSchema = z.enum([
  "metrikaScope",
  "metrikaAuth",
  "metrikaNotFound",
  "metrikaQuota",
  "metrikaHttp",
  "metrikaUnsupportedSource",
  "metrikaNotBound",
]);
export type MetrikaErrorCode = z.infer<typeof metrikaErrorCodeSchema>;

export const metrikaErrorSchema = z.object({
  code: metrikaErrorCodeSchema,
  message: z.string(),
});
export type MetrikaError = z.infer<typeof metrikaErrorSchema>;
