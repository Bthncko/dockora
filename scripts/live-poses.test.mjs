// Adadaki canlı hareketlerin testleri: `node --test scripts/`
import test from "node:test";
import assert from "node:assert/strict";
import { dotPose, pulse, waveScale } from "../src/windows/flyout/livePoses.ts";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);
const times = Array.from({ length: 200 }, (_, n) => n * 110);

test("müzik çubukları 0,3-1 arasında kalır, tepe ve dip doğru, dördü farklı evrede", () => {
  near(waveScale(0, 0), 0.3);
  near(waveScale(450, 0), 1);
  near(waveScale(900, 0), 0.3);
  for (const ms of times)
    for (let b = 0; b < 4; b++) {
      const v = waveScale(ms, b);
      assert.ok(v >= 0.3 && v <= 1);
    }
  assert.equal(new Set([0, 1, 2, 3].map((b) => waveScale(100, b).toFixed(3))).size, 4);
});

test("noktalar sırayla parlar; başlangıçta da taşma yok", () => {
  near(dotPose(400, 0).opacity, 1);
  near(dotPose(560, 1).opacity, 1);
  near(dotPose(400, 0).y, -1.5);
  for (const ms of times)
    for (let d = 0; d < 3; d++) {
      const p = dotPose(ms, d);
      assert.ok(p.opacity >= 0.35 && p.opacity <= 1 && p.y <= 0 && p.y >= -1.5);
    }
});

test("kullanımda noktası 1-0,45 arasında nefes alır", () => {
  near(pulse(0), 1);
  near(pulse(900), 0.45);
  near(pulse(1800), 1);
});
