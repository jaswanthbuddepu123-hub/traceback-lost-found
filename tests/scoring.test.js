import test from "node:test";
import assert from "node:assert/strict";
import {
  STANDARD_WEIGHTS,
  FALLBACK_WEIGHTS,
  computeTimeScore,
  computeLocationScore,
  computeMatchScore,
  classifyTier,
  tokenOverlapScore
} from "../src/domain/scoring.js";

test("standard and fallback weights each sum to 1.0", () => {
  const stdSum =
    STANDARD_WEIGHTS.image +
    STANDARD_WEIGHTS.description +
    STANDARD_WEIGHTS.time +
    STANDARD_WEIGHTS.location;
  const fbSum =
    FALLBACK_WEIGHTS.description +
    FALLBACK_WEIGHTS.time +
    FALLBACK_WEIGHTS.location;

  assert.ok(Math.abs(stdSum - 1.0) < 1e-12);
  assert.ok(Math.abs(fbSum - 1.0) < 1e-12);
});

test("computeTimeScore handles 0h, 84h, 168h, 400h, and grace window", () => {
  const base = 1_760_000_000_000;
  const hour = 3600_000;
  assert.equal(computeTimeScore(base, base), 1);
  assert.equal(computeTimeScore(base, base - hour), 1);
  assert.equal(computeTimeScore(base, base + 84 * hour), 0.5);
  assert.equal(computeTimeScore(base, base + 168 * hour), 0);
  assert.equal(computeTimeScore(base, base + 400 * hour), 0);
});

test("computeLocationScore handles 0m, ~1000m, ~2000m, and 5000m", () => {
  assert.equal(computeLocationScore({ lat: 0, lng: 0 }, { lat: 0, lng: 0 }), 1);

  const lat1000 = 1000 / 111194.9266;
  const lat2000 = 2000 / 111194.9266;
  const lat5000 = 5000 / 111194.9266;

  assert.ok(Math.abs(computeLocationScore({ lat: 0, lng: 0 }, { lat: lat1000, lng: 0 }) - 0.5) < 0.001);
  assert.ok(computeLocationScore({ lat: 0, lng: 0 }, { lat: lat2000, lng: 0 }) < 0.001);
  assert.equal(computeLocationScore({ lat: 0, lng: 0 }, { lat: lat5000, lng: 0 }), 0);
});

test("computeMatchScore matches hand-calculated standard and fallback examples", () => {
  // 0.35*0.80 + 0.30*0.90 + 0.15*0.60 + 0.20*0.50 = 0.28 + 0.27 + 0.09 + 0.10 = 0.74 -> 74
  const std = computeMatchScore({
    imageScore: 0.8,
    descriptionScore: 0.9,
    timeScore: 0.6,
    locationScore: 0.5
  });
  assert.deepEqual(std, { total: 74, usedFallbackWeights: false });

  // 0.50*0.80 + 0.20*0.50 + 0.30*0.60 = 0.40 + 0.10 + 0.18 = 0.68 -> 68
  const fb = computeMatchScore({
    imageScore: null,
    descriptionScore: 0.8,
    timeScore: 0.5,
    locationScore: 0.6
  });
  assert.deepEqual(fb, { total: 68, usedFallbackWeights: true });
});

test("classifyTier respects thresholds 75/74/50/49 and capAtMedium", () => {
  assert.equal(classifyTier(75), "High");
  assert.equal(classifyTier(74), "Medium");
  assert.equal(classifyTier(50), "Medium");
  assert.equal(classifyTier(49), "Low");
  assert.equal(classifyTier(88, { capAtMedium: true }), "Medium");
  assert.equal(classifyTier(49, { capAtMedium: true }), "Low");
});

test("computeMatchScore throws RangeError on invalid inputs", () => {
  assert.throws(
    () =>
      computeMatchScore({
        imageScore: 1.2,
        descriptionScore: 0.5,
        timeScore: 0.5,
        locationScore: 0.5
      }),
    RangeError
  );
  assert.throws(
    () =>
      computeMatchScore({
        imageScore: null,
        descriptionScore: -0.1,
        timeScore: 0.5,
        locationScore: 0.5
      }),
    RangeError
  );
  assert.throws(
    () =>
      computeMatchScore({
        imageScore: undefined,
        descriptionScore: 0.5,
        timeScore: 0.5,
        locationScore: 0.5
      }),
    RangeError
  );
});

test("tokenOverlapScore computes Jaccard overlap and ignores tokens < 3 chars", () => {
  assert.equal(tokenOverlapScore("Black Sony Earbuds", "black sony earbuds"), 1);
  assert.equal(tokenOverlapScore("a an on in", "to of by"), 0);
  assert.equal(tokenOverlapScore("Silver Bottle", "Leather Wallet"), 0);
  const partial = tokenOverlapScore(
    ["Black Sony Earbuds", "Library"],
    ["Black Earbuds Case", "Library"]
  );
  // tokensA: {black, sony, earbuds, library} (4)
  // tokensB: {black, earbuds, case, library} (4)
  // intersection: {black, earbuds, library} (3), union: 5 -> 0.6
  assert.equal(partial, 0.6);
});
