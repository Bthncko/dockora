// Yağış mantığı testleri (yalnızca sentetik veri): `node --test scripts/`
import test from "node:test";
import assert from "node:assert/strict";
import {
  detectRain,
  initRain,
  intensityOf,
  minutesLabel,
  parseSlots,
  SLOT_MS,
  stepRain,
} from "../src/windows/flyout/rainLogic.ts";

const MIN = 60_000;
const T0 = Date.parse("2026-12-14T10:00:00Z");
/** `n` dilim: ilk dilim T0'da başlar; `mm` dizisi sırayla. */
const slots = (mm, first = T0) =>
  mm.map((v, i) => ({ start: first + i * SLOT_MS, mm: v, prob: null }));

test("yağış 30 dk sonra başlıyor: olay bulunur", () => {
  const s = slots([0, 0, 0.3, 0.5, 0, 0, 0, 0]);
  const ev = detectRain(s, T0 + 5 * MIN);
  assert.equal(ev?.start, T0 + 30 * MIN);
  assert.equal(ev?.peakMm, 0.5);
  assert.equal(ev?.intensity, "light");
  assert.equal(minutesLabel(ev.start, T0 + 5 * MIN), 30);
  assert.equal(ev?.strip.length, 8);
});

test("zaten yağıyorsa uyarı yok", () => {
  const s = slots([0.4, 0.4, 0, 0, 1, 0, 0, 0]);
  assert.equal(detectRain(s, T0 + 5 * MIN), null);
});

test("60 dk'dan sonra başlayan yağış uyarılmaz, eşik altı yağış yok sayılır", () => {
  assert.equal(detectRain(slots([0, 0, 0, 0, 0, 0.5, 0, 0]), T0), null);
  assert.equal(detectRain(slots([0, 0.05, 0.09, 0, 0, 0, 0, 0]), T0), null);
});

test("şiddet eşikleri ve dilime yuvarlama", () => {
  assert.equal(intensityOf(0.2), "light");
  assert.equal(intensityOf(1), "moderate");
  assert.equal(intensityOf(3), "heavy");
  assert.equal(minutesLabel(T0 + 14 * MIN, T0), 15);
  assert.equal(minutesLabel(T0 + 3 * MIN, T0), 0);
  assert.equal(minutesLabel(T0 - MIN, T0), 0);
});

test("olay şiddeti ardışık dilimlerin en yükseğinden", () => {
  const ev = detectRain(slots([0, 0.3, 2.5, 0.3, 0, 3, 0, 0]), T0);
  assert.equal(ev?.intensity, "heavy");
  assert.equal(ev?.peakMm, 2.5);
});

test("minutely_15 zamanları dilim sonudur: başlangıç 15 dk geri", () => {
  const json = {
    minutely_15: {
      time: ["2026-12-14T10:15", "2026-12-14T10:30"],
      precipitation: [0, 0.4],
      precipitation_probability: [10, 80],
    },
  };
  const s = parseSlots(json);
  assert.equal(s?.[1].start, T0 + 15 * MIN);
  assert.equal(s?.[1].prob, 80);
  assert.equal(parseSlots({}), null);
  assert.equal(parseSlots({ minutely_15: { time: [], precipitation: [] } }), null);
});

test("aynı olay günde bir kez: başlayınca biter, sonraki yoklamada geri gelmez", () => {
  const s = slots([0, 0, 0.3, 0.3, 0, 0, 0, 0]);
  let st = initRain(T0);
  st = stepRain(st, detectRain(s, T0), T0);
  assert.equal(st.current?.start, T0 + 30 * MIN);
  // Başlangıç anı: etkinlik biter ve "uyarıldı" yazılır.
  const at = T0 + 30 * MIN;
  st = stepRain(st, detectRain(s, at), at);
  assert.equal(st.current, null);
  assert.deepEqual(st.done, [T0 + 30 * MIN]);
  // Tahmin bir dilim kayarsa da (yeni yoklama) aynı olay: yeniden uyarılmaz.
  const shifted = slots([0, 0, 0, 0.3, 0.3, 0, 0, 0]);
  st = stepRain(st, detectRain(shifted, at - 10 * MIN), at - 10 * MIN);
  assert.equal(st.current, null);
});

test("tahmin kalkarsa etkinlik kalkar ama uyarıldı sayılmaz; sonra geri gelebilir", () => {
  const s = slots([0, 0, 0.3, 0, 0, 0, 0, 0]);
  let st = stepRain(initRain(T0), detectRain(s, T0), T0);
  assert.ok(st.current);
  st = stepRain(st, null, T0 + 5 * MIN);
  assert.equal(st.current, null);
  assert.deepEqual(st.done, []);
  st = stepRain(st, detectRain(s, T0 + 10 * MIN), T0 + 10 * MIN);
  assert.ok(st.current);
});

test("gün değişince uyarı kaydı sıfırlanır; ayrı olay yeniden uyarılır", () => {
  let st = initRain(T0);
  st = { ...st, done: [T0 + 30 * MIN] };
  const later = T0 + 26 * 60 * MIN;
  const s = slots([0, 0, 0.3, 0, 0, 0, 0, 0], later);
  st = stepRain(st, detectRain(s, later), later);
  assert.deepEqual(st.done, []);
  assert.equal(st.current?.start, later + 30 * MIN);
  // Aynı gün, 2 saat sonraki ayrı olay da uyarılır.
  const done = { ...st, current: null, done: [T0 + 30 * MIN] };
  const s2 = slots([0, 0, 0.3, 0, 0, 0, 0, 0], T0 + 3 * 60 * MIN);
  const now2 = T0 + 3 * 60 * MIN;
  assert.ok(stepRain(done, detectRain(s2, now2), now2).current);
});
