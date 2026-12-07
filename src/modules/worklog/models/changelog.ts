import { z } from "zod";

export const changelogStreamSchema = z.enum(["direct", "panel", "work"]);
export type ChangelogStream = z.infer<typeof changelogStreamSchema>;

export const changelogItemSchema = z.object({
  id: z.string(),
  stream: changelogStreamSchema,
  at: z.string(),
  actor: z.string(),
  title: z.string(),
  details: z.string().optional(),
  category: z.string().optional(),
  durationMin: z.number().int().min(0).max(1440).optional(),
  source: z.string().optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
});

export type ChangelogItem = z.infer<typeof changelogItemSchema>;

export const changelogSummarySchema = z.object({
  totalItems: z.number().int().nonnegative(),
  directCount: z.number().int().nonnegative(),
  panelCount: z.number().int().nonnegative(),
  workCount: z.number().int().nonnegative(),
  totalDurationMin: z.number().int().nonnegative(),
  workDays: z.number().int().nonnegative(),
  workByCategory: z.record(z.string(), z.number().int().nonnegative()),
  truncated: z.boolean(),
});

export type ChangelogSummary = z.infer<typeof changelogSummarySchema>;

export const changelogResultSchema = z.object({
  items: z.array(changelogItemSchema),
  summary: changelogSummarySchema,
});

export type ChangelogResult = z.infer<typeof changelogResultSchema>;
