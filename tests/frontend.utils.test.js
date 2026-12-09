import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  el,
  parseHashRoute,
  relativeTime,
  tierLabel,
  validateDescription,
  validateEventTime,
  validateImageFile,
  validateNote,
  validateTitle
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

test("el writes untrusted text only through textContent and source has no HTML setter", async () => {
  const source = await readFile(UTILS_PATH, "utf8");
  assert.doesNotMatch(source, /\binnerHTML\s*=/i);

  const previousDocument = globalThis.document;
  let assignedText = "";
  const attributes = [];
  const fakeNode = {
    dataset: {},
    setAttribute(name, value) { attributes.push([name, value]); },
    appendChild() {},
    set textContent(value) { assignedText = value; }
  };
  globalThis.document = { createElement: () => fakeNode };
  try {
    const payload = "<img src=x onerror=alert(1)>";
    el("p", { textContent: payload });
    assert.equal(assignedText, payload);
    el("a", { href: "javascript:alert(1)" });
    el("img", { src: "https://example.invalid/photo.png" });
    el("img", { src: "/api/items/F-01/image" });
    assert.deepEqual(attributes, [["src", "/api/items/F-01/image"]]);
  } finally {
    globalThis.document = previousDocument;
  }
});
