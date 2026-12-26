// Yengeç yürüyüşü testleri: `node --test scripts/`
import test from "node:test";
import assert from "node:assert/strict";
import { WALK_FRAME_MS, WALK_MS, walkPose } from "../src/widgets/aiUsage/walk.ts";

const xy = (t) =>
  walkPose(t)
    .body.match(/-?\d+\.\d+/g)
    .map(Number);

test("yerinde başlar, yerinde biter; ara duraklar doğru", () => {
  assert.deepEqual(xy(0).map(Math.abs), [0, 0]);
  assert.deepEqual(xy(1).map(Math.abs), [0, 0]);
  assert.deepEqual(xy(0.33), [-1, -1]);
  assert.deepEqual(xy(0.8).map(Math.abs), [1, 0]);
  assert.deepEqual(xy(5).map(Math.abs), [0, 0]);
});

test("saniyede 12-15 kare ve kareler arası sıçrama yok", () => {
  const fps = 1000 / WALK_FRAME_MS;
  assert.ok(fps >= 12 && fps <= 15);
  let prev = xy(0);
  for (let ms = 0; ms <= WALK_MS; ms += WALK_FRAME_MS) {
    const now = xy(ms / WALK_MS);
    assert.ok(Math.hypot(now[0] - prev[0], now[1] - prev[1]) < 0.35, `${ms} ms`);
    prev = now;
  }
});

test("bacaklar yürürken iki kez toplanır", () => {
  assert.equal(walkPose(0.05).legs, "");
  assert.equal(walkPose(0.2).legs, "scaleX(0.9)");
  assert.equal(walkPose(0.4).legs, "");
  assert.equal(walkPose(0.5).legs, "scaleX(0.9)");
  assert.equal(walkPose(0.9).legs, "");
});
