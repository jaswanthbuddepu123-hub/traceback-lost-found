import test from "node:test";
import assert from "node:assert/strict";
import { itemReportSchema } from "../src/validators/itemValidator.js";

const base = { title: "Black earbuds", category: "Electronics", description: "A pair of black wireless earbuds.", zoneId: "central-library-1f", eventTimestamp: Date.now() - 1000 };

test("valid LOST and FOUND reports pass", () => {
  assert.equal(itemReportSchema.safeParse({ ...base, polarity: "LOST" }).success, true);
  assert.equal(itemReportSchema.safeParse({ ...base, polarity: "FOUND", privateFinderNote: "Green sticker inside" }).success, true);
});

test("bad fields use validation failures", () => {
  assert.equal(itemReportSchema.safeParse({ ...base, polarity: "LOST", title: "x" }).success, false);
  assert.equal(itemReportSchema.safeParse({ ...base, polarity: "LOST", category: "Cars" }).success, false);
  assert.equal(itemReportSchema.safeParse({ ...base, polarity: "LOST", description: "short" }).success, false);
  assert.equal(itemReportSchema.safeParse({ ...base, polarity: "LOST", zoneId: "unknown" }).success, false);
  assert.equal(itemReportSchema.safeParse({ ...base, polarity: "LOST", privateFinderNote: "secret" }).success, false);
  const future = itemReportSchema.safeParse({ ...base, polarity: "LOST", eventTimestamp: Date.now() + 60000 });
  assert.equal(future.success, false);
  assert.match(future.error.issues[0].message, /future/i);
});
