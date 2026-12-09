import test from "node:test";
import assert from "node:assert/strict";
import { toPublicItemDTO, toMatchDTO, toClaimDTO } from "../src/domain/privacy.js";

function makeSensitiveFoundItem() {
  return {
    id: "F-01",
    polarity: "FOUND",
    reporterUid: "user-meera",
    title: "Matte Black Wireless Earbuds Case",
    category: "Electronics",
    publicSummary: "Matte black wireless earbuds charging case found near Library 2F.",
    rawDescription: "Found by desk 4, has green lightning sticker inside lid!",
    tags: ["black", "earbuds", "case"],
    zoneId: "central-library-2f",
    zoneName: "Central Library 2F",
    eventTimestamp: 1760000000000,
    state: "Candidate_Matched",
    hasImage: true,
    imageObjectPath: "uploads/f-01-secret-raw.jpg",
    hiddenTraits: ["green lightning sticker inside lid", "scuffed hinge"],
    privateFinderNote: "green lightning sticker inside lid",
    attemptHistory: [{ attemptNo: 1, answers: ["blue star"] }],
    createdAt: 1760000005000
  };
}

test("toPublicItemDTO strips all forbidden fields for a stranger without mutating input", () => {
  const rawItem = makeSensitiveFoundItem();
  const snapshot = JSON.stringify(rawItem);

  const dto = toPublicItemDTO(
    rawItem,
    { uid: "user-stranger", role: "user" },
    { isVerifiedClaimant: false }
  );

  const serialized = JSON.stringify(dto);
  assert.equal(dto.imageAvailable, false);
  assert.equal(dto.isMine, false);
  assert.equal("rawDescription" in dto, false);
  assert.equal("reporterUid" in dto, false);
  assert.equal("hiddenTraits" in dto, false);
  assert.equal("privateFinderNote" in dto, false);
  assert.equal("imageObjectPath" in dto, false);
  assert.equal("attemptHistory" in dto, false);
  assert.equal(serialized.includes("green lightning sticker"), false);
  assert.equal(serialized.includes("f-01-secret-raw.jpg"), false);
  assert.equal(serialized.includes("user-meera"), false);
  assert.equal(JSON.stringify(rawItem), snapshot);
});

test("FOUND item imageAvailable is true only for owner, staff, or verified claimant", () => {
  const foundItem = makeSensitiveFoundItem();

  assert.equal(
    toPublicItemDTO(foundItem, { uid: "other", role: "user" }, { isVerifiedClaimant: false }).imageAvailable,
    false
  );
  assert.equal(
    toPublicItemDTO(foundItem, { uid: "other", role: "user" }, { isVerifiedClaimant: true }).imageAvailable,
    true
  );
  assert.equal(
    toPublicItemDTO(foundItem, { uid: "user-meera", role: "user" }, { isVerifiedClaimant: false }).imageAvailable,
    true
  );
  assert.equal(
    toPublicItemDTO(foundItem, { uid: "user-rajesh", role: "staff" }, { isVerifiedClaimant: false }).imageAvailable,
    true
  );
});

test("LOST item imageAvailable is true only for owner or staff", () => {
  const lostItem = { ...makeSensitiveFoundItem(), polarity: "LOST", reporterUid: "user-aarav" };

  assert.equal(
    toPublicItemDTO(lostItem, { uid: "other", role: "user" }, { isVerifiedClaimant: true }).imageAvailable,
    false
  );
  assert.equal(
    toPublicItemDTO(lostItem, { uid: "user-aarav", role: "user" }, { isVerifiedClaimant: false }).imageAvailable,
    true
  );
  assert.equal(
    toPublicItemDTO(lostItem, { uid: "user-rajesh", role: "staff" }, { isVerifiedClaimant: false }).imageAvailable,
    true
  );
});

test("toMatchDTO and toClaimDTO strip hidden traits, attemptHistory, PIN hash, and grades", () => {
  const match = {
    id: "L-01__F-01",
    lostItemId: "L-01",
    foundItemId: "F-01",
    scores: { image: 0.85, description: 0.9, time: 0.99, location: 0.94, total: 90 },
    usedFallbackWeights: false,
    tier: "High",
    rationale: "Both are black earbuds cases near Central Library.",
    hiddenTraits: ["green lightning sticker"],
    status: "Pending",
    evaluatedAt: 1760000100000
  };
  const matchDto = toMatchDTO(match, "user");
  assert.equal("hiddenTraits" in matchDto, false);

  const claim = {
    id: "C-1",
    matchId: "L-01__F-01",
    foundItemId: "F-01",
    lostItemId: "L-01",
    claimantUid: "user-aarav",
    state: "Verifying",
    questions: [{ id: "q1", prompt: "Any sticker inside?", expectedAnswer: "green lightning" }],
    attemptsUsed: 1,
    maxAttempts: 3,
    attemptHistory: [{ attemptNo: 1, answers: ["wrong"], grades: ["MISMATCH"] }],
    handoverPinHash: "sha256-secret-hash",
    handoverPinPlain: "482910",
    pickupLocation: null,
    pickupWindow: null
  };

  const claimantDto = toClaimDTO(claim, { uid: "user-aarav", role: "user" });
  const serializedClaimant = JSON.stringify(claimantDto);
  assert.equal(claimantDto.attemptsRemaining, 2);
  assert.equal("attemptsUsed" in claimantDto, false);
  assert.equal("attemptHistory" in claimantDto, false);
  assert.equal("handoverPinHash" in claimantDto, false);
  assert.equal("handoverPinPlain" in claimantDto, false);
  assert.equal(serializedClaimant.includes("green lightning"), false);
  assert.equal(serializedClaimant.includes("MISMATCH"), false);

  const staffDto = toClaimDTO(claim, { uid: "user-rajesh", role: "staff" });
  assert.equal(staffDto.attemptsUsed, 1);
  assert.equal("attemptHistory" in staffDto, false);
  assert.equal("handoverPinHash" in staffDto, false);
});
