import { haversineMeters } from "./geo.js";

export const STANDARD_WEIGHTS = Object.freeze({
  image: 0.35,
  description: 0.30,
  time: 0.15,
  location: 0.20
});

export const FALLBACK_WEIGHTS = Object.freeze({
  description: 0.50,
  time: 0.20,
  location: 0.30
});

export const TIME_DECAY_HOURS = 168;
export const DISTANCE_DECAY_METERS = 2000;
export const HIGH_CONFIDENCE_MIN = 75;
export const MEDIUM_CONFIDENCE_MIN = 50;

function assertUnitScore(value, name) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${name} must be a finite number in [0, 1].`);
  }
}

/**
 * Computes temporal proximity in [0, 1] using linear decay over 168 hours.
 * Found timestamps slightly before lost (within grace) receive full score 1.
 */
export function computeTimeScore(lostTs, foundTs) {
  if (
    typeof lostTs !== "number" ||
    typeof foundTs !== "number" ||
    !Number.isFinite(lostTs) ||
    !Number.isFinite(foundTs)
  ) {
    throw new RangeError("lostTs and foundTs must be finite numbers.");
  }
  const hours = Math.max(0, (foundTs - lostTs) / 3600000);
  return Math.max(0, Math.min(1, 1 - hours / TIME_DECAY_HOURS));
}

/**
 * Computes spatial proximity in [0, 1] using linear decay over 2000 meters.
 */
export function computeLocationScore(coordsA, coordsB) {
  const meters = haversineMeters(coordsA, coordsB);
  return Math.max(0, Math.min(1, 1 - meters / DISTANCE_DECAY_METERS));
}

/**
 * Combines sub-scores into a rounded 0..100 match score.
 * Automatically switches to 3-signal fallback weights when imageScore is null.
 */
export function computeMatchScore({
  imageScore,
  descriptionScore,
  timeScore,
  locationScore
}) {
  if (imageScore !== null) {
    assertUnitScore(imageScore, "imageScore");
  }
  assertUnitScore(descriptionScore, "descriptionScore");
  assertUnitScore(timeScore, "timeScore");
  assertUnitScore(locationScore, "locationScore");

  if (imageScore === null) {
    const raw =
      100 *
      (FALLBACK_WEIGHTS.description * descriptionScore +
        FALLBACK_WEIGHTS.time * timeScore +
        FALLBACK_WEIGHTS.location * locationScore);
    return {
      total: Math.round(raw),
      usedFallbackWeights: true
    };
  }

  const raw =
    100 *
    (STANDARD_WEIGHTS.image * imageScore +
      STANDARD_WEIGHTS.description * descriptionScore +
      STANDARD_WEIGHTS.time * timeScore +
      STANDARD_WEIGHTS.location * locationScore);

  return {
    total: Math.round(raw),
    usedFallbackWeights: false
  };
}

/**
 * Maps a 0..100 score to a confidence tier, optionally capping fallback matches at Medium.
 */
export function classifyTier(total, { capAtMedium = false } = {}) {
  if (typeof total !== "number" || !Number.isFinite(total)) {
    throw new RangeError("total must be a finite number.");
  }
  if (total >= HIGH_CONFIDENCE_MIN) {
    return capAtMedium ? "Medium" : "High";
  }
  if (total >= MEDIUM_CONFIDENCE_MIN) {
    return "Medium";
  }
  return "Low";
}

function tokenize(input) {
  const parts = Array.isArray(input) ? input : [input];
  const tokens = new Set();

  for (const part of parts) {
    if (typeof part !== "string") {
      continue;
    }
    const matches = part.toLowerCase().match(/[a-z0-9]+/g) || [];
    for (const token of matches) {
      if (token.length >= 3) {
        tokens.add(token);
      }
    }
  }

  return tokens;
}

/**
 * Deterministic Jaccard token overlap in [0, 1] used when Gemini is unavailable.
 */
export function tokenOverlapScore(textsA, textsB) {
  const setA = tokenize(textsA);
  const setB = tokenize(textsB);

  if (setA.size === 0 && setB.size === 0) {
    return 0;
  }

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) {
      intersection += 1;
    }
  }

  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}
