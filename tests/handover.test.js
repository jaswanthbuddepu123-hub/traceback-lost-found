import test from "node:test";
import assert from "node:assert/strict";
import { confirm, schedule } from "../src/agents/handoverAgent.js";
import { derivePin } from "../src/domain/pin.js";
import { FakeRepository } from "./helpers/fakes.js";

async function setup(state = "Verified") {
  const repository = new FakeRepository();
  await repository.createItem({
    id: "L-hand", polarity: "LOST", reporterUid: "claimant",
    state: "Claim_Verified", createdAt: 1
  });
  await repository.createItem({
    id: "F-hand", polarity: "FOUND", reporterUid: "finder",
    state: "Claim_Verified", createdAt: 2
  });
  const claim = {
    id: "claim-hand", lostItemId: "L-hand", foundItemId: "F-hand",
    claimantUid: "claimant", finderUid: "finder", state,
    pinAttempts: 0, attemptsUsed: 0, maxAttempts: 3
  };
  await repository.saveClaim(claim);
  return { repository, claim, deps: { repository, pinSecret: "test-pin-secret" } };
}

test("finder can schedule a verified claim, but notifications do not include a PIN", async () => {
  const context = await setup();
  const result = await schedule({
    user: { uid: "finder", role: "user" }, claimId: context.claim.id,
    pickupLocation: "Help desk", pickupWindow: "Tomorrow afternoon"
  }, context.deps, 10);
  assert.equal(result.state, "Handover_Scheduled");
  const claimantNotice = [...context.repository.notifications.values()].find((notice) => notice.recipientUid === "claimant");
  assert.match(claimantNotice.message, /Help desk/);
  assert.doesNotMatch(JSON.stringify(claimantNotice), /\b\d{6}\b/);
});

test("PIN confirmation completes the claim and both item transitions atomically", async () => {
  const context = await setup("Handover_Scheduled");
  const pin = derivePin(context.deps.pinSecret, context.claim.id);
  const result = await confirm({
    user: { uid: "finder", role: "user" }, claimId: context.claim.id, pin
  }, context.deps, 20);
  assert.equal(result.state, "Completed");
  assert.equal((await context.repository.getClaim(context.claim.id)).state, "Completed");
  assert.equal((await context.repository.getItem("L-hand")).state, "Handed_Over");
  assert.equal((await context.repository.getItem("F-hand")).state, "Handed_Over");
});

test("five failed PIN attempts lock out even a subsequent correct PIN", async () => {
  const context = await setup("Handover_Scheduled");
  const request = (pin) => confirm({
    user: { uid: "finder", role: "user" }, claimId: context.claim.id, pin
  }, context.deps, 30);
  for (let index = 0; index < 5; index += 1) {
    await assert.rejects(request("000000"), (error) => error.statusCode === 400);
  }
  const correctPin = derivePin(context.deps.pinSecret, context.claim.id);
  await assert.rejects(request(correctPin), (error) => error.statusCode === 423);
});
