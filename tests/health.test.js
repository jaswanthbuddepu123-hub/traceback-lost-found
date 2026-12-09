import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";

async function startTestServer() {
  // Pass deterministic offline stub so unit tests never require network or GCP credentials
  const app = createApp({ checkFirestore: async () => false });
  return new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test("GET /api/health returns 200 and expected status payload", async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);

    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.service, "traceback");
    assert.equal(typeof body.geminiReady, "boolean");
    assert.equal(typeof body.firestoreReady, "boolean");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Unknown route returns 404 JSON error without leaking internals", async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(res.status, 404);

    const body = await res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error.code, "NOT_FOUND");
    assert.equal(typeof body.error.message, "string");
    assert.equal("stack" in body, false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
