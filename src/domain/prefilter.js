import { haversineMeters } from "./geo.js";

export const GRACE_MS = 2 * 60 * 60 * 1000; // 2-hour memory/clock grace buffer
export const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30-day match horizon
export const MAX_DISTANCE_M = 15000; // 15 km campus/city perimeter
export const ACTIVE_MATCH_STATES = Object.freeze(["Triaged", "Candidate_Matched"]);

/**
 * Applies the 6 deterministic Stage-1 pre-filter rules in strict order
 * to eliminate impossible pairs before calling Gemini.
 */
export function passesPrefilter(lost, found, context = {}) {
  // 1. Opposite polarity check
  if (lost?.polarity !== "LOST" || found?.polarity !== "FOUND") {
    return { pass: false, reason: "SAME_POLARITY" };
  }

  // 2. Both items must be in matchable active states
  if (
    !ACTIVE_MATCH_STATES.includes(lost.state) ||
    !ACTIVE_MATCH_STATES.includes(found.state)
  ) {
    return { pass: false, reason: "INACTIVE_STATE" };
  }

  // 3. Category must match, unless either item uses the "Other" wildcard
  if (
    lost.category !== found.category &&
    lost.category !== "Other" &&
    found.category !== "Other"
  ) {
    return { pass: false, reason: "CATEGORY_MISMATCH" };
  }

  // 4. Temporal causality: found cannot precede lost beyond grace buffer, nor exceed 30 days
  const diffMs = found.eventTimestamp - lost.eventTimestamp;
  if (!Number.isFinite(diffMs) || diffMs < -GRACE_MS || diffMs > MAX_AGE_MS) {
    return { pass: false, reason: "TIME_IMPOSSIBLE" };
  }

  // 5. Spatial perimeter check
  const distanceM = haversineMeters(lost.coords, found.coords);
  if (distanceM > MAX_DISTANCE_M) {
    return { pass: false, reason: "TOO_FAR" };
  }

  // 6. Skip locked claims or already-evaluated pairs
  const lockedFoundIds = context?.lockedFoundIds;
  const alreadyEvaluatedKeys = context?.alreadyEvaluatedKeys;
  const pairKey = `${lost.id}__${found.id}`;
  if (lockedFoundIds?.has(found.id) || alreadyEvaluatedKeys?.has(pairKey)) {
    return { pass: false, reason: "LOCKED_OR_DUPLICATE" };
  }

  return { pass: true, reason: null };
}

/**
 * Filters a list of candidate found items and reports how many were skipped
 * without spending any AI calls.
 */
export function countFiltered(lost, foundList, context = {}) {
  const survivors = [];
  let skipped = 0;

  for (const found of foundList) {
    const result = passesPrefilter(lost, found, context);
    if (result.pass) {
      survivors.push(found);
    } else {
      skipped += 1;
    }
  }

  return { survivors, skipped };
}
