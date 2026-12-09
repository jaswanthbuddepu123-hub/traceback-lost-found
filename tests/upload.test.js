import test from "node:test";
import assert from "node:assert/strict";
import { detectImageType, validateImageMagic } from "../src/middleware/upload.js";

test("detectImageType recognizes real headers and rejects text", () => {
  assert.equal(detectImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
  assert.equal(detectImageType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a])), "image/png");
  assert.equal(detectImageType(Buffer.from("RIFF0000WEBP", "ascii")), "image/webp");
  assert.equal(detectImageType(Buffer.from("not really a jpg")), null);
});

test("validateImageMagic rejects spoofed types and records the detected image type", () => {
  const invalidRequest = { file: { buffer: Buffer.from("not really a jpg") } };
  const invalidResponse = {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
  let invalidNextCalls = 0;
  validateImageMagic(invalidRequest, invalidResponse, () => { invalidNextCalls += 1; });

  assert.equal(invalidResponse.statusCode, 400);
  assert.equal(invalidResponse.body.error.code, "INVALID_IMAGE_TYPE");
  assert.equal(invalidNextCalls, 0);

  const validRequest = { file: { buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]) } };
  let validNextCalls = 0;
  validateImageMagic(validRequest, {}, () => { validNextCalls += 1; });

  assert.equal(validRequest.file.detectedContentType, "image/png");
  assert.equal(validRequest.file.contentType, "image/png");
  assert.equal(validNextCalls, 1);
});
