import { z } from "zod";
import {
  hypothesisCloseStatusSchema,
  hypothesisCreateInputSchema,
  hypothesisSchema,
  hypothesisStatusSchema,
  hypothesisUpdateInputSchema,
} from "./models/hypothesis.ts";

const manualMetricsInputSchema = z.object({
  cost: z.number().nullable().optional(),
  clicks: z.number().nullable().optional(),
  impressions: z.number().nullable().optional(),
  conversions: z.number().nullable().optional(),
  cpa: z.number().nullable().optional(),
  ctr: z.number().nullable().optional(),
  visits: z.number().nullable().optional(),
  bounceRate: z.number().nullable().optional(),
  metrikaConversions: z.number().nullable().optional(),
});

export const hypothesesRpcContract = {
  "hypotheses.list": {
    input: z.object({
      clientId: z.string().min(1),
      status: hypothesisStatusSchema.optional(),
    }),
    output: z.array(hypothesisSchema),
  },
  "hypotheses.get": {
    input: z.object({ id: z.string().min(1) }),
    output: hypothesisSchema.nullable(),
  },
  "hypotheses.save": {
    input: z.object({
      id: z.string().min(1).optional(),
      clientId: z.string().min(1).optional(),
      create: hypothesisCreateInputSchema.optional(),
      patch: hypothesisUpdateInputSchema.optional(),
      actor: z.string().optional(),
    }),
    output: hypothesisSchema,
  },
  "hypotheses.close": {
    input: z.object({
      id: z.string().min(1),
      status: hypothesisCloseStatusSchema,
      conclusion: z.string().optional(),
      actor: z.string().optional(),
    }),
    output: hypothesisSchema,
  },
  "hypotheses.snapshot": {
    input: z.object({
      hypothesisId: z.string().min(1),
      side: z.enum(["before", "after", "both"]),
      actor: z.string().optional(),
    }),
    output: hypothesisSchema,
  },
  "hypotheses.setMetrics": {
    input: z.object({
      hypothesisId: z.string().min(1),
      side: z.enum(["before", "after"]),
      metrics: manualMetricsInputSchema,
      actor: z.string().optional(),
    }),
    output: hypothesisSchema,
  },
} as const;
