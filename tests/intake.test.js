import test from "node:test";
import assert from "node:assert/strict";
import { runIntake } from "../src/agents/intakeAgent.js";
import { FakeRepository, FakeStorage, FakeGemini } from "./helpers/fakes.js";

const now = Date.now();

test("FOUND secrets stay in secrets store and LOST has no hidden traits", async () => {
  const repository = new FakeRepository();
  const storage = new FakeStorage();
  const gemini = new FakeGemini({ category: "Electronics", tags: ["black"], publicSummary: "A safe public summary.", hiddenTraits: ["green sticker"] });
  const found = await runIntake({
    input: { polarity: "FOUND", title: "Black case", category: "Electronics", description: "General finding description.", zoneId: "central-library-1f", eventTimestamp: now - 1000, privateFinderNote: "Green sticker" },
    file: { buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]), detectedContentType: "image/jpeg" },
    user: { uid: "user-meera", role: "user" }
  }, { repository, storage, gemini });
  assert.equal(found.item.state, "Triaged");
  assert.equal(found.item.hiddenTraits, undefined);
  assert.equal(repository.secrets.get(found.item.id).hiddenTraits[0], "green sticker");

  const lostRepository = new FakeRepository();
  const lost = await runIntake({
    input: { polarity: "LOST", title: "Black case", category: "Electronics", description: "General lost description.", zoneId: "central-library-1f", eventTimestamp: now - 1000 },
    user: { uid: "user-aarav", role: "user" }
  }, { repository: lostRepository, gemini: new FakeGemini({ category: "Electronics", tags: ["black"], publicSummary: "Safe lost summary.", hiddenTraits: ["must not leak"] }) });
  assert.equal(lost.item.state, "Triaged");
  assert.equal(lostRepository.secrets.has(lost.item.id), false);
});

test("Gemini fallback does not copy raw FOUND description", async () => {
  const repository = new FakeRepository();
  const rawFoundDescription = "Green lightning sticker inside lid and metro card hidden pocket.";
  const result = await runIntake({
    input: { polarity: "FOUND", title: "Wallet", category: "Wallet/ID", description: rawFoundDescription, zoneId: "main-cafeteria", eventTimestamp: now - 1000 },
    user: { uid: "user-meera", role: "user" }
  }, { repository, gemini: new FakeGemini(null) });
  assert.equal(result.usedGemini, false);
  assert.equal(result.item.publicSummary.includes(rawFoundDescription), false);
  assert.equal(result.item.state, "Triaged");
});
