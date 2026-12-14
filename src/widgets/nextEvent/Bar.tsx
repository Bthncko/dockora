import { useEffect, useMemo, useState } from "react";
import { togglePopup } from "../../lib/popup";
import { sampleEvent, usePreview } from "../../lib/preview";
import { useConfig } from "../../lib/store";
import { eventsBetween, useIcsSources } from "../calendar/ics";
import { CalendarIcon } from "../icons";
import { Tile } from "../ui";
import { LK } from "../look";
import styles from "./Bar.module.css";
import { dtf, fmtMinutes, t } from "../../lib/i18n";

const NO_URLS: string[] = [];
/** Bu kadar kala karo vurgu rengine döner. */
const SOON_MIN = 10;
/** Kalan süre yazısı dakikada bir değişir. */
const TICK_MS = 30_000;
const LOOKAHEAD_DAYS = 7;

const timeFmt = () => dtf({ hour: "2-digit", minute: "2-digit" });
const dayFmt = () => dtf({ weekday: "short" });

function sameDay(a: Date, b: Date) {
  return a.toDateString() === b.toDateString();
}

function inMinutes(min: number) {
  return fmtMinutes(Math.max(1, min));
}

/** "12 dk sonra", "14:30", "yarın 09:00", "Cum 10:00". */
function when(start: Date, now: Date) {
  const min = Math.round((start.getTime() - now.getTime()) / 60_000);
  if (min < 60) return t("{t} sonra", { t: inMinutes(min) });
  if (sameDay(start, now)) return timeFmt().format(start);
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (sameDay(start, tomorrow)) return t("yarın {time}", { time: timeFmt().format(start) });
  return `${dayFmt().format(start)} ${timeFmt().format(start)}`;
}

/** Sıradaki etkinlik (8.8): saat widget'ının takvim abonelikleri (ICS) okunur. */
export function NextEventBar() {
  const config = useConfig();
  const preview = usePreview();
  const urls = preview ? NO_URLS : (config?.widgets.calendar?.icsUrls ?? NO_URLS);
  const { sources } = useIcsSources(urls);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), TICK_MS);
    return () => window.clearInterval(id);
  }, []);

  // Dakikada bir yeniden hesapla (tekrarlı etkinlikleri açmak pahalı olabilir).
  const minute = Math.floor(now.getTime() / 60_000);
  const next = useMemo(() => {
    const at = new Date(minute * 60_000);
    const from = new Date(at.getTime() - 24 * 3600_000);
    const to = new Date(at.getTime() + LOOKAHEAD_DAYS * 24 * 3600_000);
    if (preview) return sampleEvent(at.getTime());
    return eventsBetween(sources, from, to).find((e) => !e.allDay && e.end > at) ?? null;
  }, [sources, minute, preview]);

  if (!next) return null;
  const ongoing = next.start <= now;
  const toStart = Math.round((next.start.getTime() - now.getTime()) / 60_000);
  const soon = !ongoing && toStart <= SOON_MIN;
  const status = ongoing
    ? t("{t} kaldı", { t: inMinutes(Math.round((next.end.getTime() - now.getTime()) / 60_000)) })
    : when(next.start, now);

  return (
    <Tile
      as="button"
      variant={soon ? "solid" : "soft"}
      interactive
      className={styles.tile}
      data-ongoing={ongoing || undefined}
      data-soon={soon || undefined}
      title={`${next.title}\n${timeFmt().format(next.start)}–${timeFmt().format(next.end)}${
        next.location ? ` · ${next.location}` : ""
      }`}
      aria-label={t("Sıradaki etkinlik: {title}, {status}", { title: next.title, status })}
      onClick={(e) => togglePopup("clock", e.currentTarget)}
    >
      <CalendarIcon size={16} className={LK.icon} />
      <span className={`${styles.title} ${LK.label}`}>{next.title || t("Etkinlik")}</span>
      <span className={`${styles.status} ${LK.secondary}`}>{status}</span>
    </Tile>
  );
}
