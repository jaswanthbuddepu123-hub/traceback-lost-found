import { z } from "zod";

const itemId = z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9_-]+$/);
const claimId = z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9_-]+$/);

export const startClaimSchema = z.object({
  foundItemId: itemId,
  lostItemId: itemId.optional()
}).strict();

export const verifyAnswersSchema = z.object({
  answers: z.array(z.string().trim().min(1).max(300)).length(3)
}).strict();

export const scheduleHandoverSchema = z.object({
  pickupLocation: z.string().trim().min(3).max(80),
  pickupWindow: z.string().trim().min(3).max(80)
}).strict();

export const confirmHandoverSchema = z.object({
  pin: z.string().regex(/^\d{6}$/)
}).strict();

export const claimIdSchema = claimId;
