import test from "node:test";
import assert from "node:assert/strict";
import { loadEnv } from "../src/config/env.js";
import { createMemoryServices } from "../src/services/memoryService.js";
import { createSeedService } from "../src/services/seedService.js";

test("DATA_STORE defaults to Firestore and refuses memory mode in production", () => {
  assert.equal(loadEnv({ NODE_ENV: "test" }).DATA_STORE, "firestore");
  assert.throws(
    () => loadEnv({
      NODE_ENV: "production",
      DATA_STORE: "memory",
      SESSION_SECRET: "test-session-secret",
      PIN_SECRET: "test-pin-secret"
    }),
    /DATA_STORE=memory is only available outside production/
  );
});

test("memory services support seeded records and private image round trips", async () => {
  const { repository, storage } = createMemoryServices();
  const seedService = createSeedService({ repository });
  const seeded = await seedService.seed(1_800_000_000_000);
  const items = await repository.listItems();

  assert.equal(seeded.seededCount, 10);
  assert.equal(items.length, 10);
  assert.deepEqual(
    (await repository.getItemSecret("F-01")).hiddenTraits,
    ["green lightning sticker inside lid", "scuffed hinge", "USB-C dust plug"]
  );
  assert.equal((await repository.listAgentLogs(1))[0].action, "DEMO_SEEDED");

  const image = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  const path = await storage.uploadImage(image, "image/png", "L-01");
  assert.match(path, /^items\/L-01\/.+\.png$/);
  assert.deepEqual(await storage.readImageBuffer(path), image);
  assert.deepEqual(await storage.readImageStream(path), image);
  assert.equal(await storage.readImageBuffer("missing/image.png"), null);
});
