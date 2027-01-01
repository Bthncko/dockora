// Güvenilmez takvim dosyaları dock'u donduramaz: `node --test scripts/calendar-guard.test.mjs`
// Yalnızca sentetik veri, ağ yok. ical.js güncellenince mutlaka çalıştır (bkz. icalGuard.ts).
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

// i18n yüklenirken belge diline yazıyor; burada tarayıcı yok.
globalThis.document ??= { documentElement: {} };

const vite = await createServer({
  configFile: false,
  logLevel: "error",
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => vite.close());
const { parse, eventsBetween } = await vite.ssrLoadModule("/src/widgets/calendar/ics.ts");
console.warn = () => {};

let uid = 0;
const event = (...lines) =>
  ["BEGIN:VEVENT", `UID:u${uid++}`, "SUMMARY:x", ...lines, "END:VEVENT"].join("\r\n");
const calendar = (...parts) =>
  ["BEGIN:VCALENDAR", "VERSION:2.0", ...parts, "END:VCALENDAR"].join("\r\n");
const from = new Date(2027, 0, 1);
const to = new Date(2027, 1, 1);
const good = () => event("SUMMARY:iyi", "DTSTART:20270105T090000", "DTEND:20270105T100000");

/** Takvimi açar; `ms` içinde bitmeli. Etkinlik sayısını döndürür. */
function count(text, ms) {
  const started = performance.now();
  const list = eventsBetween([parse(text)], from, to);
  const took = performance.now() - started;
  assert.ok(took < ms, `${Math.round(took)} ms sürdü`);
  return list.length;
}

test("sıradan tekrarlar eksiksiz açılır", () => {
  const n = (...lines) => count(calendar(event(...lines)), 2000);
  assert.equal(n("DTSTART:20200101T090000", "DURATION:PT1H", "RRULE:FREQ=DAILY"), 31);
  assert.equal(n("DTSTART:20000103T090000", "RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR"), 13);
  assert.equal(n("DTSTART:19900126T090000", "RRULE:FREQ=MONTHLY;BYDAY=-1FR"), 1);
  assert.equal(n("DTSTART;VALUE=DATE:19500120", "RRULE:FREQ=YEARLY"), 1);
  assert.equal(
    n("DTSTART:20270104T090000", "RRULE:FREQ=DAILY;COUNT=5", "EXDATE:20270105T090000"),
    4,
  );
  // 1960'tan beri dört yılda bir: çok adım, ama geçerli.
  const leap = calendar(
    event("DTSTART:19600229T090000", "RRULE:FREQ=DAILY;BYMONTH=2;BYMONTHDAY=29"),
  );
  const feb28 = [new Date(2028, 1, 1), new Date(2028, 2, 1)];
  assert.equal(eventsBetween([parse(leap)], ...feb28).length, 1);
});

test("önceden başlayıp aralığa taşan tekrar atlanmaz", () => {
  const text = calendar(event("DTSTART:20261220T000000", "DURATION:P14D", "RRULE:FREQ=YEARLY"));
  assert.equal(count(text, 1000), 1);
});

test("taşınmış tekrar yeni yerinde görünür", () => {
  const text = calendar(
    [
      "BEGIN:VEVENT",
      "UID:m",
      "DTSTART:20261201T090000",
      "RRULE:FREQ=MONTHLY;COUNT=1",
      "END:VEVENT",
    ].join("\r\n"),
    [
      "BEGIN:VEVENT",
      "UID:m",
      "RECURRENCE-ID:20261201T090000",
      "DTSTART:20270110T090000",
      "END:VEVENT",
    ].join("\r\n"),
  );
  assert.equal(count(text, 1000), 1);
});

const HOSTILE = {
  "31 Şubat": ["DTSTART:20200101T090000", "RRULE:FREQ=DAILY;BYMONTH=2;BYMONTHDAY=31"],
  "31 Şubat, bitişli": [
    "DTSTART:20200101T090000",
    "RRULE:FREQ=DAILY;UNTIL=20300101T000000Z;BYMONTH=2;BYMONTHDAY=31",
  ],
  "saniyelik 30 Şubat": ["DTSTART:20200101T090000", "RRULE:FREQ=SECONDLY;BYMONTH=2;BYMONTHDAY=30"],
  "olmayan hafta": ["DTSTART:20200101T090000", "RRULE:FREQ=WEEKLY;BYMONTH=2;BYWEEKNO=40"],
  "dev aralık": ["DTSTART:20200101T090000", "RRULE:FREQ=DAILY;INTERVAL=999999999999"],
  "bulunmayan 5. pazartesi": [
    "DTSTART:20000201T090000",
    "RRULE:FREQ=MONTHLY;INTERVAL=4800;BYDAY=5MO",
  ],
  "dev süre": ["DTSTART:20270105T090000", "DURATION:P99999999999999D"],
  "sonsuz süre": ["DTSTART:20270105T090000", `DURATION:P${"9".repeat(400)}D`],
  "dev kural listesi": [
    "DTSTART:20200101T090000",
    `RRULE:FREQ=DAILY;BYMONTH=2;BYMONTHDAY=${Array(100_000).fill("31").join()}`,
  ],
  "ağır ay kuralı": [
    "DTSTART:00010101T090000",
    "RRULE:FREQ=MONTHLY;COUNT=99999;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1",
  ],
};
for (const [name, lines] of Object.entries(HOSTILE)) {
  test(`${name}: durur, diğer etkinlikler görünür`, () => {
    const text = calendar(event(...lines), good());
    const n = count(text, 4000);
    assert.ok(n === 1 || n === 2, `${n} etkinlik`);
    // Dakikalık yenilemede yeniden donmaz.
    count(text, 1500);
  });
}

test("yıllar önce başlamış yüzlerce geçerli etkinlik: hepsi görünür", () => {
  const rules = ["DAILY", "WEEKLY", "WEEKLY;INTERVAL=2", "MONTHLY", "MONTHLY;BYDAY=-1FR"];
  const text = calendar(
    ...Array.from({ length: 500 }, (_, i) =>
      event("DTSTART:20100104T090000", `RRULE:FREQ=${rules[i % rules.length]}`),
    ),
  );
  // Ocak 2027: 31 günlük + 4 haftalık + 2 iki haftalık + 1 + 1.
  assert.equal(count(text, 5000), 100 * (31 + 4 + 2 + 1 + 1));
});

test("yüzlerce kötü etkinlik: toplam süre sınırlı, sonraki tur hızlı", () => {
  const text = calendar(
    ...Array.from({ length: 300 }, () => event(...HOSTILE["31 Şubat"])),
    ...Array.from({ length: 50 }, () => event("DTSTART:19700101T000000", "RRULE:FREQ=SECONDLY")),
    good(),
  );
  assert.equal(count(text, 10_000), 1);
});

test("kuralı bitmeyen saat dilimi atılır, etkinlik kalır", () => {
  const rule = "RRULE:FREQ=DAILY;BYMONTH=2;BYMONTHDAY=31";
  const text = calendar(
    "BEGIN:VTIMEZONE\r\nTZID:Kotu/Bolge\r\nBEGIN:STANDARD\r\nDTSTART:19700101T000000",
    `TZOFFSETFROM:+0200\r\nTZOFFSETTO:+0300\r\n${rule}\r\nEND:STANDARD\r\nEND:VTIMEZONE`,
    event("DTSTART;TZID=Kotu/Bolge:20270105T090000", "DURATION:PT1H"),
  );
  assert.equal(count(text, 4000), 1);
});
