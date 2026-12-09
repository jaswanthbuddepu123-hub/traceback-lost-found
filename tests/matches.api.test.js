import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { signSession } from "../src/services/sessionService.js";
import { FakeRepository } from "./helpers/fakes.js";

async function startApi() {
  const repository = new FakeRepository();
  const lost = {
    id: "L-42", polarity: "LOST", reporterUid: "user-aarav", title: "Blue pouch",
    category: "Bags", tags: ["blue"], publicSummary: "A blue pouch.",
    rawDescription: "LOST_RAW_SECRET_SENTINEL", hiddenTraits: ["HIDDEN_TRAIT_SENTINEL"],
    privateFinderNote: "PRIVATE_NOTE_SENTINEL", imageObjectPath: "IMAGE_PATH_SENTINEL",
    zoneId: "central-library-1f", zoneName: "Central Library 1F",
    eventTimestamp: Date.now() - 1000, state: "Triaged", hasImage: false, createdAt: 1
  };
  const found = {
    id: "F-42", polarity: "FOUND", reporterUid: "user-meera", title: "Blue pouch",
    category: "Bags", tags: ["blue"], publicSummary: "A blue pouch found.",
    rawDescription: "FOUND_RAW_SECRET_SENTINEL", hiddenTraits: ["HIDDEN_TRAIT_SENTINEL"],
    privateFinderNote: "PRIVATE_NOTE_SENTINEL", imageObjectPath: "IMAGE_PATH_SENTINEL",
    zoneId: "central-library-1f", zoneName: "Central Library 1F",
    eventTimestamp: Date.now(), state: "Triaged", hasImage: false, createdAt: 2
  };
  repository.items.set(lost.id, lost);
  repository.items.set(found.id, found);
  await repository.saveMatch({
    id: "L-42__F-42", lostItemId: lost.id, foundItemId: found.id,
    lostReporterUid: lost.reporterUid, foundReporterUid: found.reporterUid,
    scores: { image: null, description: 0.8, time: 1, location: 1, total: 84 },
    tier: "Medium", rationale: "Similar category and color.", status: "Pending", evaluatedAt: Date.now(),
    hiddenTraits: ["HIDDEN_TRAIT_SENTINEL"], privateFinderNote: "PRIVATE_NOTE_SENTINEL",
    imageObjectPath: "IMAGE_PATH_SENTINEL", reporterUid: "REPORTER_UID_SENTINEL"
  });
  const aaravNotice = await repository.createNotification({
    recipientUid: "user-aarav", eventType: "MATCH_HIGH", title: "Aarav notice",
    message: "For Aarav only.", simulatedExternal: { channel: "email_sms_simulated", emailText: "Aarav only.", smsText: "Aarav only." },
    relatedItemId: "L-42", relatedClaimId: null, read: false, createdAt: 1
  });
  await repository.createNotification({
    recipientUid: "user-meera", eventType: "MATCH_HIGH", title: "Meera notice",
    message: "For Meera only.", simulatedExternal: { channel: "email_sms_simulated", emailText: "Meera only.", smsText: "Meera only." },
    relatedItemId: "F-42", relatedClaimId: null, read: false, createdAt: 2
  });
  await repository.createNotification({
    recipientUid: "STAFF_DESK", eventType: "CLAIM_LOCKED", title: "Staff notice",
    message: "For staff only.", simulatedExternal: { channel: "email_sms_simulated", emailText: "Staff only.", smsText: "Staff only." },
    relatedItemId: null, relatedClaimId: null, read: false, createdAt: 3
  });
  const secret = "match-api-test-secret";
  const app = createApp({ repository, sessionSecret: secret, enabledDemoLogin: true, checkFirestore: async () => true });
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const tokenCookie = (uid, role = "user") => `traceback_session=${signSession({ uid, role }, secret)}`;
  return { server, repository, baseUrl, tokenCookie, aaravNotice };
}

test("match and notification APIs enforce ownership and safe DTO output", async () => {
  const context = await startApi();
  const { server, repository, baseUrl, tokenCookie, aaravNotice } = context;
  try {
    const lostOwner = tokenCookie("user-aarav");
    const matchesResponse = await fetch(`${baseUrl}/api/matches?itemId=L-42&minTier=Medium`, { headers: { cookie: lostOwner } });
    assert.equal(matchesResponse.status, 200);
    const matchText = await matchesResponse.text();
    assert.match(matchText, /L-42__F-42/);
    for (const forbidden of ["HIDDEN_TRAIT_SENTINEL", "PRIVATE_NOTE_SENTINEL", "IMAGE_PATH_SENTINEL", "REPORTER_UID_SENTINEL", "hiddenTraits", "privateFinderNote", "imageObjectPath", "reporterUid"]) {
      assert.equal(matchText.includes(forbidden), false);
    }

    const stranger = tokenCookie("user-stranger");
    const strangerMatches = await fetch(`${baseUrl}/api/matches`, { headers: { cookie: stranger } });
    assert.equal(strangerMatches.status, 200);
    assert.deepEqual((await strangerMatches.json()).matches, []);

    const deniedSelect = await fetch(`${baseUrl}/api/matches/L-42__F-42/select`, { method: "POST", headers: { cookie: stranger } });
    assert.equal(deniedSelect.status, 403);
    const selected = await fetch(`${baseUrl}/api/matches/L-42__F-42/select`, { method: "POST", headers: { cookie: lostOwner } });
    assert.equal(selected.status, 200);
    assert.equal((await selected.json()).match.status, "Promoted");
    assert.equal((await repository.getItem("L-42")).state, "Candidate_Matched");
    assert.equal((await repository.getItem("F-42")).state, "Candidate_Matched");

    const meeraCookie = tokenCookie("user-meera");
    const meeraNoticesResponse = await fetch(`${baseUrl}/api/notifications`, { headers: { cookie: meeraCookie } });
    const meeraNotices = await meeraNoticesResponse.json();
    assert.equal(meeraNotices.notifications.length, 1);
    assert.equal(meeraNotices.notifications[0].title, "Meera notice");
    const readDenied = await fetch(`${baseUrl}/api/notifications/${aaravNotice.id}/read`, { method: "PATCH", headers: { cookie: meeraCookie } });
    assert.equal(readDenied.status, 403);

    const read = await fetch(`${baseUrl}/api/notifications/${aaravNotice.id}/read`, { method: "PATCH", headers: { cookie: lostOwner } });
    assert.equal(read.status, 200);
    assert.equal((await repository.getNotification(aaravNotice.id)).read, true);

    const staffNotices = await fetch(`${baseUrl}/api/notifications`, { headers: { cookie: tokenCookie("user-rajesh", "staff") } });
    assert.equal((await staffNotices.json()).notifications.some((notice) => notice.title === "Staff notice"), true);

    const unauthenticated = await fetch(`${baseUrl}/api/matches`);
    assert.equal(unauthenticated.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("match route reuses item reads within the same request", async () => {
  const context = await startApi();
  const { server, repository, baseUrl, tokenCookie } = context;
  try {
    const lost = await repository.getItem("L-42");
    const secondLost = { ...lost, id: "L-43", createdAt: lost.createdAt + 1 };
    repository.items.set(secondLost.id, secondLost);
    await repository.saveMatch({
      id: "L-43__F-42",
      lostItemId: secondLost.id,
      foundItemId: "F-42",
      lostReporterUid: secondLost.reporterUid,
      foundReporterUid: "user-meera",
      scores: { image: null, description: 0.7, time: 0.9, location: 0.8, total: 70 },
      tier: "Medium",
      rationale: "Similar public details.",
      status: "Pending",
      evaluatedAt: Date.now()
    });

    const reads = new Map();
    const originalGetItem = repository.getItem.bind(repository);
    repository.getItem = async (itemId) => {
      reads.set(itemId, (reads.get(itemId) || 0) + 1);
      return originalGetItem(itemId);
    };
    const response = await fetch(`${baseUrl}/api/matches`, {
      headers: { cookie: tokenCookie("user-aarav") }
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).matches.length, 2);
    assert.equal(reads.get("F-42"), 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
