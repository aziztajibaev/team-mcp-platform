import { z } from "zod";

/** Faqat serverda saqlanadigan Markdown manbalar */
export const webMarkdownSourceConfigSchema = z.object({}).strict();

export const sourceTypeSchema = z.enum(["web_markdown"]);

export const createSourceBodySchema = z.object({
  name: z.string().min(1),
  type: z.literal("web_markdown"),
  config: webMarkdownSourceConfigSchema.default({}),
  tags: z.array(z.string()).optional(),
});

export type CreateSourceBody = z.infer<typeof createSourceBodySchema>;
export type SourceType = z.infer<typeof sourceTypeSchema>;
