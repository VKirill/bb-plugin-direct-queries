import { z } from "zod";

export const clientAuditEntrySchema = z.object({
  id: z.number().int().positive().optional(),
  clientId: z.string().min(1),
  at: z.string().min(1),
  actor: z.string().min(1),
  action: z.string().min(1),
  field: z.string().optional(),
  before: z.string().optional(),
  after: z.string().optional(),
  note: z.string().optional(),
});
export type ClientAuditEntry = z.infer<typeof clientAuditEntrySchema>;

export type ClientAuditFilter = {
  clientId: string;
  since?: string;
  until?: string;
  limit?: number;
};
