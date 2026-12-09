import test from "node:test";
import assert from "node:assert/strict";
import { startClaim, submitAnswers } from "../src/agents/verificationAgent.js";
import { FakeRepository } from "./helpers/fakes.js";

async function setupClaim(gemini = {}) {
  const repository = new FakeRepository();
  const lost = {
    id: "L-verify", polarity: "LOST", reporterUid: "claimant",
    state: "Candidate_Matched", title: "Earbuds", createdAt: 1
  };
  const found = {
    id: "F-verify", polarity: "FOUND", reporterUid: "finder",
    state: "Candidate_Matched", title: "Earbuds", category: "Electronics", createdAt: 2
  };
  await repository.createItem(lost);
  await repository.createItem(found);
  await repository.saveItemSecret(found.id, { hiddenTraits: ["green sticker inside lid", "scuffed hinge"] });
  await repository.saveMatch({
    id: `${lost.id}__${found.id}`, lostItemId: lost.id, foundItemId: found.id,
    lostReporterUid: lost.reporterUid, tier: "High", status: "Pending"
  });
  return {
    repository,
    user: { uid: lost.reporterUid, role: "user" },
    foundItemId: found.id,
    lostItemId: lost.id,
    deps: { repository, gemini }
  };
}

test("claim questions stay frozen across start retries and all three attempts", async () => {
  let generated = 0;
  const context = await setupClaim({
    async generateQuestions() {
      generated += 1;
      return { questions: [
        { id: "q1", prompt: "Describe the sticker." },
        { id: "q2", prompt: "Describe the hinge." },
        { id: "q3", prompt: "Describe any other detail." }
      ] };
    }
  });
  const first = await startClaim(context, context.deps, 10);
  const retry = await startClaim(context, context.deps, 11);
  assert.equal(first.created, true);
  assert.equal(retry.created, false);
  assert.equal(retry.claim.id, first.claim.id);
  const frozenQuestions = structuredClone(first.claim.questions);
  assert.deepEqual(retry.claim.questions, frozenQuestions);

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const result = await submitAnswers({
      user: context.user,
      claimId: first.claim.id,
      answers: ["blue notebook cover", "blue notebook cover", "blue notebook cover"]
    }, context.deps, 20 + attempt);
    assert.equal(result.attemptsRemaining, 3 - attempt);

    const saved = await context.repository.getClaim(first.claim.id);
    assert.deepEqual(saved.questions, frozenQuestions);
    if (attempt < 3) {
      const followup = await startClaim(context, context.deps, 30 + attempt);
      assert.equal(followup.created, false);
      assert.deepEqual(followup.claim.questions, frozenQuestions);
    }
  }

  assert.equal(generated, 1);
});

test("Gemini fallback verifies from hidden traits and never stores raw answers", async () => {
  const context = await setupClaim({
    async generateQuestions() { return null; },
    async gradeAnswers() { return null; }
  });
  const { claim } = await startClaim(context, context.deps, 10);
  assert.match(claim.questions[0].prompt, /unique markings/i);
  const answers = ["green sticker inside lid", "scuffed hinge", "green sticker inside lid"];
  const result = await submitAnswers({ user: context.user, claimId: claim.id, answers }, context.deps, 12);
  assert.equal(result.passed, true);
  const saved = await context.repository.getClaim(claim.id);
  assert.equal(saved.state, "Verified");
  assert.equal(JSON.stringify(saved).includes(answers[0]), false);
});

test("verification attempt recording stays within the three-attempt limit under concurrency", async () => {
  const context = await setupClaim();
  const { claim } = await startClaim(context, context.deps, 10);
  const attempts = await Promise.allSettled(Array.from({ length: 6 }, () =>
    context.repository.recordClaimAttempt(claim.id, {
      passed: false,
      verdicts: ["MISMATCH", "MISMATCH", "MISMATCH"],
      internalReasons: ["no match", "no match", "no match"],
      now: 20
    })
  ));
  const saved = await context.repository.getClaim(claim.id);
  assert.equal(saved.attemptsUsed, 3);
  assert.equal(saved.state, "Rejected_Locked");
  assert.equal(attempts.filter((attempt) => attempt.status === "fulfilled").length, 3);
});
