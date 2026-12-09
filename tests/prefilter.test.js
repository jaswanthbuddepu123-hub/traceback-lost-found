import test from "node:test";
import assert from "node:assert/strict";
import {
  passesPrefilter,
  countFiltered,
  GRACE_MS,
  MAX_AGE_MS,
  MAX_DISTANCE_M
} from "../src/domain/prefilter.js";
import { haversineMeters } from "../src/domain/geo.js";

const BASE_TIME = 1_760_000_000_000;

function makeLost(overrides = {}) {
  return {
    id: "L-1",
    polarity: "LOST",
    state: "Triaged",
    category: "Electronics",
    eventTimestamp: BASE_TIME,
    coords: { lat: 0, lng: 0 },
    ...overrides
  };
}

function makeFound(overrides = {}) {
  return {
    id: "F-1",
    polarity: "FOUND",
    state: "Triaged",
    category: "Electronics",
    eventTimestamp: BASE_TIME + 3600_000,
    coords: { lat: 0.001, lng: 0.001 },
    ...overrides
  };
}

test("passesPrefilter passes a valid compatible pair", () => {
  const res = passesPrefilter(makeLost(), makeFound());
  assert.deepEqual(res, { pass: true, reason: null });
});

test("passesPrefilter rejects each of the 6 rules with expected reasons", () => {
  assert.equal(
    passesPrefilter(makeLost({ polarity: "FOUND" }), makeFound()).reason,
    "SAME_POLARITY"
  );
  assert.equal(
    passesPrefilter(makeLost({ state: "Handed_Over" }), makeFound()).reason,
    "INACTIVE_STATE"
  );
  assert.equal(
    passesPrefilter(makeLost({ category: "Keys" }), makeFound()).reason,
    "CATEGORY_MISMATCH"
  );
  assert.equal(
    passesPrefilter(makeLost(), makeFound({ eventTimestamp: BASE_TIME - GRACE_MS - 1 })).reason,
    "TIME_IMPOSSIBLE"
  );
  assert.equal(
    passesPrefilter(makeLost(), makeFound({ coords: { lat: 1, lng: 1 } })).reason,
    "TOO_FAR"
  );
  assert.equal(
    passesPrefilter(makeLost(), makeFound(), { lockedFoundIds: new Set(["F-1"]) }).reason,
    "LOCKED_OR_DUPLICATE"
  );
  assert.equal(
    passesPrefilter(makeLost(), makeFound(), { alreadyEvaluatedKeys: new Set(["L-1__F-1"]) }).reason,
    "LOCKED_OR_DUPLICATE"
  );
});

test("passesPrefilter enforces exact time and distance boundaries", () => {
  assert.equal(
    passesPrefilter(makeLost(), makeFound({ eventTimestamp: BASE_TIME - GRACE_MS })).pass,
    true
  );
  assert.equal(
    passesPrefilter(makeLost(), makeFound({ eventTimestamp: BASE_TIME - GRACE_MS - 1 })).pass,
    false
  );
  assert.equal(
    passesPrefilter(makeLost(), makeFound({ eventTimestamp: BASE_TIME + MAX_AGE_MS })).pass,
    true
  );
  assert.equal(
    passesPrefilter(makeLost(), makeFound({ eventTimestamp: BASE_TIME + MAX_AGE_MS + 1 })).pass,
    false
  );

  // At equator, 1 deg latitude = 111194.9266 m; choose exact lat delta for <= 15000 m and > 15000 m
  const exactLat = (MAX_DISTANCE_M - 0.5) / 111194.9266;
  const justOverLat = (MAX_DISTANCE_M + 5) / 111194.9266;
  assert.ok(haversineMeters({ lat: 0, lng: 0 }, { lat: exactLat, lng: 0 }) <= MAX_DISTANCE_M);
  assert.ok(haversineMeters({ lat: 0, lng: 0 }, { lat: justOverLat, lng: 0 }) > MAX_DISTANCE_M);

  assert.equal(
    passesPrefilter(makeLost(), makeFound({ coords: { lat: exactLat, lng: 0 } })).pass,
    true
  );
  assert.equal(
    passesPrefilter(makeLost(), makeFound({ coords: { lat: justOverLat, lng: 0 } })).reason,
    "TOO_FAR"
  );
});

test("passesPrefilter supports Other category wildcard and checks rules in strict order", () => {
  assert.equal(
    passesPrefilter(makeLost({ category: "Other" }), makeFound({ category: "Keys" })).pass,
    true
  );
  assert.equal(
    passesPrefilter(makeLost({ category: "Keys" }), makeFound({ category: "Other" })).pass,
    true
  );

  // Fails polarity AND inactive AND category AND time: must return SAME_POLARITY first
  const multiFail = passesPrefilter(
    makeLost({ polarity: "FOUND", state: "Handed_Over", category: "Keys" }),
    makeFound({ eventTimestamp: BASE_TIME - GRACE_MS - 1000 })
  );
  assert.equal(multiFail.reason, "SAME_POLARITY");
});

test("countFiltered returns accurate survivors and skipped counts", () => {
  const lost = makeLost();
  const candidates = [
    makeFound({ id: "F-OK" }),
    makeFound({ id: "F-CAT", category: "Bags" }),
    makeFound({ id: "F-OLD", eventTimestamp: BASE_TIME + MAX_AGE_MS + 1000 }),
    makeFound({ id: "F-OK-2", state: "Candidate_Matched" })
  ];
  const result = countFiltered(lost, candidates);
  assert.equal(result.survivors.length, 2);
  assert.equal(result.skipped, 2);
});
