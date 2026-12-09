import crypto from "node:crypto";
import { z } from "zod";
import { applyVerificationResult, canAttemptVerification, canTransitionClaim, canTransitionItem, evaluateVerificationPass } from "../domain/stateMachine.js";
import { notify } from "./notificationAgent.js";
import { startClaimSchema, verifyAnswersSchema } from "../validators/claimValidator.js";

const ACTIVE_CLAIM_STATES = new Set(["Pending_Questions", "Verifying", "Verified", "Handover_Scheduled"]);
const FALLBACK_QUESTIONS = Object.freeze([
  Object.freeze({ id: "q1", prompt: "Describe any unique markings, stickers, or wear on the item." }),
  Object.freeze({ id: "q2", prompt: "What specific contents or attachments were with the item?" }),
  Object.freeze({ id: "q3", prompt: "Describe any subtle damage or personalization on the item." })
]);

function failure(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  error.publicMessage = message;
  return error;
}

function validate(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) throw failure(400, "INVALID_INPUT", result.error.issues[0]?.message || "Invalid request.");
  return result.data;
}

function normalizeWords(value) {
  return [...new Set((String(value).toLowerCase().match(/[a-z0-9]+/g) || []))];
}

function fallbackGrade(hiddenTraits, answers) {
  const traits = hiddenTraits.map(normalizeWords).filter((words) => words.length > 0);
  const evaluations = answers.map((answer, index) => {
    const answerWords = new Set(normalizeWords(answer));
    let bestRatio = 0;
    for (const traitWords of traits) {
      const overlap = traitWords.filter((word) => answerWords.has(word)).length;
      bestRatio = Math.max(bestRatio, overlap / traitWords.length);
    }
    const verdict = bestRatio === 1 ? "MATCH" : bestRatio >= 0.6 ? "PARTIAL" : "MISMATCH";
    return {
      questionId: `q${index + 1}`,
      verdict,
      internalReason: "Conservative keyword-overlap fallback."
    };
  });
  return evaluations;
}

function responseMessage(state, attemptsRemaining) {
  if (state === "Verified") {
    return "Ownership verified. Show your 6-digit recovery PIN at the pickup desk to collect your item.";
  }
  if (state === "Rejected_Locked") {
    return "Verification locked after 3 unsuccessful attempts. For owner safety, further attempts on this item are blocked and helpdesk staff have been notified.";
  }
  const attemptWord = attemptsRemaining === 1 ? "attempt" : "attempts";
  return `Verification unsuccessful — ${attemptsRemaining} ${attemptWord} remaining. Double-check your answers and try again.`;
}

function normalizeQuestionResult(value) {
  const schema = z.object({
    questions: z.array(z.object({
      id: z.string().min(1).max(50),
      prompt: z.string().trim().min(10).max(300)
    }).strict()).length(3)
  }).strict();
  const result = schema.safeParse(value);
  return result.success ? result.data.questions.map(({ id, prompt }) => ({ id, prompt })) : null;
}

function normalizeEvaluations(value, questions) {
  const schema = z.object({
    evaluations: z.array(z.object({
      questionId: z.string().min(1).max(50),
      verdict: z.enum(["MATCH", "PARTIAL", "MISMATCH"]),
      internalReason: z.string().trim().min(1).max(500)
    }).strict()).length(3)
  }).strict();
  const result = schema.safeParse(value);
  if (!result.success) return null;
  const byId = new Map(result.data.evaluations.map((evaluation) => [evaluation.questionId, evaluation]));
  if (questions.some((question) => !byId.has(question.id))) return null;
  return questions.map((question) => byId.get(question.id));
}

async function moveItem(itemId, targetState, repository) {
  const item = await repository.getItem(itemId);
  if (!item || item.state === targetState) return item;
  if (!canTransitionItem(item.state, targetState)) {
    throw failure(409, "ILLEGAL_TRANSITION", "The item cannot move to the requested state.");
  }
  return repository.updateItemState(itemId, targetState);
}

export async function startClaim({ user, foundItemId, lostItemId }, deps = {}, now = Date.now()) {
  const input = validate(startClaimSchema, { foundItemId, ...(lostItemId ? { lostItemId } : {}) });
  const repository = deps.repository || deps.firestore;
  if (!repository) throw new TypeError("Claim repository is required.");
  const found = await repository.getItem(input.foundItemId);
  if (!found || found.polarity !== "FOUND") throw failure(404, "NOT_FOUND", "Found item not found.");

  const matches = await repository.listMatches();
  const lostItems = await repository.listItems({ polarity: "LOST" });
  const eligibleMatch = input.lostItemId
    ? null
    : matches.find((entry) => entry.foundItemId === found.id &&
      entry.lostReporterUid === user.uid &&
      (entry.tier === "High" || (entry.tier === "Medium" && entry.status === "Promoted")));
  const lostItem = input.lostItemId
    ? await repository.getItem(input.lostItemId)
    : lostItems.find((item) => item.id === eligibleMatch?.lostItemId && item.reporterUid === user.uid);
  if (!lostItem || lostItem.polarity !== "LOST") throw failure(403, "FORBIDDEN", "A matching lost item is required.");
  if (user.role !== "staff" && lostItem.reporterUid !== user.uid) {
    throw failure(403, "FORBIDDEN", "You can only verify a match for your own lost item.");
  }

  const match = matches.find((entry) =>
    entry.foundItemId === found.id &&
    entry.lostItemId === lostItem.id &&
    (entry.tier === "High" || (entry.tier === "Medium" && entry.status === "Promoted"))
  );
  if (!match) throw failure(403, "FORBIDDEN", "A matched or selected item pair is required.");

  const claimantUid = lostItem.reporterUid;
  const locked = (await repository.listClaims()).some((claim) =>
    claim.claimantUid === claimantUid && claim.foundItemId === found.id && claim.state === "Rejected_Locked"
  );
  if (locked) throw failure(423, "CLAIM_LOCKED", "This claim is locked after 3 failed attempts.");

  const existing = await repository.findActiveClaim(claimantUid, found.id);
  if (existing) return { claim: existing, created: false };

  if (found.state === "Claim_Verified" || found.state === "Handed_Over") {
    throw failure(409, "ITEM_UNAVAILABLE", "This item is already being returned or has been handed over.");
  }
  if (found.state !== "Candidate_Matched" && !(user.role === "staff" && found.state === "Triaged")) {
    throw failure(403, "FORBIDDEN", "This item is not available for verification.");
  }

  const secret = await repository.getItemSecret(found.id);
  const hiddenTraits = Array.isArray(secret?.hiddenTraits)
    ? secret.hiddenTraits.filter((trait) => typeof trait === "string" && trait.trim())
    : [];
  if (!hiddenTraits.length) {
    throw failure(409, "STAFF_VERIFICATION_REQUIRED", "This item needs staff to verify ownership in person.");
  }

  let questions = null;
  try {
    questions = normalizeQuestionResult(await deps.gemini?.generateQuestions?.(hiddenTraits, found.category));
  } catch {
    questions = null;
  }
  if (!questions) questions = FALLBACK_QUESTIONS.map((question) => ({ ...question }));
  if (!canTransitionClaim("Pending_Questions", "Verifying")) {
    throw failure(409, "ILLEGAL_TRANSITION", "This claim cannot be started.");
  }

  const claim = {
    id: crypto.randomUUID(),
    matchId: match.id,
    foundItemId: found.id,
    lostItemId: lostItem.id,
    claimantUid,
    finderUid: found.reporterUid,
    state: "Pending_Questions",
    questions,
    attemptsUsed: 0,
    maxAttempts: 3,
    attemptHistory: [],
    pinAttempts: 0,
    pickupLocation: null,
    pickupWindow: null,
    createdAt: now,
    updatedAt: now
  };
  const result = await repository.createClaimIfNoActive(claim);
  if (!result.created) return { claim: result.claim, created: false };
  const updated = await repository.updateClaim(claim.id, { state: "Verifying", updatedAt: now });
  return { claim: updated, created: true };
}

export async function submitAnswers({ user, claimId, answers }, deps = {}, now = Date.now()) {
  const input = validate(verifyAnswersSchema, { answers });
  const repository = deps.repository || deps.firestore;
  const claim = await repository.getClaim(claimId);
  if (!claim) throw failure(404, "NOT_FOUND", "Claim not found.");
  if (claim.claimantUid !== user.uid) throw failure(403, "FORBIDDEN", "You do not have permission.");
  if (claim.state === "Rejected_Locked") throw failure(423, "CLAIM_LOCKED", "This claim is locked after 3 failed attempts.");
  if (claim.state !== "Verifying") throw failure(409, "INVALID_STATE", "This claim is not accepting answers.");
  if (!canAttemptVerification(claim)) throw failure(423, "CLAIM_LOCKED", "This claim is locked after 3 failed attempts.");

  const secret = await repository.getItemSecret(claim.foundItemId);
  const hiddenTraits = Array.isArray(secret?.hiddenTraits)
    ? secret.hiddenTraits.filter((trait) => typeof trait === "string" && trait.trim())
    : [];
  if (!hiddenTraits.length) {
    throw failure(503, "VERIFICATION_UNAVAILABLE", "Verification check could not run right now—no attempt was used. Please retry.");
  }

  let evaluations = null;
  let usedGemini = false;
  try {
    const result = await deps.gemini?.gradeAnswers?.(hiddenTraits, claim.questions, input.answers);
    evaluations = normalizeEvaluations(result, claim.questions);
    usedGemini = Boolean(evaluations);
  } catch {
    evaluations = null;
  }
  if (!evaluations) {
    if (input.answers.every((answer) => normalizeWords(answer).length === 0)) {
      throw failure(503, "VERIFICATION_UNAVAILABLE", "Verification check could not run right now—no attempt was used. Please retry.");
    }
    evaluations = fallbackGrade(hiddenTraits, input.answers);
  }

  const verdicts = evaluations.map((evaluation) => evaluation.verdict);
  const internalReasons = evaluations.map((evaluation) => evaluation.internalReason);
  const { passed } = evaluateVerificationPass(verdicts);
  let updatedClaim;
  try {
    updatedClaim = await repository.recordClaimAttempt(claim.id, { passed, verdicts, internalReasons, now });
  } catch (error) {
    if (error.statusCode === 423 || error.statusCode === 409) throw failure(error.statusCode, "CLAIM_STATE_CHANGED", error.message);
    throw error;
  }
  if (!updatedClaim) throw failure(404, "NOT_FOUND", "Claim not found.");

  const found = await repository.getItem(claim.foundItemId);
  if (updatedClaim.state === "Verified") {
    await moveItem(claim.lostItemId, "Claim_Verified", repository);
    await moveItem(claim.foundItemId, "Claim_Verified", repository);
    await notify({ eventType: "VERIFICATION_PASSED", recipientUid: claim.claimantUid, itemIds: [claim.foundItemId], claimId: claim.id }, { repository }, now);
    await notify({ eventType: "HANDOVER_READY", recipientUid: found.reporterUid, itemIds: [claim.foundItemId], claimId: claim.id }, { repository }, now);
    await repository.addAgentLog({
      agentName: "VerificationAgent",
      action: "VERIFICATION_PASSED",
      itemId: claim.foundItemId,
      claimId: claim.id,
      usedGemini,
      summary: "Claimant passed the private ownership check.",
      createdAt: now
    });
  } else if (updatedClaim.state === "Rejected_Locked") {
    await notify({ eventType: "CLAIM_LOCKED", recipientUid: claim.claimantUid, itemIds: [claim.foundItemId], claimId: claim.id }, { repository }, now);
    await notify({ eventType: "CLAIM_LOCKED", recipientUid: "STAFF_DESK", itemIds: [claim.foundItemId], claimId: claim.id }, { repository }, now);
    const otherActive = (await repository.listClaims()).some((other) =>
      other.id !== claim.id &&
      other.foundItemId === claim.foundItemId &&
      ACTIVE_CLAIM_STATES.has(other.state)
    );
    if (!otherActive && found?.state === "Candidate_Matched" && canTransitionItem(found.state, "Triaged")) {
      await repository.updateItemState(found.id, "Triaged");
    }
    await repository.addAgentLog({
      agentName: "VerificationAgent",
      action: "CLAIM_LOCKED",
      itemId: claim.foundItemId,
      claimId: claim.id,
      usedGemini,
      summary: "Claim locked after the maximum failed ownership attempts.",
      createdAt: now
    });
  } else {
    await notify({ eventType: "VERIFICATION_FAILED", recipientUid: claim.claimantUid, itemIds: [claim.foundItemId], claimId: claim.id }, { repository }, now);
    await repository.addAgentLog({
      agentName: "VerificationAgent",
      action: "VERIFICATION_FAILED",
      itemId: claim.foundItemId,
      claimId: claim.id,
      usedGemini,
      summary: "Ownership check did not pass; attempts remain.",
      createdAt: now
    });
  }

  return {
    claimId: claim.id,
    state: updatedClaim.state,
    passed: updatedClaim.state === "Verified",
    attemptsRemaining: Math.max(0, updatedClaim.maxAttempts - updatedClaim.attemptsUsed),
    message: responseMessage(updatedClaim.state, Math.max(0, updatedClaim.maxAttempts - updatedClaim.attemptsUsed))
  };
}

export const runStartClaim = startClaim;
export const runSubmitAnswers = submitAnswers;
