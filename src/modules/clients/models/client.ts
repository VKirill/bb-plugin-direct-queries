import { z } from "zod";
import { siteProfileSchema } from "../../../../model.ts";

export const clientStatusSchema = z.enum(["active", "onboarding", "paused", "archived"]);
export type ClientStatus = z.infer<typeof clientStatusSchema>;

export const clientLinksSchema = z.object({
  site: z.string().optional(),
  sheet: z.string().optional(),
  crm: z.string().optional(),
  chat: z.string().optional(),
  folder: z.string().optional(),
});
export type ClientLinks = z.infer<typeof clientLinksSchema>;

export const clientSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  status: clientStatusSchema.default("active"),
  monthlyBudget: z.number().nonnegative().optional(),
  targetCpa: z.number().nonnegative().optional(),
  contacts: z.string().optional(),
  agreements: z.string().optional(),
  links: clientLinksSchema.default({}),
  notes: z.string().optional(),
  profile: siteProfileSchema.optional(),
  directAccountId: z.string().optional(),
  directClientLogin: z.string().optional(),
  campaignIds: z.array(z.number().int().positive()).optional(),
  campaignNameContains: z.string().optional(),
  metrikaAccountId: z.string().optional(),
  metrikaCounterId: z.number().int().positive().optional(),
  metrikaGoalIds: z.array(z.number().int().positive()).optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});
export type ClientRecord = z.infer<typeof clientSchema>;

export const clientProjectLinkSchema = z.object({
  projectId: z.string().min(1),
  clientId: z.string().min(1),
  linkedAt: z.string().min(1),
});
export type ClientProjectLink = z.infer<typeof clientProjectLinkSchema>;
