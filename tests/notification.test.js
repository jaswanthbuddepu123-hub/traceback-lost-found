import test from "node:test";
import assert from "node:assert/strict";
import { notify, EVENT_TEMPLATES } from "../src/agents/notificationAgent.js";
import { FakeRepository } from "./helpers/fakes.js";

test("notification event types use fixed safe titles and external templates", async () => {
  const repository = new FakeRepository();
  for (const [eventType, template] of Object.entries(EVENT_TEMPLATES)) {
    const secretTrait = "HIDDEN_TRAIT_SECRET_SENTINEL";
    const notice = await notify({
      eventType,
      recipientUid: "user-1",
      itemIds: ["L-1"],
      claimId: "claim-1",
      hiddenTraits: [secretTrait],
      answers: [secretTrait],
      pin: "123456"
    }, { repository }, 12345);
    assert.equal(notice.title, template.title);
    assert.equal(notice.createdAt, 12345);
    assert.equal(notice.simulatedExternal.channel, "email_sms_simulated");
    assert.equal(JSON.stringify(notice).includes(secretTrait), false);
    assert.equal(JSON.stringify(notice).includes("123456"), false);
  }
  assert.equal(repository.logs.length, Object.keys(EVENT_TEMPLATES).length);
  assert.equal(repository.logs[0].usedGemini, false);
});

test("staff desk notifications are supported", async () => {
  const repository = new FakeRepository();
  const notice = await notify({ eventType: "CLAIM_LOCKED", recipientUid: "STAFF_DESK" }, { repository }, 1);
  assert.equal(notice.recipientUid, "STAFF_DESK");
  assert.equal(notice.title, "Ownership check locked");
});
