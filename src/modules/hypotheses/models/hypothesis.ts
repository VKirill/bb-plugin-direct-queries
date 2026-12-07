import { z } from "zod";
import { metricsSchema } from "./metrics.ts";

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "badPeriod");

export const hypothesisStatusSchema = z.enum([
  "testing",
  "worked",
  "failed",
  "cancelled",
]);
export type HypothesisStatus = z.infer<typeof hypothesisStatusSchema>;

export const hypothesisCloseStatusSchema = z.enum([
  "worked",
  "failed",
  "cancelled",
]);
export type HypothesisCloseStatus = z.infer<typeof hypothesisCloseStatusSchema>;

export const windowSchema = z
  .object({
    from: isoDay,
    to: isoDay,
  })
  .refine((w) => w.from <= w.to, { message: "badPeriod" });
export type HypothesisWindow = z.infer<typeof windowSchema>;

const workLogIdSchema = z.union([z.string().min(1), z.number().int()]).transform(String);

export const hypothesisSchema = z.object({
  id: z.string().min(1),
  clientId: z.string().min(1),
  title: z.string().min(1),
  idea: z.string().default(""),
  changeSummary: z.string().default(""),
  campaignIds: z.array(z.number().int()).default([]),
  workLogIds: z.array(workLogIdSchema).default([]),
  changeIds: z.array(z.number().int()).default([]),
  before: windowSchema.optional(),
  after: windowSchema.optional(),
  status: hypothesisStatusSchema,
  conclusion: z.string().default(""),
  metricsBefore: metricsSchema.optional(),
  metricsAfter: metricsSchema.optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  closedAt: z.string().optional(),
});

export type Hypothesis = z.infer<typeof hypothesisSchema>;

export const hypothesisCreateInputSchema = z.object({
  id: z.string().min(1).optional(),
  clientId: z.string().min(1),
  title: z.string().min(1),
  idea: z.string().default(""),
  changeSummary: z.string().default(""),
  campaignIds: z.array(z.number().int()).default([]),
  workLogIds: z.array(workLogIdSchema).default([]),
  changeIds: z.array(z.number().int()).default([]),
  before: windowSchema.optional(),
  after: windowSchema.optional(),
  conclusion: z.string().default(""),
});
export type HypothesisCreateInput = z.input<typeof hypothesisCreateInputSchema>;

export const hypothesisUpdateInputSchema = z.object({
  title: z.string().min(1).optional(),
  idea: z.string().optional(),
  changeSummary: z.string().optional(),
  campaignIds: z.array(z.number().int()).optional(),
  workLogIds: z.array(workLogIdSchema).optional(),
  changeIds: z.array(z.number().int()).optional(),
  before: windowSchema.nullable().optional(),
  after: windowSchema.nullable().optional(),
  conclusion: z.string().optional(),
});
export type HypothesisUpdateInput = z.infer<typeof hypothesisUpdateInputSchema>;
