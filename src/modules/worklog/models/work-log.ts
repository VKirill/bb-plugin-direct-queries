import { z } from "zod";

export const workLogCategorySchema = z.enum([
  "setup",
  "audit",
  "optimization",
  "negatives",
  "placements",
  "bids",
  "creatives",
  "analytics",
  "communication",
  "other",
]);

export type WorkLogCategory = z.infer<typeof workLogCategorySchema>;

export const workLogSourceSchema = z.enum(["manual", "agent", "system"]);
export type WorkLogSource = z.infer<typeof workLogSourceSchema>;

export const workLogSchema = z.object({
  id: z.string().min(1),
  clientId: z.string().min(1),
  at: z.string(),
  author: z.string().min(1),
  source: workLogSourceSchema,
  category: workLogCategorySchema,
  summary: z.string().min(1),
  details: z.string().optional(),
  durationMin: z.number().int().min(0).max(1440).optional(),
  campaignIds: z.array(z.number().int().positive()).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().optional(),
});

export type WorkLogEntry = z.infer<typeof workLogSchema>;

const isoTimestamp = z
  .string()
  .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid timestamp" })
  .transform((v) => new Date(v).toISOString());

export const workLogCreateInputSchema = z.object({
  clientId: z.string().min(1),
  at: isoTimestamp.optional(),
  author: z.string().min(1).optional(),
  source: workLogSourceSchema.optional(),
  category: workLogCategorySchema.optional(),
  summary: z.string().min(1),
  details: z.string().optional(),
  durationMin: z.number().int().min(0).max(1440).optional(),
  campaignIds: z.array(z.number().int().positive()).optional(),
});

export type WorkLogCreateInput = z.infer<typeof workLogCreateInputSchema>;

export const workLogUpdateInputSchema = z.object({
  at: isoTimestamp.optional(),
  category: workLogCategorySchema.optional(),
  summary: z.string().min(1).optional(),
  details: z.string().nullable().optional(),
  durationMin: z.number().int().min(0).max(1440).nullable().optional(),
  campaignIds: z.array(z.number().int().positive()).nullable().optional(),
});

export type WorkLogUpdateInput = z.infer<typeof workLogUpdateInputSchema>;
