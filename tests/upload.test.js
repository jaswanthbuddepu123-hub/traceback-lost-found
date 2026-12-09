import test from "node:test";
import assert from "node:assert/strict";
import { detectImageType } from "../src/middleware/upload.js";

test("detectImageType recognizes real headers and rejects text", () => {
  assert.equal(detectImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
  assert.equal(detectImageType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a])), "image/png");
  assert.equal(detectImageType(Buffer.from("RIFF0000WEBP", "ascii")), "image/webp");
  assert.equal(detectImageType(Buffer.from("not really a jpg")), null);
});
