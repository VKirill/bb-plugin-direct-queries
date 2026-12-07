import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { changelogResultSchema, changelogStreamSchema } from "./models/changelog.ts";
import {
  workLogCategorySchema,
  workLogCreateInputSchema,
  workLogSchema,
  workLogUpdateInputSchema,
} from "./models/work-log.ts";

export const worklogRpcContract = defineRpcContract({
  "worklog.list": {
    input: z.object({
      clientId: z.string().min(1),
      since: z.string().optional(),
      until: z.string().optional(),
      category: workLogCategorySchema.optional(),
      limit: z.number().int().positive().max(500).optional(),
    }),
    output: z.array(workLogSchema),
  },
  "worklog.add": {
    input: z.object({
      entry: workLogCreateInputSchema,
      actor: z.string().optional(),
    }),
    output: workLogSchema,
  },
  "worklog.update": {
    input: z.object({
      id: z.string().min(1),
      patch: workLogUpdateInputSchema,
      actor: z.string().optional(),
    }),
    output: workLogSchema.nullable(),
  },
  "worklog.remove": {
    input: z.object({
      id: z.string().min(1),
      actor: z.string().optional(),
    }),
    output: z.object({ removed: z.boolean() }),
  },
  "changelog.list": {
    input: z.object({
      clientId: z.string().min(1),
      since: z.string().optional(),
      until: z.string().optional(),
      streams: z.array(changelogStreamSchema).optional(),
      limit: z.number().int().positive().max(500).optional(),
    }),
    output: changelogResultSchema,
  },
});
