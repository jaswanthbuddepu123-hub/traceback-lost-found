import test from "node:test";
import assert from "node:assert/strict";
import { seed } from "../src/services/seedService.js";
import { FakeRepository } from "./helpers/fakes.js";

test("demo seeding is repeatable, preserves non-seed records, and stores secrets separately", async () => {
  const repository = new FakeRepository();
  await repository.createItem({
    id: "L-live-demo", polarity: "LOST", reporterUid: "live-user",
    state: "Triaged", isSeed: false
  });
  const first = await seed({ repository }, 100);
  const second = await seed({ repository }, 200);
  const items = await repository.listItems();
  assert.deepEqual(first, { seededCount: 10 });
  assert.deepEqual(second, { seededCount: 10 });
  assert.equal(items.length, 11);
  assert.equal(await repository.getItem("L-01"), null);
  assert.ok(await repository.getItem("L-live-demo"));
  assert.equal(repository.secrets.size, 6);
  assert.equal((await repository.listClaims()).filter((claim) => claim.isSeed).length, 2);
  assert.equal([...repository.items.values()].filter((item) => item.isSeed).length, 10);
  assert.equal(JSON.stringify(items).includes("green lightning sticker inside lid"), false);
});
