import test from "node:test";
import assert from "node:assert/strict";
import { haversineMeters } from "../src/domain/geo.js";
import { ZONES, getZoneById } from "../src/config/zones.js";

test("haversineMeters returns 0 for identical coordinates", () => {
  const lib = getZoneById("central-library-1f");
  assert.equal(haversineMeters(lib, { lat: lib.lat, lng: lib.lng }), 0);
});

test("haversineMeters matches known equator 1-degree longitude within 1%", () => {
  // 1 degree along equator on sphere of radius 6,371,000 m = ~111,194.9 m
  const expected = 111194.9266;
  const actual = haversineMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 1 });
  const relativeError = Math.abs(actual - expected) / expected;
  assert.ok(relativeError < 0.01, `Relative error too high: ${relativeError}`);
});

test("campus zones satisfy Phase 5.2 distance constraints", () => {
  assert.equal(ZONES.length, 10);
  const lib1 = getZoneById("central-library-1f");
  const lib2 = getZoneById("central-library-2f");
  const gate = getZoneById("main-gate");
  const hostel = getZoneById("hostel-block-c");

  assert.ok(haversineMeters(lib1, lib2) < 150);
  const gateHostel = haversineMeters(gate, hostel);
  assert.ok(gateHostel > 1500 && gateHostel < 1700);
});

test("haversineMeters throws TypeError for invalid coordinates", () => {
  assert.throws(() => haversineMeters(null, { lat: 0, lng: 0 }), TypeError);
  assert.throws(() => haversineMeters({ lat: "17", lng: 78 }, { lat: 0, lng: 0 }), TypeError);
  assert.throws(() => haversineMeters({ lat: NaN, lng: 0 }, { lat: 0, lng: 0 }), TypeError);
  assert.throws(() => haversineMeters({ lat: 95, lng: 0 }, { lat: 0, lng: 0 }), TypeError);
  assert.throws(() => haversineMeters({ lat: 0, lng: 185 }, { lat: 0, lng: 0 }), TypeError);
});
