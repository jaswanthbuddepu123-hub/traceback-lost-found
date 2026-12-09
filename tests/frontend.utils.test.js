import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  el,
  claimActionMessage,
  parseHashRoute,
  relativeTime,
  tierLabel,
  validatePickupText,
  validatePin,
  validateDescription,
  validateEventTime,
  validateImageFile,
  validateNote,
  validateTitle,
  verificationResultVariant
} from "../public/js/utils.js";

const UTILS_PATH = fileURLToPath(new URL("../public/js/utils.js", import.meta.url));

test("report validators enforce text, upload, and 30-day time limits", () => {
  assert.equal(validateTitle("ab"), "Enter a short title (3–80 characters).");
  assert.equal(validateTitle("A sufficiently long title"), null);
  assert.equal(validateTitle("x".repeat(81)), "Enter a short title (3–80 characters).");
  assert.equal(validateDescription("too short"), "Describe the item in at least 10 characters.");
  assert.equal(validateDescription("valid description"), null);
  assert.equal(validateDescription("x".repeat(501)), "Description must be 500 characters or fewer.");
  assert.equal(validateNote("x".repeat(301)), "Private clue must be 300 characters or fewer.");
  assert.equal(validateNote(""), null);
  assert.equal(validateImageFile({ size: 12, type: "image/png" }), null);
  assert.equal(validateImageFile({ size: 5 * 1024 * 1024 + 1, type: "image/png" }), "Upload a JPEG, PNG, or WebP image under 5 MB.");
  assert.equal(validateImageFile({ size: 12, type: "application/pdf" }), "Upload a JPEG, PNG, or WebP image under 5 MB.");

  const now = Date.UTC(2026, 0, 31, 12);
  assert.equal(validateEventTime(now, now), null);
  assert.equal(validateEventTime(now + 1, now, "LOST"), "Lost time cannot be in the future.");
  assert.equal(validateEventTime(now + 1, now, "FOUND"), "Found time cannot be in the future.");
  assert.equal(validateEventTime(now - 30 * 24 * 60 * 60 * 1000, now), null);
  assert.equal(validateEventTime(now - 30 * 24 * 60 * 60 * 1000 - 1, now), "The report time cannot be older than 30 days.");
});

test("hash parser accepts routes, IDs, and query values while rejecting unsafe IDs", () => {
  assert.deepEqual(parseHashRoute("#matches?itemId=L-01"), {
    route: "matches",
    params: {},
    query: { itemId: "L-01" }
  });
  assert.deepEqual(parseHashRoute("#verify/claim_7"), {
    route: "verify",
    params: { id: "claim_7" },
    query: {}
  });
  assert.equal(parseHashRoute("#handover/claim-9").route, "handover");
  assert.equal(parseHashRoute("#matches?itemId=%3Cscript%3E").route, "not-found");
  assert.equal(parseHashRoute("#unknown").route, "not-found");
});

test("formatters produce deterministic relative time and confidence labels", () => {
  const now = Date.UTC(2026, 0, 31, 12);
  assert.equal(relativeTime(now - 5 * 60 * 1000, now), "5 minutes ago");
  assert.equal(relativeTime("not a date", now), "Time unknown");
  assert.equal(tierLabel("High", 88), "✓ High confidence · 88%");
  assert.equal(tierLabel("Medium", 58), "! Medium confidence · 58%");
});

test("claim helpers validate PINs and pickup details and map API errors safely", () => {
  assert.equal(validatePin("123456"), null);
  assert.equal(validatePin("12345"), "Enter the 6-digit recovery PIN.");
  assert.equal(validatePin("1234567"), "Enter the 6-digit recovery PIN.");
  assert.equal(validatePin("12a456"), "Enter the 6-digit recovery PIN.");
  assert.equal(validatePickupText("Hub"), null);
  assert.equal(validatePickupText("x".repeat(80)), null);
  assert.equal(validatePickupText("ab"), "Enter 3–80 characters.");
  assert.equal(validatePickupText("x".repeat(81)), "Enter 3–80 characters.");
  assert.equal(claimActionMessage(400), "PIN did not match. Ask the claimant to confirm their 6-digit code.");
  assert.equal(claimActionMessage(423), "Too many incorrect PIN attempts. Ask staff to review.");
  assert.equal(claimActionMessage(503), "Verification could not run right now. No attempt was used.");
  assert.equal(claimActionMessage(429), "Too many requests. Wait a moment and try again.");
});

test("verification result variants use only state, passed, and attempts remaining", () => {
  assert.equal(verificationResultVariant({ state: "Verified", passed: true, attemptsRemaining: 3 }), "verified");
  assert.equal(verificationResultVariant({ state: "Verifying", passed: false, attemptsRemaining: 2 }), "retry");
  assert.equal(verificationResultVariant({ state: "Rejected_Locked", passed: false, attemptsRemaining: 0 }), "locked");
});

test("el writes untrusted text only through textContent and source has no HTML setter", async () => {
  const source = await readFile(UTILS_PATH, "utf8");
  assert.doesNotMatch(source, /\binnerHTML\s*=/i);

  const previousDocument = globalThis.document;
  const previousLocation = globalThis.location;
  let assignedText = "";
  const attributes = [];
  const fakeNode = {
    dataset: {},
    setAttribute(name, value) { attributes.push([name, value]); },
    appendChild() {},
    set textContent(value) { assignedText = value; }
  };
  globalThis.document = { createElement: () => fakeNode };
  globalThis.location = { origin: "https://traceback.example" };
  try {
    const payload = "<img src=x onerror=alert(1)>";
    el("p", { textContent: payload });
    assert.equal(assignedText, payload);
    el("a", { href: "javascript:alert(1)" });
    el("img", { src: "https://example.invalid/photo.png" });
    el("img", { src: "/api/items/F-01/image" });
    el("img", { src: "blob:https://traceback.example/preview-id" });
    el("img", { src: "blob:https://example.invalid/preview-id" });
    assert.deepEqual(attributes, [
      ["src", "/api/items/F-01/image"],
      ["src", "blob:https://traceback.example/preview-id"]
    ]);
  } finally {
    globalThis.document = previousDocument;
    if (previousLocation === undefined) delete globalThis.location;
    else globalThis.location = previousLocation;
  }
});
