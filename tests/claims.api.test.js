import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { derivePin } from "../src/domain/pin.js";
import { signSession } from "../src/services/sessionService.js";
import { FakeRepository } from "./helpers/fakes.js";

test("claim verification and handover APIs enforce ownership and complete recovery", async () => {
  const repository = new FakeRepository();
  const lost = {
    id: "L-api-claim", polarity: "LOST", reporterUid: "claimant",
    state: "Candidate_Matched", title: "Earbuds", createdAt: 1
  };
  const found = {
    id: "F-api-claim", polarity: "FOUND", reporterUid: "finder",
    state: "Candidate_Matched", title: "Earbuds", category: "Electronics", createdAt: 2
  };
  await repository.createItem(lost);
  await repository.createItem(found);
  await repository.saveItemSecret(found.id, { hiddenTraits: ["green sticker inside lid"] });
  await repository.saveMatch({
    id: `${lost.id}__${found.id}`, lostItemId: lost.id, foundItemId: found.id,
    lostReporterUid: lost.reporterUid, tier: "High", status: "Pending"
  });
  const sessionSecret = "claims-api-test-secret";
  const pinSecret = "claims-api-pin-secret";
  const app = createApp({
    repository, sessionSecret, pinSecret,
    gemini: {
      async generateQuestions() {
        return { questions: [
          { id: "q1", prompt: "Describe a feature you remember." },
          { id: "q2", prompt: "Describe another feature you remember." },
          { id: "q3", prompt: "Describe a final feature you remember." }
        ] };
      },
      async gradeAnswers(_traits, questions) {
        return { evaluations: questions.map((question) => ({
          questionId: question.id, verdict: "MATCH", internalReason: "Evidence aligned."
        })) };
      }
    }
  });
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const cookie = (uid, role = "user") => `traceback_session=${signSession({ uid, role }, sessionSecret)}`;
  try {
    const unauthorized = await fetch(`${baseUrl}/api/claims`);
    assert.equal(unauthorized.status, 401);

    const strangerCookie = cookie("stranger");
    const forbiddenStart = await fetch(`${baseUrl}/api/claims`, {
      method: "POST",
      headers: { cookie: strangerCookie, "content-type": "application/json" },
      body: JSON.stringify({ foundItemId: found.id, lostItemId: lost.id })
    });
    assert.equal(forbiddenStart.status, 403);

    const startedResponse = await fetch(`${baseUrl}/api/claims`, {
      method: "POST",
      headers: { cookie: cookie("claimant"), "content-type": "application/json" },
      body: JSON.stringify({ foundItemId: found.id, lostItemId: lost.id })
    });
    assert.equal(startedResponse.status, 201);
    const started = (await startedResponse.json()).claim;
    const claimId = started.id;

    const claimantClaims = await fetch(`${baseUrl}/api/claims`, { headers: { cookie: cookie("claimant") } });
    assert.equal((await claimantClaims.json()).claims.length, 1);
    const finderClaims = await fetch(`${baseUrl}/api/claims`, { headers: { cookie: cookie("finder") } });
    assert.equal((await finderClaims.json()).claims.length, 1);
    const strangerDetail = await fetch(`${baseUrl}/api/claims/${claimId}`, {
      headers: { cookie: strangerCookie }
    });
    assert.equal(strangerDetail.status, 403);

    const verifiedResponse = await fetch(`${baseUrl}/api/claims/${claimId}/verify`, {
      method: "POST",
      headers: { cookie: cookie("claimant"), "content-type": "application/json" },
      body: JSON.stringify({ answers: ["answer one", "answer two", "answer three"] })
    });
    assert.equal(verifiedResponse.status, 200);
    assert.equal((await verifiedResponse.json()).state, "Verified");
    const savedClaim = await repository.getClaim(claimId);
    assert.equal(JSON.stringify(savedClaim).includes("answer one"), false);

    const scheduleResponse = await fetch(`${baseUrl}/api/claims/${claimId}/handover/schedule`, {
      method: "POST",
      headers: { cookie: cookie("finder"), "content-type": "application/json" },
      body: JSON.stringify({ pickupLocation: "Help desk", pickupWindow: "Tomorrow afternoon" })
    });
    assert.equal(scheduleResponse.status, 200);

    const claimantDetailResponse = await fetch(`${baseUrl}/api/claims/${claimId}`, {
      headers: { cookie: cookie("claimant") }
    });
    const claimantDetail = await claimantDetailResponse.json();
    assert.equal(claimantDetail.handoverPin, derivePin(pinSecret, claimId));
    const finderDetailResponse = await fetch(`${baseUrl}/api/claims/${claimId}`, {
      headers: { cookie: cookie("finder") }
    });
    assert.equal("handoverPin" in await finderDetailResponse.json(), false);
    const staffDetailResponse = await fetch(`${baseUrl}/api/claims/${claimId}`, {
      headers: { cookie: cookie("staff", "staff") }
    });
    assert.equal("handoverPin" in await staffDetailResponse.json(), false);

    const deniedConfirm = await fetch(`${baseUrl}/api/claims/${claimId}/handover/confirm`, {
      method: "POST",
      headers: { cookie: cookie("stranger"), "content-type": "application/json" },
      body: JSON.stringify({ pin: claimantDetail.handoverPin })
    });
    assert.equal(deniedConfirm.status, 403);

    const completed = await fetch(`${baseUrl}/api/claims/${claimId}/handover/confirm`, {
      method: "POST",
      headers: { cookie: cookie("finder"), "content-type": "application/json" },
      body: JSON.stringify({ pin: claimantDetail.handoverPin })
    });
    assert.equal(completed.status, 200);
    assert.equal((await completed.json()).state, "Completed");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
