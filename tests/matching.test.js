import test from "node:test";
import assert from "node:assert/strict";
import { findMatchesForItem } from "../src/agents/matchingAgent.js";
import { handleNewReport } from "../src/agents/orchestrator.js";
import { FakeRepository, FakeGemini } from "./helpers/fakes.js";

const now = Date.now();
function item(overrides = {}) {
  return {
    polarity: "LOST",
    reporterUid: "aarav",
    title: "Blue travel pouch",
    category: "Bags",
    tags: ["blue", "pouch"],
    publicSummary: "A small blue travel pouch.",
    zoneId: "central-library-1f",
    coords: { lat: 17.4, lng: 78.4 },
    eventTimestamp: now - 60 * 60 * 1000,
    hasImage: false,
    state: "Triaged",
    ...overrides
  };
}
function found(overrides = {}) {
  return item({
    id: "F-1",
    polarity: "FOUND",
    reporterUid: "meera",
    eventTimestamp: now - 1000,
    ...overrides
  });
}
function comparison(overrides = {}) {
  return { imageScore: null, descriptionScore: 0.8, rationale: "Similar item category and colors.", ...overrides };
}

test("prefilter excludes impossible pairs without a Gemini call", async () => {
  const repository = new FakeRepository();
  const lost = item({ id: "L-1" });
  repository.items.set(lost.id, lost);
  repository.items.set("F-wrong", found({ id: "F-wrong", category: "Electronics" }));
  const gemini = new FakeGemini(null, comparison());
  const matches = await findMatchesForItem(lost, { repository, gemini }, now);
  assert.equal(matches.length, 0);
  assert.equal(gemini.comparisonCalls, 0);
  assert.equal(repository.logs[0].summary, "Skipped 1 impossible pairs before calling Gemini");
});

test("scores no more than five survivors and never rescores an existing pair", async () => {
  const repository = new FakeRepository();
  const lost = item({ id: "L-cap" });
  repository.items.set(lost.id, lost);
  for (let index = 1; index <= 6; index += 1) {
    repository.items.set(`F-${index}`, found({ id: `F-${index}` }));
  }
  const gemini = new FakeGemini(null, comparison());
  const first = await findMatchesForItem(lost, { repository, gemini }, now);
  assert.equal(first.length, 5);
  assert.equal(gemini.comparisonCalls, 5);

  const second = await findMatchesForItem(lost, { repository, gemini }, now);
  assert.equal(second.length, 1);
  assert.equal(gemini.comparisonCalls, 6);
  const third = await findMatchesForItem(lost, { repository, gemini }, now);
  assert.equal(third.length, 0);
  assert.equal(gemini.comparisonCalls, 6);
});

test("Gemini null uses fallback text scoring and caps tier at Medium", async () => {
  const repository = new FakeRepository();
  const lost = item({ id: "L-fallback" });
  const foundItem = found({ id: "F-fallback" });
  repository.items.set(lost.id, lost);
  repository.items.set(foundItem.id, foundItem);
  const gemini = new FakeGemini(null, null);
  const [match] = await findMatchesForItem(lost, { repository, gemini }, now);
  assert.equal(match.tier, "Medium");
  assert.equal(match.scores.image, null);
  assert.equal(match.usedFallbackWeights, true);
  assert.equal(match.rationale, "AI comparison unavailable - text/location fallback score; staff review recommended.");
});

test("high matches promote both items and notify only the lost reporter", async () => {
  const repository = new FakeRepository();
  const lost = item({ id: "L-high" });
  const foundItem = found({ id: "F-high" });
  repository.items.set(lost.id, lost);
  repository.items.set(foundItem.id, foundItem);
  const gemini = new FakeGemini(null, comparison({ descriptionScore: 0.95 }));
  const [match] = await findMatchesForItem(lost, { repository, gemini }, now);
  assert.equal(match.tier, "High");
  assert.equal(match.status, "Promoted");
  assert.equal((await repository.getItem(lost.id)).state, "Candidate_Matched");
  assert.equal((await repository.getItem(foundItem.id)).state, "Candidate_Matched");
  const notices = await repository.listNotifications();
  assert.equal(notices.length, 1);
  assert.equal(notices[0].recipientUid, lost.reporterUid);
  assert.equal(notices[0].eventType, "MATCH_HIGH");
});

test("low matches are not saved and thrown Gemini failures use fallback", async () => {
  const lowRepository = new FakeRepository();
  const oldLost = item({ id: "L-low", eventTimestamp: now - 29 * 24 * 60 * 60 * 1000 });
  const oldFound = found({ id: "F-low", eventTimestamp: now - 1000 });
  lowRepository.items.set(oldLost.id, oldLost);
  lowRepository.items.set(oldFound.id, oldFound);
  const lowGemini = new FakeGemini(null, comparison({ descriptionScore: 0 }));
  assert.deepEqual(await findMatchesForItem(oldLost, { repository: lowRepository, gemini: lowGemini }, now), []);
  assert.equal((await lowRepository.listMatches()).length, 0);

  const fallbackRepository = new FakeRepository();
  const lost = item({ id: "L-throws" });
  fallbackRepository.items.set(lost.id, lost);
  fallbackRepository.items.set("F-throws", found({ id: "F-throws" }));
  const throwingGemini = { compareItems: async () => { throw new Error("private provider response"); } };
  const matches = await findMatchesForItem(lost, { repository: fallbackRepository, gemini: throwingGemini }, now);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].tier, "Medium");
});

test("orchestrator preserves the report when matching fails", async () => {
  const repository = new FakeRepository();
  const itemRecord = item({ id: "L-match-failure" });
  const result = await handleNewReport(
    { polarity: "LOST" },
    null,
    { uid: "aarav", role: "user" },
    {
      repository,
      intakeAgent: async () => ({ item: itemRecord }),
      matchingAgent: async () => { throw new Error("provider details must not be logged"); }
    }
  );
  assert.equal(result.item.id, itemRecord.id);
  assert.deepEqual(result.matches, []);
  assert.equal(repository.logs[0].action, "MATCH_FAILED");
  assert.equal(repository.logs[0].summary.includes("provider details"), false);
});
