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
import { cellSize } from "../src/lib/cellSize.ts";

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

test("ilerlerken bacaklar sırayla kalkar; zıplarken ve dururken hepsi yerde", () => {
  const down = (t) => assert.deepEqual([walkPose(t).legsA, walkPose(t).legsB], ["", ""], `${t}`);
  [0.2, 0.4, 1, 5].forEach(down);
  const lifted = new Set();
  for (let t = 0.5; t < 0.8; t += 0.02) {
    const p = walkPose(t);
    assert.equal([p.legsA, p.legsB].filter(Boolean).length, 1, `${t}`);
    lifted.add(p.legsA ? "A" : "B");
  }
  assert.equal(lifted.size, 2);
});

test("her kare tam sayıda ekran pikseli, boyut istenene yakın", () => {
  for (const scale of [0.85, 1, 1.0625, 1.125, 1.25, 1.5, 1.75, 2, 2.5, 3])
    for (const size of [21, 30]) {
      const px = cellSize(size, 14, scale) * scale;
      assert.ok(Math.abs(px - Math.round(px)) < 1e-9 && px >= 2, `${scale} ${px}`);
      assert.ok(cellSize(size, 14, scale) * 14 < size * 1.6, `${scale}`);
    }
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

test("kollar kalkar, yukarıda bekler, iner", () => {
  assert.deepEqual(
    [0, 0.25, 0.5, 0.75, 1].map((t) => Math.abs(num(snapPose(t)))),
    [0, 1, 1, 1, 0],
  );
});

test("çalışırken bacaklar her karede değişir, gövde ve kollar arada kalkar", () => {
  const p = Array.from({ length: 20 }, (_, n) => workPose(n));
  p.slice(1).forEach((x, i) => assert.notEqual(x.legsA, p[i].legsA));
  assert.equal(p.filter((x) => x.body).length, 10);
  assert.equal(p.filter((x) => x.arms).length, 4);
});
