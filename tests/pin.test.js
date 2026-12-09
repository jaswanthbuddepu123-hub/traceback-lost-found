import test from "node:test";
import assert from "node:assert/strict";
import { derivePin, verifyPin, MAX_PIN_ATTEMPTS } from "../src/domain/pin.js";

const SECRET = "test-hmac-pin-secret";

test("derivePin is deterministic and varies across claimIds", () => {
  assert.equal(MAX_PIN_ATTEMPTS, 5);
  const pinA1 = derivePin(SECRET, "claim-101");
  const pinA2 = derivePin(SECRET, "claim-101");
  const pinB = derivePin(SECRET, "claim-102");

  assert.equal(pinA1, pinA2);
  assert.notEqual(pinA1, pinB);
  assert.match(pinA1, /^\d{6}$/);
});

test("derivePin always produces 6 digits and preserves leading zeros", () => {
  let foundLeadingZero = false;
  for (let i = 0; i < 200; i += 1) {
    const pin = derivePin(SECRET, `seed-claim-${i}`);
    assert.match(pin, /^\d{6}$/);
    if (pin.startsWith("0")) {
      foundLeadingZero = true;
    }
  }
  assert.equal(foundLeadingZero, true, "Expected at least one PIN with a leading zero in 200 trials");
});

test("verifyPin returns true for matching PIN and false for invalid/non-matching candidates without throwing", () => {
  const pin = derivePin(SECRET, "claim-verify-1");
  assert.equal(verifyPin(SECRET, "claim-verify-1", pin), true);
  assert.equal(verifyPin(SECRET, "claim-verify-1", "000000" === pin ? "000001" : "000000"), false);

  assert.equal(verifyPin(SECRET, "claim-verify-1", "12345"), false);
  assert.equal(verifyPin(SECRET, "claim-verify-1", "1234567"), false);
  assert.equal(verifyPin(SECRET, "claim-verify-1", "abcdef"), false);
  assert.equal(verifyPin(SECRET, "claim-verify-1", null), false);
  assert.equal(verifyPin(SECRET, "claim-verify-1", 123456), false);
  assert.equal(verifyPin("", "claim-verify-1", pin), false);
});
