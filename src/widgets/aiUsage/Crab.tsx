import { useEffect, useRef } from "react";
import { useDockVisible } from "../../lib/dockVisible";
import styles from "./Crab.module.css";

/** Boştaki hareketler: [öznitelik, ilk gecikme ms, aralık ms, süre ms] (eski döngü evreleri). */
const BURSTS: [string, number, number, number][] = [
  ["data-shuffle", 6820, 11_000, 3300],
  ["data-blink", 4600, 5000, 400],
  ["data-snap", 1400, 7000, 560],
];

/**
 * Boşta kısa, tek seferlik hareketleri zamanlar; arada çalışan animasyon yoktur (boşta CPU).
 * Dock görünmezken ya da `working` iken (kendi sürekli animasyonu var) durur.
 */
function useIdleBursts(ref: React.RefObject<SVGSVGElement | null>, active: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !active) return;
    const timers = new Set<number>();
    const later = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
    };
    for (const [attr, first, every, dur] of BURSTS) {
      const run = () => {
        el.setAttribute(attr, "");
        later(() => el.removeAttribute(attr), dur + 50);
        later(run, every);
      };
      later(run, first);
    }
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      for (const [attr] of BURSTS) el.removeAttribute(attr);
    };
  }, [ref, active]);
}

/**
 * Claude Code maskotu (piksel yengeç). 15x10'luk ızgara, <rect>'lerle; sakin
 * boşta animasyonları Crab.module.css'te; `working`: çalışırken tıkır tıkır (ada) (hareket azaltma global.css'ten gelir).
 */
export function Crab({ className, working }: { className?: string; working?: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  const visible = useDockVisible();
  useIdleBursts(ref, visible && !working);
  return (
    <svg
      ref={ref}
      className={`${styles.crab} ${className ?? ""}`}
      data-working={working || undefined}
      width={20}
      height={13}
      viewBox="0 0 15 10"
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      <g className={styles.legs} fill="#D97757">
        <rect x="3" y="7" width="1" height="2" />
        <rect x="5" y="7" width="1" height="2" />
        <rect x="9" y="7" width="1" height="2" />
        <rect x="11" y="7" width="1" height="2" />
      </g>
      <g className={styles.clawL} fill="#D97757">
        <rect x="0" y="3" width="2" height="1" />
        <rect className={styles.pincer} x="0" y="5" width="2" height="1" />
        <rect x="1" y="4" width="1" height="1" />
      </g>
      <g className={styles.clawR} fill="#D97757">
        <rect x="13" y="3" width="2" height="1" />
        <rect className={styles.pincer} x="13" y="5" width="2" height="1" />
        <rect x="13" y="4" width="1" height="1" />
      </g>
      <rect x="2" y="1" width="11" height="6" fill="#D97757" />
      <g className={styles.eyes} fill="#2B1A14">
        <rect x="4" y="3" width="1" height="2" />
        <rect x="10" y="3" width="1" height="2" />
      </g>
    </svg>
  );
}
