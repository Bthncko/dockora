import { useEffect, useRef } from "react";
import { useDockVisible } from "../../lib/dockVisible";
import { useFrames } from "../../lib/frames";
import { useReducedMotion } from "../../lib/motion";
import { useCellSize } from "../../lib/pixelGrid";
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
import { Around, Confetti, Eyes, Laptop, Wear } from "./CrabGear";
import { SCENE_EVERY, sceneFrame, type Mood, type Scene } from "./mood";
import styles from "./Crab.module.css";

/** Parçalara dönüşüm yazar; değer aynıysa dokunmaz (boşuna çizim yok). `""` = duran hâli. */
function pose(
  svg: SVGSVGElement,
  part: "body" | "eyes" | "legsA" | "legsB" | "arms",
  value: string,
) {
  const els =
    part === "body" ? [svg] : Array.from(svg.querySelectorAll<SVGElement>(`[data-part="${part}"]`));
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
    draw: (svg, t) => pose(svg, "arms", t === null ? "" : snapPose(t)),
  },
  {
    first: 6820,
    every: 11_000,
    ms: WALK_MS,
    draw: (svg, t) => {
      const p = t === null ? null : walkPose(t);
      pose(svg, "body", p?.body ?? "");
      pose(svg, "legsA", p?.legsA ?? "");
      pose(svg, "legsB", p?.legsB ?? "");
    },
  },
];

/** Şemsiye tutarken yalnız göz kırpar. */
const BLINK_ONLY = MOVES.slice(0, 1);
const NONE: Move[] = [];

/** Boşta arada bir göz kırpar, kollarını kaldırır, yürür; aralarda hiçbir şey çizilmez. */
function useIdleMoves(ref: React.RefObject<SVGSVGElement | null>, moves: Move[]) {
  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const stops = moves.map(({ first, every, ms, draw }) => {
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
  }, [ref, moves]);
}

/**
 * Ölçek `viewBox` ile değil: kutu boyu 1/64 piksele yuvarlanınca kareler eşitsizleşiyordu. Kayma
 * payı, konum tam yarım piksele düşünce kenarların farklı yana yuvarlanmasını önler.
 */
const NUDGE = 0.0021;

function drawWork(svg: SVGSVGElement, n: number | null) {
  const p = n === null ? null : workPose(n);
  pose(svg, "body", p?.body ?? "");
  pose(svg, "legsA", p?.legsA ?? "");
  pose(svg, "legsB", p?.legsB ?? "");
  pose(svg, "arms", p?.arms ?? "");
}

/** Sahnenin `n`. karesi: parçalar kayar ya da görünüp kaybolur. */
const drawScene = (scene: Scene) => (svg: SVGSVGElement, n: number | null) => {
  for (const [part, v] of Object.entries(sceneFrame(scene, n ?? 0))) {
    const el = svg.querySelector<SVGElement>(`[data-part="${part}"]`);
    if (!el) continue;
    if (typeof v === "boolean") el.style.opacity = n === null || v ? "" : "0";
    else {
      const value = n === null || (!v[0] && !v[1]) ? "" : `translate(${v[0]}px, ${v[1]}px)`;
      if (el.style.transform !== value) el.style.transform = value;
    }
  }
};

const SCENES = Object.fromEntries(
  (Object.keys(SCENE_EVERY) as Scene[]).map((s) => [s, drawScene(s)]),
) as Record<Scene, ReturnType<typeof drawScene>>;

/** Kolların yeri [sol, sağ]: laptopta, şemsiyede ve sevinirken farklı. */
const ARMS: Partial<Record<Scene, [[number, number], [number, number]]>> = {
  ask: [
    [0, 3],
    [12, 0],
  ],
  work: [
    [1, 6],
    [11, 6],
  ],
  rain: [
    [0, 3],
    [12, 1],
  ],
  done: [
    [0, 0],
    [12, 0],
  ],
};

/**
 * Claude Code maskotu (piksel yengeç). 14x9'luk simetrik ızgara, <rect>'lerle; her kare ekranda
 * tam piksel (`size` yaklaşık genişlik). Boşta arada bir kıpırdar; `working`: çalışırken tıkır
 * tıkır (ada). `mood`: duruma göre kılığı ve sahnesi (kulaklık, laptop, uyku...).
 */
export function Crab({
  className,
  working,
  size = 21,
  mood = null,
}: {
  className?: string;
  working?: boolean;
  size?: number;
  mood?: Mood | null;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const cell = useCellSize(ref, size, 14);
  const visible = useDockVisible();
  const reduced = useReducedMotion();
  const scene = mood?.scene ?? (working ? null : "idle");
  const calm = visible && !reduced;
  useIdleMoves(
    ref,
    calm && scene === "idle" ? MOVES : calm && scene === "rain" ? BLINK_ONLY : NONE,
  );
  useFrames(ref, drawWork, scene === null);
  useFrames(ref, SCENES[scene ?? "idle"], !!mood && scene !== "idle", SCENE_EVERY[scene ?? "idle"]);
  const [armL, armR] = (scene && ARMS[scene]) || [
    [0, 3],
    [12, 3],
  ];
  const arms = (
    <g data-part="arms" className={styles.arms}>
      <rect data-part="armL" x={armL[0]} y={armL[1]} width="2" height="2" />
      <rect data-part="armR" x={armR[0]} y={armR[1]} width="2" height="2" />
    </g>
  );
  return (
    <svg
      ref={ref}
      className={`${styles.crab} ${className ?? ""}`}
      data-still={scene !== "idle" || undefined}
      width={14 * cell}
      height={9 * cell}
      fill="#D97757"
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      <g transform={`translate(${NUDGE} ${NUDGE}) scale(${cell})`}>
        {scene === "done" && <Confetti />}
        <g data-part="legsA">
          <rect x="3" y="6" width="1" height="3" />
          <rect x="8" y="6" width="1" height="3" />
        </g>
        <g data-part="legsB">
          <rect x="5" y="6" width="1" height="3" />
          <rect x="10" y="6" width="1" height="3" />
        </g>
        <g data-part="bob">
          {scene !== "work" && arms}
          <rect x="2" y="0" width="10" height="7" />
          <g data-part="look">
            <g data-part="eyes" className={styles.eyes}>
              <Eyes mood={mood} />
            </g>
          </g>
          {mood && <Wear mood={mood} />}
        </g>
        {scene === "work" && (
          <>
            <Laptop />
            {arms}
          </>
        )}
        {mood && <Around mood={mood} />}
      </g>
    </svg>
  );
}
