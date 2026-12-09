export const MAX_ATTEMPTS = 3;

export const ITEM_TRANSITIONS = Object.freeze({
  Reported: Object.freeze(["Triaged"]),
  Triaged: Object.freeze(["Candidate_Matched", "Closed_Expired"]),
  Candidate_Matched: Object.freeze(["Claim_Verified", "Triaged", "Closed_Expired"]),
  Claim_Verified: Object.freeze(["Handed_Over", "Closed_Expired"]),
  Handed_Over: Object.freeze([]),
  Closed_Expired: Object.freeze([])
});

export const CLAIM_TRANSITIONS = Object.freeze({
  Pending_Questions: Object.freeze(["Verifying"]),
  Verifying: Object.freeze(["Verifying", "Verified", "Rejected_Locked"]),
  Verified: Object.freeze(["Handover_Scheduled"]),
  Rejected_Locked: Object.freeze([]),
  Handover_Scheduled: Object.freeze(["Completed"]),
  Completed: Object.freeze([])
});

const TERMINAL_OR_LOCKED_CLAIM_STATES = new Set([
  "Rejected_Locked",
  "Verified",
  "Handover_Scheduled",
  "Completed"
]);

export function canTransitionItem(from, to) {
  const allowed = ITEM_TRANSITIONS[from];
  return Boolean(allowed && allowed.includes(to));
}

export function canTransitionClaim(from, to) {
  const allowed = CLAIM_TRANSITIONS[from];
  return Boolean(allowed && allowed.includes(to));
}

export function gradeToPoints(verdict) {
  switch (verdict) {
    case "MATCH":
      return 1;
    case "PARTIAL":
      return 0.5;
    case "MISMATCH":
      return 0;
    default:
      throw new TypeError(`Unknown verification verdict: ${String(verdict)}`);
  }
}

/**
 * Evaluates 3 ownership question verdicts using the single unified rule:
 * at least 2 of 3 answers are MATCH AND totalPoints >= 2.0.
 */
export function evaluateVerificationPass(verdicts) {
  if (!Array.isArray(verdicts) || verdicts.length !== 3) {
    throw new RangeError("verdicts must be an array of exactly 3 items.");
  }

  let matchCount = 0;
  let totalPoints = 0;

  for (const verdict of verdicts) {
    if (verdict === "MATCH") {
      matchCount += 1;
    }
    totalPoints += gradeToPoints(verdict);
  }

  const passed = matchCount >= 2 && totalPoints >= 2.0;
  return { passed, matchCount, totalPoints };
}

export function canAttemptVerification(claim) {
  if (!claim || typeof claim !== "object") {
    return false;
  }
  if (TERMINAL_OR_LOCKED_CLAIM_STATES.has(claim.state)) {
    return false;
  }
  const attemptsUsed = claim.attemptsUsed ?? 0;
  return attemptsUsed < MAX_ATTEMPTS;
}

export function applyVerificationResult(claim, passed) {
  if (!canAttemptVerification(claim)) {
    throw new Error(`Claim cannot be verified in state "${claim?.state}".`);
  }

  const nextAttemptsUsed = (claim.attemptsUsed ?? 0) + 1;

  if (passed) {
    return {
      state: "Verified",
      attemptsUsed: nextAttemptsUsed,
      attemptsRemaining: Math.max(0, MAX_ATTEMPTS - nextAttemptsUsed)
    };
  }

  if (nextAttemptsUsed >= MAX_ATTEMPTS) {
    return {
      state: "Rejected_Locked",
      attemptsUsed: nextAttemptsUsed,
      attemptsRemaining: 0
    };
  }

  return {
    state: "Verifying",
    attemptsUsed: nextAttemptsUsed,
    attemptsRemaining: MAX_ATTEMPTS - nextAttemptsUsed
  };
}
