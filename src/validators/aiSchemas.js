import { z } from "zod";
import { CATEGORIES } from "./itemValidator.js";

export const intakeProfileSchema = z.object({
  category: z.enum(CATEGORIES),
  tags: z.array(z.string().trim().min(1).max(40)).min(1).max(10),
  publicSummary: z.string().trim().min(10).max(500),
  hiddenTraits: z.array(z.string().trim().min(1).max(200)).min(0).max(3)
}).strict();

export const matchComparisonSchema = z.object({
  imageScore: z.number().min(0).max(1).nullable(),
  descriptionScore: z.number().min(0).max(1),
  rationale: z.string().trim().min(1).max(200)
}).strict();

export const questionsSchema = z.object({
  questions: z.array(z.object({
    id: z.string().min(1).max(50),
    prompt: z.string().trim().min(10).max(300)
  }).strict()).length(3)
}).strict();

export const gradingSchema = z.object({
  evaluations: z.array(z.object({
    questionId: z.string().min(1).max(50),
    verdict: z.enum(["MATCH", "PARTIAL", "MISMATCH"]),
    internalReason: z.string().trim().min(1).max(500)
  }).strict()).length(3)
}).strict();
