import { useEffect, useState } from "react";
import { useDockVisible } from "../../lib/dockVisible";
import { commands, report } from "../../lib/ipc";
import { togglePopup } from "../../lib/popup";
import { Tile } from "../ui";
import type { ClockConfig } from "./index";
import styles from "./Bar.module.css";
import { dtf, t } from "../../lib/i18n";

const timeFmt = (cycle: ClockConfig["hourCycle"]) =>
  cycle === "12"
    ? dtf({ hour: "numeric", minute: "2-digit", hour12: true })
    : dtf({ hour: "2-digit", minute: "2-digit", ...(cycle === "24" && { hour12: false }) });
const dateFmt = () =>
  dtf({
    weekday: "short",
    day: "numeric",
    month: "short",
  });
const numericFmt = () => dtf({ day: "2-digit", month: "2-digit", year: "numeric" });
const longFmt = () => dtf({ weekday: "long", day: "numeric", month: "long" });
const fullFmt = () => dtf({ dateStyle: "full", timeStyle: "short" });

/** "Sal 20 Eki": Intl sırası yerele göre değişir, parçalardan kurulur. */
function shortDate(d: Date) {
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    dateFmt()
      .formatToParts(d)
      .find((p) => p.type === type)?.value ?? "";
  return `${part("weekday")} ${part("day")} ${part("month")}`;
}

function dateText(d: Date, format: ClockConfig["dateFormat"]) {
  if (format === "numeric") return numericFmt().format(d);
  if (format === "long") return longFmt().format(d);
  return shortDate(d);
}

/**
 * `step` ms'lik dilimin (saniye ya da dakika) başında güncellenen şimdiki zaman.
 * Dock görünmezken (tam ekran) durur; görününce beklemeden güncellenir.
 */
function useNow(step: number) {
  const [now, setNow] = useState(() => new Date());
  const visible = useDockVisible();
  useEffect(() => {
    if (!visible) return;
    const at = Date.now();
    const late = Math.floor(at / step) !== Math.floor(now.getTime() / step);
    const id = window.setTimeout(() => setNow(new Date()), late ? 0 : step - (at % step) + 20);
    return () => window.clearTimeout(id);
  }, [now, step, visible]);
  return now;
}

/** Ayrı bileşen: saniye başı yalnızca bu yazı çizilir, saatin geri kalanı dakikada bir. */
function Seconds() {
  return (
    <span className={styles.seconds}>{String(useNow(1000).getSeconds()).padStart(2, "0")}</span>
  );
}

export function ClockBar({ config }: { config: ClockConfig }) {
  const showDate = config.showDate ?? true;
  const now = useNow(60_000);

  const full = fullFmt().format(now);

  return (
    <Tile
      as="button"
      variant="plain"
      interactive
      className={styles.clock}
      title={t("{full}\nSağ tık: bildirim merkezi", { full })}
      aria-label={t("{full} — takvimi aç", { full })}
      onClick={(e) => togglePopup("clock", e.currentTarget)}
      // Windows alışkanlığı (8.2): saate sağ tık bildirimleri açar.
      onContextMenu={(e) => {
        e.preventDefault();
        commands.systemShortcut("notifications").catch(report("system_shortcut"));
      }}
    >
      <span className={styles.top}>
        <span className={styles.time}>{timeFmt(config.hourCycle).format(now)}</span>
        {config.showSeconds && <Seconds />}
      </span>
      {showDate && <span className={styles.date}>{dateText(now, config.dateFormat)}</span>}
    </Tile>
  );
}
