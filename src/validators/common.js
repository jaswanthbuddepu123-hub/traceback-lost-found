import { z } from "zod";

export const identifierSchema = z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9_-]+$/);
export const emptyObjectSchema = z.object({}).strict();
