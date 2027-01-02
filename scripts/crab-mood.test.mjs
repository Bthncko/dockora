// Yengecin hâlleri: `node --test scripts/*.test.mjs`
import test from "node:test";
import assert from "node:assert/strict";
import {
  SCENE_EVERY,
  isParty,
  pickMood,
  sceneFrame,
  sleepAfterMs,
  weatherMood,
} from "../src/widgets/aiUsage/mood.ts";

const mood = (s = {}) =>
  pickMood({
    waiting: false,
    unseen: false,
    cheer: false,
    working: false,
    playing: false,
    asleep: false,
    tired: false,
    party: false,
    weather: null,
    ...s,
  });

test("öncelik: seni bekliyor > iş bitti > çalışma > müzik > uyku > yağmur", () => {
  const all = { cheer: true, working: true, playing: true, asleep: true, weather: "rain" };
  assert.equal(mood({ ...all, waiting: true }).scene, "ask");
  assert.equal(mood(all).scene, "done");
  assert.equal(mood({ ...all, cheer: false }).scene, "work");
  assert.equal(mood({ ...all, cheer: false, working: false }).scene, "music");
  assert.equal(mood({ asleep: true, weather: "rain" }).scene, "sleep");
  assert.equal(mood({ weather: "rain" }).scene, "rain");
  assert.equal(mood().scene, "idle");
});

test("çalışırken müzik: laptop ve kulaklık birlikte", () => {
  const m = mood({ working: true, playing: true });
  assert.deepEqual([m.scene, m.phones], ["work", true]);
});

test("başta tek şey durur; laptop varken atkı yok", () => {
  assert.equal(mood({ party: true, weather: "cold" }).hat, "party");
  assert.equal(mood({ weather: "cold" }).hat, "beanie");
  assert.equal(mood({ playing: true, party: true, weather: "cold" }).hat, null);
  assert.equal(mood({ weather: "rain" }).hat, null);
  assert.equal(mood({ weather: "cold" }).scarf, true);
  assert.equal(mood({ working: true, weather: "cold" }).scarf, false);
  assert.equal(mood({ party: true, weather: "rain" }).scene, "idle");
});

test("yorgunluk yalnız yüzü değiştirir; uykuda ve sevinirken yok", () => {
  const m = mood({ tired: true, working: true });
  assert.deepEqual([m.scene, m.tired], ["work", true]);
  assert.equal(mood({ tired: true, asleep: true }).tired, false);
  assert.equal(mood({ tired: true, cheer: true }).tired, false);
});

test("işaret: beklerken ünlem; görülmemiş iş onay (sevinirken yok)", () => {
  assert.equal(mood({ waiting: true, unseen: true }).badge, "ask");
  assert.deepEqual([mood({ unseen: true }).badge, mood({ unseen: true }).scene], ["done", "idle"]);
  assert.equal(mood({ unseen: true, asleep: true }).badge, "done");
  assert.equal(mood({ unseen: true, cheer: true }).badge, null);
  assert.equal(mood().badge, null);
});

test("hava: yağış türü, soğuk sınırı, Fahrenheit, eski veri", () => {
  const now = 1e12;
  const w = (temperature, age = 0) => ({ temperature, fetchedAt: now - age });
  for (const k of ["rain", "drizzle", "thunder"])
    assert.equal(weatherMood(w(12), k, "C", now), "rain");
  assert.equal(weatherMood(w(5), "snow", "C", now), "cold");
  assert.equal(weatherMood(w(3), "cloud", "C", now), "cold");
  assert.equal(weatherMood(w(4), "cloud", "C", now), null);
  assert.equal(weatherMood(w(37), "clear", "F", now), "cold");
  assert.equal(weatherMood(w(50), "clear", "F", now), null);
  assert.equal(weatherMood(w(0, 2 * 3_600_000), "snow", "C", now), null);
  assert.equal(weatherMood(null, null, "C", now), null);
});

test("yılbaşı iki gün, gece çabuk uyur", () => {
  assert.deepEqual(
    [
      new Date(2026, 11, 30),
      new Date(2026, 11, 31),
      new Date(2027, 0, 1),
      new Date(2027, 0, 2),
    ].map(isParty),
    [false, true, true, false],
  );
  assert.equal(sleepAfterMs(new Date(2027, 0, 5, 23, 30)), 600_000);
  assert.equal(sleepAfterMs(new Date(2027, 0, 5, 6, 59)), 600_000);
  assert.equal(sleepAfterMs(new Date(2027, 0, 5, 7, 0)), 3_600_000);
});

test("saniyede en çok 5 kare; kaymalar yarım karenin katı", () => {
  for (const [scene, every] of Object.entries(SCENE_EVERY)) {
    assert.ok(every >= 2 && Number.isInteger(Math.log2(every)), scene);
    for (let n = 0; n < 60; n++)
      for (const v of Object.values(sceneFrame(scene, n)))
        if (Array.isArray(v))
          for (const x of v) assert.ok(Number.isInteger(x * 2), `${scene} ${x}`);
  }
});
