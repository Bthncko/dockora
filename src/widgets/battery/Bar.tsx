import { useEffect, useRef, useState, type CSSProperties } from "react";
import { commands, events, report, type PowerState } from "../../lib/ipc";
import { useDockVisible } from "../../lib/dockVisible";
import { useReducedMotion } from "../../lib/motion";
import { togglePopup } from "../../lib/popup";
import { useService } from "../../lib/useService";
import { BoltIcon, LeafIcon } from "../icons";
import { Tile } from "../ui";
import type { BatteryConfig } from "./index";
import styles from "./Bar.module.css";
import { t } from "../../lib/i18n";

/** Sıvının üst kenarı: iki tam dalga; genişliğin yarısı kadar kayınca başa döner. */
const WAVE = "M0 3 Q5 0 10 3 T20 3 T30 3 T40 3 V6 H0 Z";

/** Prize her takılışta artan sayaç: parıltı animasyonunu yeniden başlatır. */
function usePlugPulse(plugged: boolean | undefined) {
  const [state, setState] = useState({ plugged, pulse: 0 });
  if (plugged !== state.plugged) {
    // İlk ölçümde (undefined → değer) parıltı yok; yalnızca gerçek takma anı.
    const pulse = state.plugged === false && plugged ? state.pulse + 1 : state.pulse;
    setState({ plugged, pulse });
  }
  return state.pulse;
}

/**
 * Dalga zamanlayıcıyla kare kare kaydırılır (8.0). CSS `steps()` animasyonu
 * görüntüyü saniyede 8 kez değiştirse de tarayıcı onu her karede (60/sn)
 * işliyordu: boşta tek çekirdeğin ~%12'si. Zamanlayıcıyla yalnızca adım
 * anlarında çizilir: ~%2. Hız: şarjda hızlı, prizde orta, pilde yavaş.
 */
function useWave(power: PowerState | undefined, full: boolean) {
  const ref = useRef<SVGSVGElement>(null);
  const reduced = useReducedMotion();
  // Dock görünmezken (tam ekran) dalga durur; dönünce kaldığı yerden sürer.
  const visible = useDockVisible();
  const step = useRef(0);
  // [tur süresi ms, adım sayısı]: saniyede 15, 8, 8 adım.
  const [period, steps] = power?.charging ? [1600, 24] : power?.plugged ? [3000, 24] : [5000, 40];

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced) {
      el.style.transform = "";
      return;
    }
    if (!visible || full) return;
    let i = step.current % steps;
    const id = window.setInterval(() => {
      i = (i + 1) % steps;
      step.current = i;
      // İki kat genişlikteki dalga yarısı kadar kayınca başa döner.
      el.style.transform = `translateX(${(-50 * i) / steps}%)`;
    }, period / steps);
    return () => window.clearInterval(id);
  }, [reduced, visible, period, steps, full, !power]); // eslint-disable-line react-hooks/exhaustive-deps

  return ref;
}

/** Tam dolu (prizde, %100): dalga yok; arada bir çapraz parlama geçer.
 *  Sürekli CSS animasyonu yerine zamanlayıcı: boşta her karede çizim yok. */
const SHEEN_EVERY_MS = 7000;

function useFullSheen(full: boolean) {
  const reduced = useReducedMotion();
  const visible = useDockVisible();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!full || reduced || !visible) return;
    const first = window.setTimeout(() => setN((v) => v + 1), 600);
    const id = window.setInterval(() => setN((v) => v + 1), SHEEN_EVERY_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [full, reduced, visible]);
  return full ? n : 0;
}

/** Kalan süre "2:35" (saat:dakika); prizde ya da bilinmiyorsa yok. */
function timeLeft(seconds: number | null | undefined) {
  if (seconds == null || seconds <= 0) return null;
  const min = Math.round(seconds / 60);
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
}

export function BatteryBar({ config }: { config: BatteryConfig }) {
  const power = useService(commands.getPower, events.power);
  const pulse = usePlugPulse(power?.plugged);
  const full = !!power && power.plugged && !power.charging && power.percent >= 100;
  const wave = useWave(power, full);
  const sheen = useFullSheen(full);
  // Pil yoksa (masaüstü PC) widget gizlenir.
  if (!power) return null;

  const pct = Math.min(Math.max(power.percent, 0), 100);
  const showPercent = config.showPercent ?? true;
  const left = config.showTimeLeft && !power.plugged ? timeLeft(power.secondsLeft) : null;
  // Öncelik: prizde (yeşil) > kritik ≤%10 (kırmızı) > tasarruf (sarı) > <%30 (turuncu).
  const level = power.plugged
    ? "plugged"
    : pct <= 10
      ? "danger"
      : power.saver
        ? "saver"
        : pct < 30
          ? "low"
          : "ok";
  const state = [
    power.charging
      ? t("şarj oluyor")
      : power.plugged
        ? pct >= 100
          ? t("prizde, dolu")
          : t("prizde")
        : t("pilde"),
    power.saver && t("enerji tasarrufu açık"),
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <Tile
      as="button"
      variant="soft"
      className={styles.battery}
      data-level={level}
      data-charging={power.charging || undefined}
      data-full={full || undefined}
      data-timeleft={left ? true : undefined}
      style={{ "--level": `${pct}%` } as CSSProperties}
      title={t("Pil %{p} — {state}\nSağ tık: pil ayarları", { p: power.percent, state })}
      aria-label={t("Pil yüzde {p}, {state}", { p: power.percent, state })}
      onClick={(e) => togglePopup("battery", e.currentTarget)}
      onContextMenu={(e) => {
        e.preventDefault();
        commands.openSystemSettings("battery").catch(report("open_system_settings"));
      }}
    >
      <span className={styles.liquid} aria-hidden>
        <svg ref={wave} className={styles.wave} viewBox="0 0 40 6" preserveAspectRatio="none">
          <path d={WAVE} />
        </svg>
      </span>
      {pulse > 0 && <span key={pulse} className={styles.shine} aria-hidden />}
      {sheen > 0 && <span key={`s${sheen}`} className={styles.sheen} aria-hidden />}
      {/* Sayı iki kat: sıvının üstünde açık, içinde koyu (kırpılarak). */}
      {showPercent && (
        <>
          <span className={styles.number} aria-hidden>
            {pct}
          </span>
          <span className={`${styles.number} ${styles.inLiquid}`} aria-hidden>
            {pct}
          </span>
        </>
      )}
      {left && <span className={styles.timeLeft}>{left}</span>}
      {power.plugged ? (
        <BoltIcon key={pulse} size={10} className={styles.badge} />
      ) : (
        power.saver && <LeafIcon size={10} className={styles.badge} />
      )}
    </Tile>
  );
}
