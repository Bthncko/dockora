import { useEffect, useRef } from "react";
import { useDockVisible } from "../../lib/dockVisible";
import { useFrames } from "../../lib/frames";
import { useReducedMotion } from "../../lib/motion";
import {
  BLINK_MS,
  IDLE_FRAME_MS,
  SNAP_MS,
  WALK_MS,
  blinkPose,
  snapPose,
  walkPose,
  workPose,
} from "./poses";
import styles from "./Crab.module.css";

/** Parçalara dönüşüm yazar; değer aynıysa dokunmaz (boşuna çizim yok). `""` = duran hâli. */
function pose(svg: SVGSVGElement, part: "body" | "eyes" | "legs" | "pincer", value: string) {
  const els =
    part === "body" ? [svg] : Array.from(svg.querySelectorAll<SVGElement>(`.${styles[part]}`));
  for (const el of els) if (el.style.transform !== value) el.style.transform = value;
}

type Move = {
  first: number;
  every: number;
  ms: number;
  /** `t` 0–1; `null`: duran hâline dön. */
  draw: (svg: SVGSVGElement, t: number | null) => void;
};

const MOVES: Move[] = [
  {
    first: 4600,
    every: 5000,
    ms: BLINK_MS,
    draw: (svg, t) => pose(svg, "eyes", t === null ? "" : blinkPose(t)),
  },
  {
    first: 1400,
    every: 7000,
    ms: SNAP_MS,
    draw: (svg, t) => pose(svg, "pincer", t === null ? "" : snapPose(t)),
  },
  {
    first: 6820,
    every: 11_000,
    ms: WALK_MS,
    draw: (svg, t) => {
      const p = t === null ? null : walkPose(t);
      pose(svg, "body", p?.body ?? "");
      pose(svg, "legs", p?.legs ?? "");
    },
  },
];

/** Boşta arada bir göz kırpar, kıskacını oynatır, yürür; aralarda hiçbir şey çizilmez. */
function useIdleMoves(ref: React.RefObject<SVGSVGElement | null>, active: boolean) {
  useEffect(() => {
    const svg = ref.current;
    if (!svg || !active) return;
    const stops = MOVES.map(({ first, every, ms, draw }) => {
      let frame: number | undefined;
      const rest = () => {
        window.clearInterval(frame);
        draw(svg, null);
      };
      const run = () => {
        next = window.setTimeout(run, every);
        const start = performance.now();
        frame = window.setInterval(() => {
          const t = (performance.now() - start) / ms;
          if (t >= 1) rest();
          else draw(svg, t);
        }, IDLE_FRAME_MS);
      };
      let next = window.setTimeout(run, first);
      return () => {
        window.clearTimeout(next);
        rest();
      };
    });
    return () => stops.forEach((stop) => stop());
  }, [ref, active]);
}

function drawWork(svg: SVGSVGElement, n: number | null) {
  const p = n === null ? null : workPose(n);
  pose(svg, "body", p?.body ?? "");
  pose(svg, "legs", p?.legs ?? "");
  pose(svg, "pincer", p?.pincer ?? "");
}

/**
 * Claude Code maskotu (piksel yengeç). 15x10'luk ızgara, <rect>'lerle; sakin
 * boşta arada bir kıpırdar; `working`: çalışırken tıkır tıkır (ada).
 */
export function Crab({ className, working }: { className?: string; working?: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  const visible = useDockVisible();
  const reduced = useReducedMotion();
  useIdleMoves(ref, visible && !working && !reduced);
  useFrames(ref, drawWork, !!working);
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
