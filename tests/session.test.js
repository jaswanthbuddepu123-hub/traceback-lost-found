import test from "node:test";
import assert from "node:assert/strict";
import { signSession, verifySession } from "../src/services/sessionService.js";

test("session round trip and tamper checks", () => {
  const now = 1_700_000_000_000;
  const token = signSession({ uid: "user-aarav", role: "user" }, "secret", now);
  assert.deepEqual(verifySession(token, "secret", now + 1000), { uid: "user-aarav", role: "user", exp: now + 8 * 60 * 60 * 1000 });
  const tamperedPayload = Buffer.from(JSON.stringify({ uid: "user-meera", role: "user", exp: now + 8 * 60 * 60 * 1000 })).toString("base64url");
  assert.equal(verifySession(`${tamperedPayload}.${token.split(".")[1]}`, "secret", now), null);
  assert.equal(verifySession(`${token.slice(0, -1)}x`, "secret", now), null);
  assert.equal(verifySession(token, "wrong-secret", now), null);
  assert.equal(verifySession(token, "secret", now + 8 * 60 * 60 * 1000), null);
  assert.equal(verifySession("garbage", "secret", now), null);
});
