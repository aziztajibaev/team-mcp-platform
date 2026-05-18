import { z } from "zod";

export const createTeamBodySchema = z.object({
  slug: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "faqat kichik harf, raqam va defis"),
  displayName: z.string().min(1).max(200),
});

export type CreateTeamBody = z.infer<typeof createTeamBodySchema>;

export const syncSourceParamsSchema = z.object({
  sourceId: z.string().uuid(),
});

export const searchDocsToolSchema = z.object({
  query: z.string().min(1),
  sourceId: z.string().uuid().optional(),
  tags: z.array(z.string()).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

export const githubRepoRefSchema = z.object({
  owner: z.string().min(1),
  repo: z.string().min(1),
});
