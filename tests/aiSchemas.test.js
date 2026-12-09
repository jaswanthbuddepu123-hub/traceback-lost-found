import test from "node:test";
import assert from "node:assert/strict";
import { intakeProfileSchema, matchComparisonSchema, questionsSchema, gradingSchema } from "../src/validators/aiSchemas.js";

test("AI schemas accept valid data and reject invalid ranges and lengths", () => {
  assert.equal(intakeProfileSchema.safeParse({ category: "Electronics", tags: ["black"], publicSummary: "A sanitized public summary.", hiddenTraits: ["green sticker"] }).success, true);
  assert.equal(intakeProfileSchema.safeParse({ category: "Electronics", tags: [], publicSummary: "A sanitized public summary.", hiddenTraits: [] }).success, false);
  assert.equal(matchComparisonSchema.safeParse({ imageScore: 1.1, descriptionScore: 0.5, rationale: "Reason" }).success, false);
  assert.equal(questionsSchema.safeParse({ questions: [{ id: "q1", prompt: "What marking is under the item?" }, { id: "q2", prompt: "What marking is under the item?" }] }).success, false);
  assert.equal(gradingSchema.safeParse({ evaluations: [{ questionId: "q1", verdict: "MATCH", internalReason: "Direct match" }, { questionId: "q2", verdict: "PARTIAL", internalReason: "Partial" }, { questionId: "q3", verdict: "MISMATCH", internalReason: "No match" }] }).success, true);
});
