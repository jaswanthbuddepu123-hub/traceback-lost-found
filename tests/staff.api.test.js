import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { signSession } from "../src/services/sessionService.js";
import { FakeRepository } from "./helpers/fakes.js";
import { seed } from "../src/services/seedService.js";

async function startStaffApi({ enabledDemoSeed = false } = {}) {
  const repository = new FakeRepository();
  const sessionSecret = "staff-api-test-secret";
  const app = createApp({
    repository,
    sessionSecret,
    enabledDemoSeed,
    seedService: (now) => seed({ repository }, now)
  });
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const cookie = (uid, role = "user") => `traceback_session=${signSession({ uid, role }, sessionSecret)}`;
  return { repository, server, baseUrl, cookie };
}

test("staff-only routes reject normal users and cap audit logs at 50", async () => {
  const context = await startStaffApi();
  const { repository, server, baseUrl, cookie } = context;
  try {
    await repository.saveMatch({
      id: "L-staff__F-staff", lostItemId: "L-staff", foundItemId: "F-staff",
      tier: "High", status: "Pending", scores: { total: 92 },
      hiddenTraits: ["STAFF_SECRET_SENTINEL"]
    });
    await repository.saveClaim({
      id: "claim-locked-staff", foundItemId: "F-staff", lostItemId: "L-staff",
      claimantUid: "claimant", state: "Rejected_Locked", questions: [],
      attemptsUsed: 3, maxAttempts: 3
    });
    await repository.saveClaim({
      id: "claim-handover-staff", foundItemId: "F-staff", lostItemId: "L-staff",
      claimantUid: "claimant", state: "Handover_Scheduled", questions: [],
      attemptsUsed: 1, maxAttempts: 3
    });
    const triageResponse = await fetch(`${baseUrl}/api/staff/triage`, {
      headers: { cookie: cookie("staff", "staff") }
    });
    assert.equal(triageResponse.status, 200);
    const triageText = await triageResponse.text();
    assert.match(triageText, /claim-locked-staff/);
    assert.match(triageText, /claim-handover-staff/);
    assert.equal(triageText.includes("STAFF_SECRET_SENTINEL"), false);

    for (let index = 0; index < 55; index += 1) {
      await repository.addAgentLog({
        agentName: "Test", action: "TEST", usedGemini: false,
        summary: `log ${index}`, createdAt: index
      });
    }
    const userResponse = await fetch(`${baseUrl}/api/staff/logs`, { headers: { cookie: cookie("user") } });
    assert.equal(userResponse.status, 403);
    const staffResponse = await fetch(`${baseUrl}/api/staff/logs?limit=500`, {
      headers: { cookie: cookie("staff", "staff") }
    });
    assert.equal(staffResponse.status, 200);
    assert.equal((await staffResponse.json()).logs.length, 50);
    const unauthenticated = await fetch(`${baseUrl}/api/staff/triage`);
    assert.equal(unauthenticated.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("demo seed endpoint is gated and returns a seeded count when enabled", async () => {
  const disabled = await startStaffApi({ enabledDemoSeed: false });
  try {
    const response = await fetch(`${disabled.baseUrl}/api/staff/seed`, {
      method: "POST",
      headers: { cookie: disabled.cookie("staff", "staff") }
    });
    assert.equal(response.status, 404);
  } finally {
    await new Promise((resolve) => disabled.server.close(resolve));
  }

  const enabled = await startStaffApi({ enabledDemoSeed: true });
  try {
    const response = await fetch(`${enabled.baseUrl}/api/staff/seed`, {
      method: "POST",
      headers: { cookie: enabled.cookie("staff", "staff") }
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).seededCount, 10);
  } finally {
    await new Promise((resolve) => enabled.server.close(resolve));
  }
});
