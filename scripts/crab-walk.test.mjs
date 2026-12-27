// Yengeç yürüyüşü testleri: `node --test scripts/`
import test from "node:test";
import assert from "node:assert/strict";
import {
  BLINK_MS,
  IDLE_FRAME_MS,
  WALK_MS,
  blinkPose,
  snapPose,
  walkPose,
  workPose,
} from "../src/widgets/aiUsage/poses.ts";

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
  const fps = 1000 / IDLE_FRAME_MS;
  assert.ok(fps >= 12 && fps <= 15);
  let prev = xy(0);
  for (let ms = 0; ms <= WALK_MS; ms += IDLE_FRAME_MS) {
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

const num = (v) => Number(v.match(/-?[\d.]+/)[0]);

test("göz kırpma açık başlar, kapanır, açık biter; 14 karede de kapandığı görülür", () => {
  assert.equal(num(blinkPose(0)), 1);
  assert.equal(num(blinkPose(0.375)), 0.15);
  assert.equal(num(blinkPose(1)), 1);
  const seen = [];
  for (let ms = IDLE_FRAME_MS; ms < BLINK_MS; ms += IDLE_FRAME_MS)
    seen.push(num(blinkPose(ms / BLINK_MS)));
  assert.ok(Math.min(...seen) < 0.3, seen.join(" "));
});

test("kıskaç kalkar, yukarıda bekler, iner", () => {
  assert.deepEqual(
    [0, 0.25, 0.5, 0.75, 1].map((t) => Math.abs(num(snapPose(t)))),
    [0, 1, 1, 1, 0],
  );
});

test("çalışırken bacaklar her karede değişir, gövde ve kıskaç arada kalkar", () => {
  const p = Array.from({ length: 20 }, (_, n) => workPose(n));
  p.slice(1).forEach((x, i) => assert.notEqual(x.legs, p[i].legs));
  assert.equal(p.filter((x) => x.body).length, 10);
  assert.equal(p.filter((x) => x.pincer).length, 4);
});
