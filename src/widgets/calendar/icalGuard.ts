import ICAL from "ical.js";

// Takvim dosyası dışarıdan gelir (abonelik, davet) ve güvenilmez.
//
// ical.js 2.2.1 bazı kurallarda sonsuz döngüye giriyor (ör. "her 31 Şubat":
// FREQ=DAILY;BYMONTH=2;BYMONTHDAY=31). Döngü kütüphanenin İÇİNDE olduğu için
// dışarıdan tekrar saymak yetmez; pencere donar, yeniden başlatmak da çözmez.
// Çözüm: döngülerin geçtiği iç işlevler adım sayar, bütçe bitince hata fırlatır.
// Etkinliklerin yanında saat dilimi (VTIMEZONE) kuralları da aynı yoldan geçer.
//
// İç işlev adları sürüme bağlıdır: scripts/calendar-guard.test.mjs yerlerinde
// olduklarını ve kötü kuralların durduğunu denetler (ical.js güncellenince çalıştır).

export class BudgetError extends Error {}

/** Kalan adım; bütçe dışındaki çağrılarda sınırsız. */
let left = Infinity;

function charge(n: number) {
  left -= n;
  if (!(left >= 0)) throw new BudgetError("takvim kuralı çok uzun sürüyor");
}

/** `fn` en çok `steps` adım harcar (iç içe çağrıda dıştaki bütçeden de düşer). */
export function withBudget<T>(steps: number, fn: () => T): { value: T; used: number } {
  const outer = left;
  const mine = Math.min(steps, outer);
  left = mine;
  try {
    const value = fn();
    return { value, used: mine - left };
  } finally {
    const used = mine - Math.max(left, 0);
    left = outer - (Number.isFinite(used) ? used : mine);
  }
}

type Method<A extends unknown[]> = (this: unknown, ...args: A) => unknown;

/** `proto[name]` çalışmadan önce `before` çalışır. */
function guard<S, A extends unknown[]>(
  proto: unknown,
  name: string,
  before: (self: S, args: A) => void,
) {
  const p = proto as Record<string, Method<A>>;
  const original = p[name];
  if (typeof original !== "function") throw new Error(`ical.js değişmiş: ${name} yok`);
  p[name] = function (this: unknown, ...args: A) {
    before(this as S, args);
    return original.apply(this, args);
  };
}

/** Bir kuraldaki BY… değerlerinin toplamı; geçerli kurallar bunun çok altında. */
const MAX_RULE_VALUES = 1000;
/** Tek seferde ilerletilen gün (≈ 10 000 yıl); ötesi bozuk veri. */
const MAX_DAYS = 3_700_000;

const iterator = ICAL.RecurIterator.prototype;
guard(iterator, "init", (self: { by_data: Record<string, unknown[]> }) => {
  let values = 0;
  for (const list of Object.values(self.by_data)) values += list?.length ?? 0;
  if (values > MAX_RULE_VALUES) throw new BudgetError("takvim kuralı çok uzun");
});
for (const name of ["check_contracting_rules", "increment_month", "increment_year"]) {
  guard(iterator, name, () => charge(1));
}
// Bunlar her çağrıda BYDAY listesini baştan sona dolaşır.
for (const name of ["is_day_in_byday", "expand_year_days"]) {
  guard(iterator, name, (self: { by_data: { BYDAY?: unknown[] } }) =>
    charge(1 + (self.by_data.BYDAY?.length ?? 0) / 7),
  );
}
// Aralık kadar gün gün döner (INTERVAL=999999999).
guard(iterator, "increment_monthday", (_self, [days]: number[]) => charge(days / 400));

// Tarihi ay ay düzeltir (DURATION:P99999999999D).
type Parts = { day: number; hour: number; minute: number; second: number };
guard(
  ICAL.Time.prototype,
  "adjust",
  (self: { _time?: Parts }, args: [number, number, number, number, Parts?]) => {
    const [d, h, m, s, given] = args;
    const time = given ?? self._time;
    if (!time) return;
    const days =
      Math.abs(time.day + d) +
      Math.abs((time.hour || 0) + h) / 24 +
      Math.abs((time.minute || 0) + m) / 1440 +
      Math.abs((time.second || 0) + s) / 86400;
    if (days > MAX_DAYS) throw new BudgetError("takvim tarihi aralık dışında");
    if (days > 1000) charge(days / 10_000);
  },
);
