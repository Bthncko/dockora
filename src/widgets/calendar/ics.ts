import { useCallback, useEffect, useMemo, useState } from "react";
import ICAL from "ical.js";
import { commands } from "../../lib/ipc";
import { t } from "../../lib/i18n";
import { BudgetError, withBudget } from "./icalGuard";
import { findMeetingLink } from "./meeting";

// ICS aboneliği (bölüm 6.4). İndirme Rust'ta (Google'ın yanıtında CORS yok),
// ayrıştırma burada `ical.js` ile.
//
// Doğrulananlar (ical.js 2.2.1 kaynağı ve tipleri):
// - Tekrar: `RecurExpansion` RRULE + RDATE + EXDATE'i birlikte açıyor.
// - Tek tekrarı değiştiren RECURRENCE-ID istisnaları `getOccurrenceDetails` ile geliyor.
// - Dikkat: istisnaları kendiliğinden bağlarken UID'ye bakmıyor (strictExceptions
//   kapalı); bu yüzden UID'ye göre kendimiz gruplayıp veriyoruz.
// - Saat dilimleri hazır kayıtlı gelmiyor; dosyadaki VTIMEZONE'ları kaydediyoruz.
//
// Adresler gizlidir: günlüğe yazılmaz.

type IcalEvent = InstanceType<typeof ICAL.Event>;
type IcalComponent = InstanceType<typeof ICAL.Component>;
type IcalTime = InstanceType<typeof ICAL.Time>;

export type CalEvent = {
  key: string;
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  location: string;
  /** Açıklama / konum / URL'de bulunan Meet, Zoom ya da Teams adresi (gizli: günlüğe yazılmaz). */
  link: string | null;
  /** Hangi abonelikten (renk için). */
  source: number;
};

type Source = { events: IcalEvent[] };

/** Arka planda yenileme: telefonda eklenen etkinlik ~1 dk içinde gelsin. */
const REFRESH_MS = 60 * 1000;
/** Panel açılınca bundan eskiyse hemen yenile. */
const OPEN_FRESH_MS = 15 * 1000;
const RETRY_MS = 60 * 1000;
/** Çok eski, sonsuz tekrarlı etkinliklerde döngüyü sınırla. */
const MAX_OCCURRENCES = 20_000;
/**
 * Hesap bütçesi (adım ≈ 20 µs; bkz. icalGuard.ts). Sıradan bir etkinlik
 * `startNear` sayesinde 100 adımı geçmez; 10 yıllık, sayılı (COUNT) günlük
 * etkinlik ~4 bin.
 */
const EVENT_STEPS = 20_000;
const TOTAL_STEPS = 150_000;
/** Toplam bütçe biterse bundan çok harcayan etkinlikler de bir daha açılmaz. */
const HEAVY_STEPS = 2_000;
/** Bir görünümde bir abonelikten en çok bu kadar etkinlik. */
const MAX_EVENTS = 5_000;
const DAY_MS = 24 * 3600_000;

type Entry = { at: number; source: Source | null; error: boolean };
const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<void>>();

/** Bütçeyi aşan etkinlikler: takvim her dakika yenilense de bir daha denenmez. */
const rejected = new Set<string>();

function reject(id: string) {
  if (rejected.size > 5_000) rejected.clear();
  rejected.add(id);
}

/** Etkinliğin kuralıyla birlikte kimliği (kural düzeltilirse yeniden denenir). */
function ruleId(ev: IcalEvent) {
  const c = ev.component;
  return ["uid", "dtstart", "duration", "rrule"]
    .map((name) =>
      c
        .getAllProperties(name)
        .map((p) => JSON.stringify(p.toJSON()))
        .join(),
    )
    .join("|");
}

export function parse(text: string): Source {
  return withBudget(TOTAL_STEPS, () => parseAll(text)).value;
}

/** Kuralı bitmeyen saat dilimini dosyadan çıkarır; saatleri yerel sayılır. */
function dropBrokenTimezones(root: IcalComponent) {
  for (const tz of root.getAllSubcomponents("vtimezone")) {
    try {
      const probe = new ICAL.Timezone({ component: tz, tzid: "" });
      withBudget(EVENT_STEPS, () => probe.utcOffset(ICAL.Time.now()));
    } catch (e) {
      console.warn(t("etkinlik atlandı"), String(e));
      root.removeSubcomponent(tz);
    }
  }
}

function parseAll(text: string): Source {
  const jcal = ICAL.parse(text);
  // Tek takvim → bileşen; birden çok → bileşen dizisi.
  const list: unknown[] = Array.isArray(jcal[0]) ? jcal : [jcal];
  const roots = list.map(
    (j) => new ICAL.Component(j as ConstructorParameters<typeof ICAL.Component>[0]),
  );

  const masters: IcalComponent[] = [];
  const exceptions = new Map<string, IcalComponent[]>();
  for (const root of roots) {
    dropBrokenTimezones(root);
    for (const tz of root.getAllSubcomponents("vtimezone")) {
      const tzid = tz.getFirstPropertyValue("tzid");
      if (typeof tzid === "string" && !ICAL.TimezoneService.has(tzid)) {
        ICAL.TimezoneService.register(tz);
      }
    }
    for (const v of root.getAllSubcomponents("vevent")) {
      if (v.hasProperty("recurrence-id")) {
        const uid = String(v.getFirstPropertyValue("uid"));
        const list = exceptions.get(uid);
        if (list) list.push(v);
        else exceptions.set(uid, [v]);
      } else {
        masters.push(v);
      }
    }
  }

  const events: IcalEvent[] = [];
  for (const v of masters) {
    try {
      events.push(
        new ICAL.Event(v, {
          strictExceptions: true,
          exceptions: exceptions.get(String(v.getFirstPropertyValue("uid"))) ?? [],
        }),
      );
    } catch (e) {
      // Bozuk tek etkinlik tüm takvimi düşürmesin.
      console.warn(t("etkinlik atlandı"), String(e));
    }
  }
  return { events };
}

function load(url: string): Promise<void> {
  const running = inflight.get(url);
  if (running) return running;
  const job = commands
    .fetchIcs(url)
    .then((text) => {
      cache.set(url, { at: Date.now(), source: parse(text), error: false });
    })
    .catch((e) => {
      console.error(t("takvim yüklenemedi:"), String(e));
      // Eski veriyi koru; kısa süre sonra yeniden dene.
      cache.set(url, {
        at: Date.now() - REFRESH_MS + RETRY_MS,
        source: cache.get(url)?.source ?? null,
        error: true,
      });
    })
    .finally(() => inflight.delete(url));
  inflight.set(url, job);
  return job;
}

/**
 * Abonelikleri getirir. Açılışta 15 sn'den eskiyse, sonra dakikada bir yeniler;
 * `refresh()` hepsini hemen yeniden indirir.
 */
export function useIcsSources(urls: string[]) {
  const key = urls.join("\n");
  const [version, setVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const reload = useCallback(
    (maxAge: number) => {
      const list = key ? key.split("\n") : [];
      const stale = list.filter((u) => {
        const e = cache.get(u);
        return !e || Date.now() - e.at > maxAge;
      });
      if (stale.length === 0) return Promise.resolve(false);
      return Promise.all(stale.map(load)).then(() => true);
    },
    [key],
  );

  useEffect(() => {
    let alive = true;
    const run = (maxAge: number) =>
      reload(maxAge).then((changed) => {
        if (alive && changed) setVersion((v) => v + 1);
      });
    void run(OPEN_FRESH_MS);
    const timer = window.setInterval(() => {
      // Görünmeyen pencerede boşuna indirme yapma.
      if (document.visibilityState === "visible") void run(REFRESH_MS - 1000);
    }, REFRESH_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [reload]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    void reload(-1).then(() => {
      setRefreshing(false);
      setVersion((v) => v + 1);
    });
  }, [reload]);

  return useMemo(() => {
    const entries = (key ? key.split("\n") : []).map((u) => cache.get(u));
    return {
      sources: entries.map((e) => e?.source ?? null),
      loading: entries.some((e) => !e),
      failed: entries.filter((e) => e?.error).length,
      refreshing,
      refresh,
    };
    // `version` yenileme sonrası yeni nesne üretmek için.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version, refreshing, refresh]);
}

/** [from, to) aralığına düşen tüm etkinlikler (tekrarlar açılmış), başlangıca göre sıralı. */
export function eventsBetween(sources: (Source | null)[], from: Date, to: Date): CalEvent[] {
  const all: CalEvent[] = [];
  const heavy: string[] = [];
  let left = TOTAL_STEPS;
  sources.forEach((src, i) => {
    const out: CalEvent[] = [];
    for (const ev of src?.events ?? []) {
      if (out.length >= MAX_EVENTS) break;
      const used = expand(ev, from, to, i, out, left);
      left = Math.max(0, left - used);
      if (used > HEAVY_STEPS) heavy.push(ruleId(ev));
    }
    all.push(...out);
  });
  if (left === 0) heavy.forEach(reject);
  return all.sort(
    (a, b) => a.start.getTime() - b.start.getTime() || Number(b.allDay) - Number(a.allDay),
  );
}

/** Etkinliği `out`'a açar; harcanan adımı döndürür (en çok `budget`). */
function expand(
  ev: IcalEvent,
  from: Date,
  to: Date,
  source: number,
  out: CalEvent[],
  budget: number,
): number {
  if (rejected.size > 0 && rejected.has(ruleId(ev))) return 0;
  const steps = Math.min(EVENT_STEPS, budget);
  try {
    return withBudget(steps, () => expandEvent(ev, from, to, source, out)).used;
  } catch (e) {
    // Bozuk tek etkinlik tüm takvimi düşürmesin.
    console.warn(t("etkinlik atlandı"), String(e));
    if (!(e instanceof BudgetError)) return 0;
    // Yalnızca kendi sınırını aşan suçlu; toplam bütçe başkaları yüzünden bitmiş olabilir.
    if (steps === EVENT_STEPS) reject(ruleId(ev));
    return steps;
  }
}

/**
 * Tekrarları saymaya başlanacak an. ical.js etkinliğin ilk gününden başlayıp
 * tek tek sayıyor (yıllar önce başlamış yüzlerce etkinlikte saniyeler). Kural
 * bir dönem kaydırılınca değişmiyorsa `from`'un hemen öncesine atlanır; başka
 * her durumda `undefined`: baştan say.
 */
function startNear(ev: IcalEvent, from: Date, to: Date): IcalTime | undefined {
  const c = ev.component;
  const rules = c.getAllProperties("rrule");
  if (rules.length !== 1 || c.hasProperty("rdate")) return undefined;
  const rule = rules[0].getFirstValue() as InstanceType<typeof ICAL.Recur>;
  // COUNT ilk günden sayılır.
  if (rule.count) return undefined;

  const start = ev.startDate;
  const first = start.toJSDate().getTime();
  let target = from.getTime() - Math.max(0, ev.duration.toSeconds()) * 1000;
  // Eski bir tekrar bu aralığa taşınmış olabilir: onun özgün gününden öteye atlama.
  for (const x of Object.values(ev.exceptions)) {
    const here = x.startDate.toJSDate() < to && x.endDate.toJSDate() >= from;
    if (!here && !x.modifiesFuture()) continue;
    target = Math.min(target, x.recurrenceId.toJSDate().getTime());
  }
  const days = (target - first) / DAY_MS;

  const near = start.clone();
  if (rule.freq === "DAILY" || rule.freq === "WEEKLY") {
    const period = rule.interval * (rule.freq === "WEEKLY" ? 7 : 1);
    // İki dönem pay: ilk dönem yarım olabilir, yaz saati kayabilir.
    const skip = Math.floor(days / period) - 2;
    if (!(skip > 0)) return undefined;
    // `day +=` tarihi hemen düzeltmez, ical.js de bozuk hâlini kopyalar.
    near.adjust(skip * period, 0, 0, 0);
    return near;
  }
  // Ay 28'den kısa olmaz; BYMONTH'ta sıra ilk aya bağlı.
  if (rule.freq === "MONTHLY" && start.day <= 28 && !rule.parts.BYMONTH) {
    const skip = Math.floor(days / 31 / rule.interval) - 2;
    if (!(skip > 0)) return undefined;
    const month = start.month - 1 + skip * rule.interval;
    near.year += Math.floor(month / 12);
    near.month = (month % 12) + 1;
    near.adjust(0, 0, 0, 0);
    return near;
  }
  return undefined;
}

function expandEvent(ev: IcalEvent, from: Date, to: Date, source: number, out: CalEvent[]) {
  if (!ev.isRecurring()) {
    add(ev, ev.startDate, ev.endDate, from, to, source, out);
    return;
  }
  const it = ev.iterator(startNear(ev, from, to));
  for (let n = 0; n < MAX_OCCURRENCES && out.length < MAX_EVENTS; n++) {
    const next = it.next();
    if (!next) break;
    if (next.toJSDate() >= to) break;
    const d = ev.getOccurrenceDetails(next);
    add(d.item, d.startDate, d.endDate, from, to, source, out);
  }
}

function add(
  item: IcalEvent,
  startTime: IcalTime,
  endTime: IcalTime | null,
  from: Date,
  to: Date,
  source: number,
  out: CalEvent[],
) {
  if (item.component.getFirstPropertyValue("status") === "CANCELLED") return;
  const start = startTime.toJSDate();
  const end = endTime ? endTime.toJSDate() : start;
  if (start >= to || (end <= from && start < from)) return;
  out.push({
    key: `${source}:${item.uid}:${start.getTime()}`,
    title: item.summary || t("(Başlıksız)"),
    start,
    end,
    allDay: startTime.isDate,
    location: item.location || "",
    link: findMeetingLink(
      String(item.component.getFirstPropertyValue("x-google-conference") ?? ""),
      String(item.component.getFirstPropertyValue("url") ?? ""),
      item.location,
      item.description,
    ),
    source,
  });
}
