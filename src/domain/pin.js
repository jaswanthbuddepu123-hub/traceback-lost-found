import { createHmac, timingSafeEqual } from "node:crypto";

export const MAX_PIN_ATTEMPTS = 5;

const PIN_SPACE = 1000000;
// Largest multiple of 1,000,000 that fits in an unsigned 32-bit integer (2^32 = 4,294,967,296).
// Rejection sampling values >= REJECTION_LIMIT removes modulo bias completely.
const REJECTION_LIMIT = Math.floor(0x100000000 / PIN_SPACE) * PIN_SPACE;

/**
 * Deterministically derives a 6-digit recovery PIN from (secret, claimId)
 * without storing any plaintext PIN or introducing modulo bias.
 */
export function derivePin(secret, claimId) {
  if (typeof secret !== "string" || secret.length === 0) {
    throw new TypeError("secret must be a non-empty string.");
  }
  if (typeof claimId !== "string" || claimId.length === 0) {
    throw new TypeError("claimId must be a non-empty string.");
  }

  let counter = 0;
  while (true) {
    const input = counter === 0 ? claimId : `${claimId}:${counter}`;
    const digest = createHmac("sha256", secret).update(input).digest();

    for (let offset = 0; offset <= digest.length - 4; offset += 4) {
      const value = digest.readUInt32BE(offset);
      if (value < REJECTION_LIMIT) {
        return String(value % PIN_SPACE).padStart(6, "0");
      }
    }

    counter += 1;
  }
}

/**
 * Compares a user-submitted 6-digit PIN candidate in constant time.
 * Never throws on malformed input.
 */
export function verifyPin(secret, claimId, candidate) {
  try {
    if (typeof candidate !== "string" || !/^\d{6}$/.test(candidate)) {
      return false;
    }
    const expected = derivePin(secret, claimId);
    const expectedBuf = Buffer.from(expected, "utf8");
    const candidateBuf = Buffer.from(candidate, "utf8");
    return (
      expectedBuf.length === candidateBuf.length &&
      timingSafeEqual(expectedBuf, candidateBuf)
    );
  } catch {
    return false;
  }
}
