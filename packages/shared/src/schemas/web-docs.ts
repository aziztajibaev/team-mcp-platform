import { z } from "zod";

export const upsertWebDocSchema = z.object({
  sourceId: z.string().uuid(),
  path: z.string().min(1).max(512),
  title: z.string().min(1).max(400),
  content: z.string().max(2_000_000),
  tags: z.array(z.string()).optional(),
  kind: z.enum(["doc", "rule"]).optional(),
});

export type UpsertWebDocBody = z.infer<typeof upsertWebDocSchema>;

export const deleteWebDocSchema = z.object({
  sourceId: z.string().uuid(),
  path: z.string().min(1).max(512),
});
