// Şarkı sözü mantığı testleri (yalnızca sentetik veri, ağ yok): `node --test scripts/lyrics-logic.test.mjs`
import test from "node:test";
import assert from "node:assert/strict";
import {
  hasText,
  lineAt,
  nextStart,
  parseLrc,
  posNow,
  syncClock,
  trackKey,
  viewAt,
} from "../src/windows/flyout/lyricsLogic.ts";

test("[mm:ss.xx] ve [mm:ss.xxx] biçimleri ms'ye çevrilir", () => {
  const l = parseLrc("[00:12.34]bir\n[01:02.500]iki\n[00:03.05]üç\n[00:07]dört\n[00:08.5]beş");
  assert.deepEqual(
    l.map((x) => [x.t, x.text]),
    [
      [3050, "üç"],
      [7000, "dört"],
      [8500, "beş"],
      [12340, "bir"],
      [62500, "iki"],
    ],
  );
});

test("bir satırda birden çok zaman damgası: her biri ayrı satır, sıralı", () => {
  const l = parseLrc("[00:10.00][01:20.00] nakarat \n[00:30.00]kıta");
  assert.deepEqual(
    l.map((x) => [x.t, x.text]),
    [
      [10000, "nakarat"],
      [30000, "kıta"],
      [80000, "nakarat"],
    ],
  );
});

test("üst veri etiketleri, damgasız ve bozuk satırlar atılır", () => {
  const l = parseLrc(
    "[ar:Sanatçı]\n[ti:Ad]\n[al:Albüm]\n[by:biri]\n\nsadece metin\n[xx:yy]z\n[00:05.00]ok",
  );
  assert.deepEqual(l, [{ t: 5000, text: "ok" }]);
});

test("boş metinli damga ara satırı olarak kalır; hasText yalnız boşlarda false", () => {
  const l = parseLrc("[00:01.00]a\n[00:05.00]\n[00:09.00]b\r\n");
  assert.equal(l.length, 3);
  assert.equal(l[1].text, "");
  assert.equal(hasText(l), true);
  assert.equal(hasText(parseLrc("[00:01.00]\n[00:02.00]  ")), false);
  assert.equal(hasText([]), false);
});

test("[offset:] etiketi ve sözcük damgaları", () => {
  const l = parseLrc("[offset:+500]\n[00:10.00]<00:10.00>mer<00:10.40>haba");
  assert.deepEqual(l, [{ t: 9500, text: "merhaba" }]);
  assert.deepEqual(parseLrc("[offset:-250]\n[00:01.00]x"), [{ t: 1250, text: "x" }]);
  assert.equal(parseLrc("[offset:+5000]\n[00:01.00]x")[0].t, 0);
});

test("aynı anda başlayan satırlar dosya sırasını korur", () => {
  const l = parseLrc("[00:01.00]a\n[00:01.00]b\n[00:00.50]c");
  assert.deepEqual(
    l.map((x) => x.text),
    ["c", "a", "b"],
  );
});

const L = parseLrc("[00:05.00]bir\n[00:10.00]iki\n[00:15.00]\n[00:20.00]dört");

test("lineAt: ilk satırdan önce -1, sınırda yeni satır, sonda son satır", () => {
  assert.equal(lineAt(L, 0), -1);
  assert.equal(lineAt(L, 4999), -1);
  assert.equal(lineAt(L, 5000), 0);
  assert.equal(lineAt(L, 9999), 0);
  assert.equal(lineAt(L, 10000), 1);
  assert.equal(lineAt(L, 17000), 2);
  assert.equal(lineAt(L, 999999), 3);
  assert.equal(lineAt([], 5), -1);
});

test("viewAt ve nextStart", () => {
  assert.deepEqual(viewAt(L, 1), { prev: "bir", cur: "iki", next: "" });
  assert.deepEqual(viewAt(L, -1), { prev: "", cur: "", next: "bir" });
  assert.deepEqual(viewAt(L, 3), { prev: "", cur: "dört", next: "" });
  assert.equal(nextStart(L, 1), 15000);
  assert.equal(nextStart(L, 3), null);
  assert.equal(nextStart(L, -1), 5000);
});

test("posNow: çalarken ilerler, duraklatılmışsa donar", () => {
  assert.equal(posNow({ pos: 1000, at: 100, playing: true }, 600), 1500);
  assert.equal(posNow({ pos: 1000, at: 100, playing: false }, 600), 1000);
  // Saat geri giderse konum geri gitmez.
  assert.equal(posNow({ pos: 1000, at: 100, playing: true }, 50), 1000);
});

test("syncClock: ilk bildirim, küçük sapma yumuşatılır, büyük sapma (sarma) alınır", () => {
  let c = syncClock(null, 20_000, true, 1000);
  assert.deepEqual(c, { pos: 20_000, at: 1000, playing: true });
  // 2 sn sonra oynatıcı 22_150 dedi (yerel 22_000): 150 ms sapma, yerel saat korunur.
  const kept = syncClock(c, 22_150, true, 3000);
  assert.deepEqual(kept, c);
  // Kullanıcı ileri sardı.
  const seek = syncClock(c, 90_000, true, 3000);
  assert.deepEqual(seek, { pos: 90_000, at: 3000, playing: true });
  assert.equal(lineAt(L, posNow(seek, 3500)), 3);
  // Geri sarma.
  const back = syncClock(seek, 1000, true, 4000);
  assert.equal(posNow(back, 4000), 1000);
});

test("syncClock: duraklatma donar, sürdürme yeniden kurulur", () => {
  const playing = syncClock(null, 10_000, true, 0);
  const paused = syncClock(playing, 12_000, false, 2000);
  assert.deepEqual(paused, { pos: 12_000, at: 2000, playing: false });
  assert.equal(posNow(paused, 60_000), 12_000);
  // Duraklatılmışken küçük sapma yeni konumu alır (donuk saat).
  assert.equal(syncClock(paused, 12_100, false, 5000).pos, 12_100);
  const resumed = syncClock(paused, 12_000, true, 9000);
  assert.equal(posNow(resumed, 9500), 12_500);
});

test("trackKey: büyük/küçük harf ve boşluk duyarsız, albüm ayırır", () => {
  const a = { title: " Şarkı ", artist: "X", album: "Y", sourceApp: "app" };
  assert.equal(trackKey(a), trackKey({ ...a, title: "şarkı" }));
  assert.notEqual(trackKey(a), trackKey({ ...a, album: "Z" }));
  assert.notEqual(trackKey(a), trackKey({ ...a, sourceApp: "other" }));
});
