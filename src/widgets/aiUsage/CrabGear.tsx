import type { Mood } from "./mood";

// Yengecin üstündekiler; ölçüler yengecin ızgara karesi (14x9, sol üst 0,0). Büyük parçalar tam
// kare: her ekran ölçeğinde simetrik kalır. Yarım kare yalnız süzülen küçük şeylerde.

type Box = [x: number, y: number, w: number, h: number, fill: string];

function Boxes({ of }: { of: Box[] }) {
  return of.map(([x, y, w, h, fill], i) => (
    <rect key={i} x={x} y={y} width={w} height={h} style={{ fill }} />
  ));
}

const EYE = "#2B1A14";
const EYES = {
  open: [
    [4, 2, 1, 2, EYE],
    [9, 2, 1, 2, EYE],
  ],
  happy: [3, 8].flatMap((x): Box[] => [
    [x, 3, 1, 0.5, EYE],
    [x + 1, 2.5, 1, 0.5, EYE],
    [x + 2, 3, 1, 0.5, EYE],
  ]),
  shut: [
    [3, 3, 2, 0.5, EYE],
    [9, 3, 2, 0.5, EYE],
  ],
  tired: [
    // Kaşların dışı düşük: kızgın değil, bitkin.
    [4, 1.5, 1, 0.5, EYE],
    [3, 2, 1, 0.5, EYE],
    [9, 1.5, 1, 0.5, EYE],
    [10, 2, 1, 0.5, EYE],
    [4, 3, 1, 1, EYE],
    [9, 3, 1, 1, EYE],
  ],
} satisfies Record<string, Box[]>;

export function Eyes({ mood }: { mood: Mood | null }) {
  const face = !mood
    ? "open"
    : mood.tired
      ? "tired"
      : mood.scene === "sleep"
        ? "shut"
        : mood.scene === "music" || mood.scene === "done"
          ? "happy"
          : "open";
  return <Boxes of={EYES[face]} />;
}

// Kulaklık yazı renginde: açık temada koyu, koyu temada beyaz.
const PHONE = "var(--crab-gear)";
const PHONES: Box[] = [
  [3, -2, 8, 1, PHONE],
  [2, -1, 1, 1, PHONE],
  [11, -1, 1, 1, PHONE],
  [1, 0, 1, 1, PHONE],
  [12, 0, 1, 1, PHONE],
  [1, 1, 2, 3, PHONE],
  [11, 1, 2, 3, PHONE],
];

const BEANIE: Box[] = [
  [6, -4, 2, 1, "#F2F2F7"],
  [4, -3, 6, 1, "#3E63DD"],
  [3, -2, 8, 1, "#3E63DD"],
  [2, -1, 10, 1, "#F2F2F7"],
];

const PARTY: Box[] = [
  [6, -5, 2, 1, "#FFFFFF"],
  [6, -4, 2, 1, "#FF6482"],
  [5, -3, 4, 1, "#FFD60A"],
  [4, -2, 6, 1, "#FF6482"],
  [3, -1, 8, 1, "#FFD60A"],
];

const SCARF: Box[] = [
  [2, 5, 10, 1, "#E5484D"],
  [9, 6, 2, 2, "#B4232A"],
];

/** Başın üstündekiler ve atkı: gövdeyle birlikte oynar. */
export function Wear({ mood }: { mood: Mood }) {
  return (
    <>
      {mood.scarf && <Boxes of={SCARF} />}
      {mood.phones && <Boxes of={PHONES} />}
      {mood.hat === "beanie" && <Boxes of={BEANIE} />}
      {mood.hat === "party" && <Boxes of={PARTY} />}
      {mood.tired && !mood.phones && (
        <Boxes
          of={[
            [12.5, -0.5, 0.5, 0.5, "#4FB3FF"],
            [12, 0, 1.5, 1.5, "#4FB3FF"],
          ]}
        />
      )}
    </>
  );
}

const LAPTOP: Box[] = [
  [3, 4, 8, 4, "#C7CCD8"],
  [6, 5, 2, 2, "#FFFFFF"],
  [2, 8, 10, 1, "#8D93A3"],
];

export function Laptop() {
  return <Boxes of={LAPTOP} />;
}

const ROOF = "#4FA3FF";
const UMBRELLA: Box[] = [
  [12.5, -3, 0.5, 4, "var(--crab-gear)"],
  [5, -5, 5, 1, ROOF],
  [3, -4, 9, 1, ROOF],
  [1, -3, 13, 1, ROOF],
  [1, -2, 1, 1, "#2F7FD6"],
  [5, -2, 1, 1, "#2F7FD6"],
  [9, -2, 1, 1, "#2F7FD6"],
  [13, -2, 1, 1, "#2F7FD6"],
];

const CONFETTI: [number, string][] = [
  [-2, "#FFD60A"],
  [2, "#30D158"],
  [5, "#4FB3FF"],
  [8, "#FF6482"],
  [12, "#FFD60A"],
  [15, "#B78CFF"],
];

/** "z" harfi, yarım karelerden. */
const zPath = (x: number, y: number) =>
  `M${x} ${y}h2v.5h-.5v.5h-.5v.5h1v.5h-2v-.5h.5v-.5h.5v-.5h-1z`;

const ASK = "#FF9F0A";
const OK = "#30D158";
const BADGES = {
  ask: [
    [15.5, -4, 2, 4, ASK],
    [15.5, 1, 2, 1.5, ASK],
  ],
  done: [
    [13, -1.5, 1.5, 1.5, OK],
    [14, -0.5, 1.5, 1.5, OK],
    [15, -1.5, 1.5, 1.5, OK],
    [16, -2.5, 1.5, 1.5, OK],
  ],
} satisfies Record<string, Box[]>;

/** Yengecin çevresinde süzülenler (hareketleri: mood.ts `sceneFrame`). */
export function Around({ mood }: { mood: Mood }) {
  const { scene } = mood;
  return (
    <>
      {mood.badge && <Boxes of={BADGES[mood.badge]} />}
      {mood.phones && scene !== "done" && !mood.badge && (
        <g data-part="note">
          <Boxes
            of={[
              [14, -0.5, 1, 1, "#4FB3FF"],
              [14.5, -2.5, 0.5, 2.5, "#4FB3FF"],
              [15, -2.5, 1, 0.5, "#4FB3FF"],
              [15.5, -2, 0.5, 0.5, "#4FB3FF"],
            ]}
          />
        </g>
      )}
      {scene === "sleep" && !mood.badge && (
        <g style={{ fill: "var(--text-2)" }}>
          <path data-part="z1" d={zPath(12, -2)} />
          <path data-part="z2" d={zPath(14, -4.5)} />
        </g>
      )}
      {scene === "rain" && (
        <>
          {[-1.5, 0, 14.5, 16].map((x, i) => (
            <rect
              key={x}
              data-part={`drop${i}`}
              x={x}
              y={-3}
              width={0.5}
              height={1.5}
              style={{ fill: "#4FB3FF" }}
            />
          ))}
          <Boxes of={UMBRELLA} />
        </>
      )}
    </>
  );
}

/** Konfeti: yüzünü örtmesin diye gövdenin arkasında düşer. */
export function Confetti() {
  return CONFETTI.map(([x, fill], i) => (
    <rect key={x} data-part={`bit${i}`} x={x} y={-4} width={1} height={1} style={{ fill }} />
  ));
}
