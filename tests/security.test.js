import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createApp } from "../src/app.js";
import { createAuthRouter } from "../src/routes/authRoutes.js";
import { signSession } from "../src/services/sessionService.js";
import { FakeRepository } from "./helpers/fakes.js";

async function listen(app) {
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  return { server, baseUrl: `http://127.0.0.1:${server.address().port}` };
}

async function login(baseUrl) {
  return fetch(`${baseUrl}/api/auth/demo-login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ accountId: "aarav" })
  });
}

test("auth cookies use HttpOnly and SameSite and add Secure in production", async () => {
  for (const nodeEnv of ["development", "production"]) {
    const app = express();
    app.use(express.json());
    app.use(createAuthRouter({ sessionSecret: "security-test-secret", enabled: true, nodeEnv }));
    const { server, baseUrl } = await listen(app);
    try {
      const signedIn = await login(baseUrl);
      assert.equal(signedIn.status, 200);
      const setCookie = signedIn.headers.get("set-cookie");
      assert.match(setCookie, /HttpOnly/i);
      assert.match(setCookie, /SameSite=Lax/i);
      assert.equal(/;\s*Secure(?:;|$)/i.test(setCookie), nodeEnv === "production");

      const cookie = setCookie.split(";")[0];
      const signedOut = await fetch(`${baseUrl}/api/auth/logout`, {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: "{}"
      });
      assert.equal(signedOut.status, 200);
      const logoutCookie = signedOut.headers.get("set-cookie");
      assert.match(logoutCookie, /HttpOnly/i);
      assert.match(logoutCookie, /SameSite=Lax/i);
      assert.equal(/;\s*Secure(?:;|$)/i.test(logoutCookie), nodeEnv === "production");
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }
});

test("routes reject unvalidated path, query, and body inputs", async () => {
  const app = createApp({
    repository: new FakeRepository(),
    sessionSecret: "security-route-test-secret",
    enabledDemoLogin: true,
    checkFirestore: async () => true
  });
  const { server, baseUrl } = await listen(app);
  try {
    const signedIn = await login(baseUrl);
    const cookie = signedIn.headers.get("set-cookie").split(";")[0];
    const headers = { cookie, "content-type": "application/json" };
    const invalidRequests = [
      fetch(`${baseUrl}/api/items?ignored=yes`, { headers }),
      fetch(`${baseUrl}/api/items/not%20an%20id`, { headers }),
      fetch(`${baseUrl}/api/items/F-01/image?ignored=yes`, { headers }),
      fetch(`${baseUrl}/api/notifications?ignored=yes`, { headers }),
      fetch(`${baseUrl}/api/auth/me?ignored=yes`, { headers }),
      fetch(`${baseUrl}/api/health?ignored=yes`),
      fetch(`${baseUrl}/api/items/F-01/close`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ ignored: true })
      }),
      fetch(`${baseUrl}/api/matches/F-01__F-02/select`, {
        method: "POST",
        headers,
        body: JSON.stringify({ ignored: true })
      })
    ];
    const responses = await Promise.all(invalidRequests);
    assert.deepEqual(responses.map((response) => response.status), Array(8).fill(400));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("login and verification endpoints apply request rate limits", async () => {
  const app = createApp({
    repository: new FakeRepository(),
    sessionSecret: "security-rate-test-secret",
    enabledDemoLogin: true,
    checkFirestore: async () => true
  });
  const { server, baseUrl } = await listen(app);
  try {
    let response;
    for (let attempt = 0; attempt < 21; attempt += 1) {
      response = await fetch(`${baseUrl}/api/auth/demo-login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountId: "unknown-account" })
      });
    }
    assert.equal(response.status, 429);

    const cookie = `traceback_session=${signSession({ uid: "user-aarav", role: "user" }, "security-rate-test-secret")}`;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      response = await fetch(`${baseUrl}/api/claims/test-claim/verify`, {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({})
      });
    }
    assert.equal(response.status, 400);
    response = await fetch(`${baseUrl}/api/claims/test-claim/verify`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({})
    });
    assert.equal(response.status, 429);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("JSON responses are compressed when the client accepts gzip", async () => {
  const repository = new FakeRepository();
  for (let index = 0; index < 30; index += 1) {
    await repository.createItem({
      id: `L-${String(index).padStart(2, "0")}`,
      polarity: "LOST",
      title: `Large response item ${index}`,
      category: "Other",
      publicSummary: "Public item summary ".repeat(12),
      state: "Triaged",
      reporterUid: "another-user",
      createdAt: 1000 + index,
      eventTimestamp: 1000,
      hasImage: false
    });
  }
  const app = createApp({
    repository,
    sessionSecret: "security-gzip-test-secret",
    enabledDemoLogin: true,
    checkFirestore: async () => true
  });
  const { server, baseUrl } = await listen(app);
  try {
    const signedIn = await login(baseUrl);
    const response = await fetch(`${baseUrl}/api/items?limit=50`, {
      headers: {
        cookie: signedIn.headers.get("set-cookie").split(";")[0],
        "accept-encoding": "gzip"
      }
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-encoding"), "gzip");
    assert.equal((await response.json()).items.length, 30);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
