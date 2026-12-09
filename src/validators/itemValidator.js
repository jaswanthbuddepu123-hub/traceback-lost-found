import { z } from "zod";
import { ZONES } from "../config/zones.js";
import { identifierSchema } from "./common.js";

export const CATEGORIES = Object.freeze(["Electronics", "Wallet/ID", "Keys", "Bags", "Bottle/Gear", "Documents", "Other"]);
export const POLARITIES = Object.freeze(["LOST", "FOUND"]);
export const ITEM_STATES = Object.freeze(["Reported", "Triaged", "Candidate_Matched", "Claim_Verified", "Handed_Over", "Closed_Expired"]);

const titleSchema = z.string().trim().min(3, "Enter a short title (3–80 characters).").max(80, "Enter a short title (3–80 characters).");
const descriptionSchema = z.string().trim().min(10, "Describe the item in at least 10 characters.").max(500);

export const itemValidator = z.object({
  polarity: z.enum(POLARITIES),
  title: titleSchema,
  category: z.enum(CATEGORIES),
  description: descriptionSchema,
  zoneId: z.enum(ZONES.map((zone) => zone.id), { error: "Choose a valid campus zone." }),
  eventTimestamp: z.number().int(),
  privateFinderNote: z.string().trim().min(0).max(300).optional()
}).strict().superRefine((value, ctx) => {
  const now = Date.now();
  if (value.eventTimestamp > now) {
    ctx.addIssue({ code: "custom", path: ["eventTimestamp"], message: "Lost time cannot be in the future." });
  }
  if (value.eventTimestamp < now - 30 * 24 * 60 * 60 * 1000) {
    ctx.addIssue({ code: "custom", path: ["eventTimestamp"], message: "The report time cannot be older than 30 days." });
  }
  if (value.polarity === "LOST" && value.privateFinderNote !== undefined) {
    ctx.addIssue({ code: "custom", path: ["privateFinderNote"], message: "Private finder notes are only allowed for found items." });
  }
});

export const itemReportSchema = itemValidator;

export const itemQuerySchema = z.object({
  polarity: z.enum(["LOST", "FOUND"]).optional(),
  category: z.enum(CATEGORIES).optional(),
  state: z.enum(ITEM_STATES).optional(),
  mineOnly: z.enum(["true", "false"]).optional().transform((value) => value === "true"),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: identifierSchema.optional()
}).strict();
