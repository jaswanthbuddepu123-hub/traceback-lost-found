import test from "node:test";
import assert from "node:assert/strict";
import {
  ITEM_TRANSITIONS,
  CLAIM_TRANSITIONS,
  MAX_ATTEMPTS,
  canTransitionItem,
  canTransitionClaim,
  gradeToPoints,
  evaluateVerificationPass,
  canAttemptVerification,
  applyVerificationResult
} from "../src/domain/stateMachine.js";

test("ITEM_TRANSITIONS and CLAIM_TRANSITIONS allow valid edges and reject illegal ones", () => {
  assert.equal(MAX_ATTEMPTS, 3);

  for (const [from, targets] of Object.entries(ITEM_TRANSITIONS)) {
    for (const to of targets) {
      assert.equal(canTransitionItem(from, to), true);
    }
  }
  for (const [from, targets] of Object.entries(CLAIM_TRANSITIONS)) {
    for (const to of targets) {
      assert.equal(canTransitionClaim(from, to), true);
    }
  }

  assert.equal(canTransitionItem("Reported", "Handed_Over"), false);
  assert.equal(canTransitionItem("Handed_Over", "Triaged"), false);
  assert.equal(canTransitionClaim("Pending_Questions", "Completed"), false);
  assert.equal(canTransitionClaim("Rejected_Locked", "Verifying"), false);
});

test("evaluateVerificationPass enforces single rule: >=2 MATCH and >=2.0 points", () => {
  assert.deepEqual(evaluateVerificationPass(["MATCH", "MATCH", "MISMATCH"]), {
    passed: true,
    matchCount: 2,
    totalPoints: 2
  });
  assert.deepEqual(evaluateVerificationPass(["MATCH", "MATCH", "MATCH"]), {
    passed: true,
    matchCount: 3,
    totalPoints: 3
  });
  // 2.0 points total, but only 1 MATCH -> MUST FAIL
  assert.deepEqual(evaluateVerificationPass(["MATCH", "PARTIAL", "PARTIAL"]), {
    passed: false,
    matchCount: 1,
    totalPoints: 2
  });
  assert.deepEqual(evaluateVerificationPass(["PARTIAL", "PARTIAL", "PARTIAL"]), {
    passed: false,
    matchCount: 0,
    totalPoints: 1.5
  });

  assert.throws(() => evaluateVerificationPass(["MATCH", "MATCH"]), RangeError);
  assert.throws(() => evaluateVerificationPass(["MATCH", "MATCH", "MATCH", "MATCH"]), RangeError);
  assert.throws(() => gradeToPoints("MAYBE"), TypeError);
});

test("applyVerificationResult handles attempts 1, 2, 3 and prevents retries once locked or verified", () => {
  let claim = { state: "Verifying", attemptsUsed: 0 };
  assert.equal(canAttemptVerification(claim), true);

  claim = applyVerificationResult(claim, false);
  assert.deepEqual(claim, { state: "Verifying", attemptsUsed: 1, attemptsRemaining: 2 });
  assert.equal(canAttemptVerification(claim), true);

  claim = applyVerificationResult(claim, false);
  assert.deepEqual(claim, { state: "Verifying", attemptsUsed: 2, attemptsRemaining: 1 });
  assert.equal(canAttemptVerification(claim), true);

  claim = applyVerificationResult(claim, false);
  assert.deepEqual(claim, { state: "Rejected_Locked", attemptsUsed: 3, attemptsRemaining: 0 });
  assert.equal(canAttemptVerification(claim), false);
  assert.throws(() => applyVerificationResult(claim, true));

  const verifiedClaim = applyVerificationResult({ state: "Verifying", attemptsUsed: 0 }, true);
  assert.deepEqual(verifiedClaim, { state: "Verified", attemptsUsed: 1, attemptsRemaining: 2 });
  assert.equal(canAttemptVerification(verifiedClaim), false);
  assert.equal(canAttemptVerification({ state: "Handover_Scheduled", attemptsUsed: 1 }), false);
  assert.equal(canAttemptVerification({ state: "Completed", attemptsUsed: 1 }), false);
});
