import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { clientAuditEntrySchema } from "./models/audit.ts";
import { clientBriefSchema } from "./models/brief.ts";
import {
  clientLinksSchema,
  clientProjectLinkSchema,
  clientSchema,
  clientStatusSchema,
} from "./models/client.ts";
import { siteProfileSchema } from "../../../model.ts";

export const clientWithProjectsSchema = clientSchema.extend({
  projectIds: z.array(z.string()),
});

export const clientDetailSchema = z
  .object({
    client: clientSchema,
    projectIds: z.array(z.string()),
    passportProjectId: z.string().optional(),
  })
  .nullable();

export const clientSaveInputSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().min(1).optional(),
  status: clientStatusSchema.optional(),
  monthlyBudget: z.number().nonnegative().nullish(),
  targetCpa: z.number().nonnegative().nullish(),
  contacts: z.string().nullish(),
  agreements: z.string().nullish(),
  links: clientLinksSchema.optional(),
  notes: z.string().nullish(),
  profile: siteProfileSchema.nullish(),
  directAccountId: z.string().nullish(),
  directClientLogin: z.string().nullish(),
  campaignIds: z.array(z.number().int().positive()).nullish(),
  campaignNameContains: z.string().nullish(),
  metrikaAccountId: z.string().nullish(),
  metrikaCounterId: z.number().int().positive().nullish(),
  metrikaGoalIds: z.array(z.number().int().positive()).nullish(),
});

export const clientsRpcContract = defineRpcContract({
  "clients.list": {
    input: z.object({ status: clientStatusSchema.optional() }).optional(),
    output: z.array(clientWithProjectsSchema),
  },
  "clients.get": {
    input: z.object({ clientId: z.string().min(1) }),
    output: clientDetailSchema,
  },
  "clients.save": {
    input: z.object({
      client: clientSaveInputSchema,
      actor: z.string().optional(),
      note: z.string().optional(),
    }),
    output: clientSchema,
  },
  "clients.linkProject": {
    input: z.object({
      clientId: z.string().min(1),
      projectId: z.string().min(1),
      actor: z.string().optional(),
    }),
    output: clientProjectLinkSchema,
  },
  "clients.unlinkProject": {
    input: z.object({
      projectId: z.string().min(1),
      actor: z.string().optional(),
    }),
    output: z.object({ unlinked: z.boolean() }),
  },
  "clients.audit": {
    input: z.object({
      clientId: z.string().min(1),
      since: z.string().optional(),
      until: z.string().optional(),
      limit: z.number().int().positive().max(500).optional(),
    }),
    output: z.array(clientAuditEntrySchema),
  },
  "clients.portfolio": {
    input: z.object({ includeArchived: z.boolean().optional() }).optional(),
    output: z.unknown(),
  },
  "clients.summary": {
    input: z.object({
      clientId: z.string().min(1),
      days: z.number().int().min(1).max(90).optional(),
    }),
    output: z.unknown(),
  },
  "clients.brief": {
    input: z.object({
      clientId: z.string().min(1),
      days: z.number().int().min(1).max(90).optional(),
    }),
    output: clientBriefSchema,
  },
});
