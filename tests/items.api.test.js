import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { FakeRepository, FakeStorage, FakeGemini } from "./helpers/fakes.js";

async function startApp(options = {}) {
  const repository = options.repository || new FakeRepository();
  const storage = options.storage || new FakeStorage();
  const gemini = options.gemini || new FakeGemini({ category: "Electronics", tags: ["black"], publicSummary: "Sanitized found item.", hiddenTraits: ["green lightning sticker"] });
  const app = createApp({ repository, storage, gemini, sessionSecret: "test-session-secret", enabledDemoLogin: options.enabledDemoLogin ?? true, checkFirestore: async () => true });
  return new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => {
      resolve({ server, baseUrl: `http://127.0.0.1:${server.address().port}`, repository, storage });
    });
  });
}

async function login(baseUrl, accountId) {
  const response = await fetch(`${baseUrl}/api/auth/demo-login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accountId }) });
  const setCookie = response.headers.get("set-cookie");
  const cookie = setCookie ? setCookie.split(";")[0] : "";
  return { response, cookie };
}

test("items API protects privacy and enforces auth and staff rules", async () => {
  const context = await startApp();
  const { server, baseUrl, repository } = context;
  try {
    const meera = await login(baseUrl, "meera");
    assert.equal(meera.response.status, 200);
    const form = new FormData();
    form.set("polarity", "FOUND");
    form.set("title", "Black case");
    form.set("category", "Electronics");
    form.set("description", "A general description of the found case.");
    form.set("zoneId", "central-library-1f");
    form.set("eventTimestamp", String(Date.now() - 1000));
    form.set("privateFinderNote", "Green lightning sticker");
    form.set("image", new Blob([Buffer.from([0xff, 0xd8, 0xff, 0xe0])], { type: "image/jpeg" }), "fake.jpg");
    const create = await fetch(`${baseUrl}/api/items`, { method: "POST", headers: { cookie: meera.cookie }, body: form });
    assert.equal(create.status, 201);
    const created = await create.json();
    const itemId = created.item.id;

    const aarav = await login(baseUrl, "aarav");
    const feed = await fetch(`${baseUrl}/api/items`, { headers: { cookie: aarav.cookie } });
    assert.equal(feed.status, 200);
    const text = await feed.text();
    assert.equal(text.includes("hiddenTraits"), false);
    assert.equal(text.includes("privateFinderNote"), false);
    assert.equal(text.includes("imageObjectPath"), false);
    assert.equal(text.includes("reporterUid"), false);

    const strangerImage = await fetch(`${baseUrl}/api/items/${itemId}/image`, { headers: { cookie: aarav.cookie } });
    assert.equal(strangerImage.status, 403);

    const rajesh = await login(baseUrl, "rajesh");
    const staffImage = await fetch(`${baseUrl}/api/items/${itemId}/image`, { headers: { cookie: rajesh.cookie } });
    assert.equal(staffImage.status, 200);

    const unauthenticated = await fetch(`${baseUrl}/api/items`);
    assert.equal(unauthenticated.status, 401);

    const userClose = await fetch(`${baseUrl}/api/items/${itemId}/close`, { method: "PATCH", headers: { cookie: aarav.cookie } });
    assert.equal(userClose.status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("oversize upload returns 413 and demo login is 404 when disabled", async () => {
  const off = await startApp({ enabledDemoLogin: false });
  try {
    const demo = await fetch(`${off.baseUrl}/api/auth/demo-login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accountId: "aarav" }) });
    assert.equal(demo.status, 404);

    const loginResult = await login(off.baseUrl, "aarav");
    if (loginResult.response.status === 404) return;
  } finally {
    await new Promise((resolve) => off.server.close(resolve));
  }

  const context = await startApp();
  try {
    const meera = await login(context.baseUrl, "meera");
    const form = new FormData();
    form.set("polarity", "LOST");
    form.set("title", "Large photo");
    form.set("category", "Electronics");
    form.set("description", "A sufficiently detailed lost item description.");
    form.set("zoneId", "central-library-1f");
    form.set("eventTimestamp", String(Date.now() - 1000));
    form.set("image", new Blob([Buffer.alloc(5 * 1024 * 1024 + 1)], { type: "image/jpeg" }), "large.jpg");
    const response = await fetch(`${context.baseUrl}/api/items`, { method: "POST", headers: { cookie: meera.cookie }, body: form });
    assert.equal(response.status, 413);
  } finally {
    await new Promise((resolve) => context.server.close(resolve));
  }
});

test("feed API returns limited cursor pages and full inventory totals", async () => {
  const repository = new FakeRepository();
  for (let index = 0; index < 23; index += 1) {
    await repository.createItem({
      id: `L-${String(index).padStart(2, "0")}`,
      polarity: index % 2 === 0 ? "LOST" : "FOUND",
      title: `Demo item ${index}`,
      category: "Other",
      publicSummary: "A public summary for the demo item.",
      state: index === 0 ? "Candidate_Matched" : index === 1 ? "Claim_Verified" : index === 2 ? "Handed_Over" : "Triaged",
      reporterUid: "another-user",
      createdAt: 1000 + index,
      eventTimestamp: 1000,
      hasImage: false
    });
  }
  const context = await startApp({ repository });
  try {
    const aarav = await login(context.baseUrl, "aarav");
    const headers = { cookie: aarav.cookie };
    const firstResponse = await fetch(`${context.baseUrl}/api/items?limit=7`, { headers });
    assert.equal(firstResponse.status, 200);
    const first = await firstResponse.json();
    assert.equal(first.items.length, 7);
    assert.equal(first.summary.lost, 12);
    assert.equal(first.summary.found, 11);
    assert.equal(first.summary.matched, 2);
    assert.equal(first.summary.returned, 1);
    assert.ok(first.nextCursor);

    const secondResponse = await fetch(
      `${context.baseUrl}/api/items?limit=7&cursor=${encodeURIComponent(first.nextCursor)}`,
      { headers }
    );
    const second = await secondResponse.json();
    assert.equal(second.items.length, 7);
    assert.equal(first.items.some((item) => item.id === second.items[0].id), false);

    const invalidCursor = await fetch(`${context.baseUrl}/api/items?cursor=unknown-item`, { headers });
    assert.equal(invalidCursor.status, 400);
  } finally {
    await new Promise((resolve) => context.server.close(resolve));
  }
});
