import { z } from "zod";
import { siteProfileSchema } from "../../../../model.ts";
import { hypothesisSchema } from "../../hypotheses/index.ts";
import { changelogItemSchema, changelogSummarySchema } from "../../worklog/index.ts";
import { clientLinksSchema, clientStatusSchema } from "./client.ts";

export const briefPassportSchema = z.object({
  source: z.enum(["project", "client", "none"]),
  projectId: z.string().optional(),
  profile: siteProfileSchema.nullable(),
  completeness: z
    .object({
      filled: z.number().int().nonnegative(),
      total: z.number().int().positive(),
      missing: z.array(z.string()),
    })
    .nullable(),
});

export const briefDirectConnectionSchema = z.object({
  accountId: z.string(),
  login: z.string(),
  source: z.enum(["yandex", "ohmyseo"]),
  isAgency: z.boolean(),
  clientLogin: z.string().optional(),
  campaignFilter: z.array(z.number().int().positive()).optional(),
  campaignNameContains: z.string().optional(),
});

export const briefMetrikaConnectionSchema = z.object({
  accountId: z.string(),
  login: z.string(),
  counterId: z.number().int().positive(),
  counterName: z.string().optional(),
  goals: z.array(
    z.object({
      id: z.number().int(),
      name: z.string(),
    }),
  ),
  error: z.string().optional(),
});

export const briefAutomationJobSchema = z.object({
  id: z.string(),
  title: z.string(),
  enabled: z.boolean(),
  lastStatus: z.string().optional(),
  lastDay: z.string().optional(),
});

export const briefAutomationProjectSchema = z.object({
  projectId: z.string(),
  title: z.string(),
  enabled: z.boolean(),
  jobs: z.array(briefAutomationJobSchema),
});

export const clientBriefSchema = z.object({
  schemaVersion: z.literal(1),
  generatedAt: z.string(),
  client: z.object({
    id: z.string(),
    title: z.string(),
    status: clientStatusSchema,
    sites: z.array(z.string()),
    monthlyBudget: z.number().nonnegative().optional(),
    targetCpa: z.number().nonnegative().optional(),
    contacts: z.string(),
    agreements: z.string(),
    links: clientLinksSchema,
    notes: z.string(),
  }),
  passport: briefPassportSchema,
  connections: z.object({
    direct: briefDirectConnectionSchema.nullable(),
    metrika: briefMetrikaConnectionSchema.nullable(),
  }),
  automations: z.array(briefAutomationProjectSchema),
  recentWork: z.object({
    from: z.string(),
    to: z.string(),
    summary: changelogSummarySchema,
    entries: z.array(changelogItemSchema),
  }),
  hypotheses: z.object({
    active: z.array(hypothesisSchema),
    closed: z.array(hypothesisSchema),
  }),
});

export type ClientBrief = z.infer<typeof clientBriefSchema>;
