/**
 * Yengecin duruşları. CSS animasyonu değil: WebView2 kademeli (`steps`) olanı bile her ekran
 * yenilemesinde (prizde 150 Hz) hesaplayıp saydam pencereyi yeniden birleştiriyor; yürürken
 * ~%30 CPU. Zamanlayıcıyla yalnızca kare değişince çizilir.
 */
export const WALK_MS = 3300;
export const BLINK_MS = 400;
export const SNAP_MS = 560;
/** Boştaki hareketlerde saniyede ~14 kare. */
export const IDLE_FRAME_MS = 70;

/** [yürüyüşün oranı, x px, y px]: sola git, hafif kalk, sağa geç, yerine dön. */
const PATH: [number, number, number][] = [
  [0, 0, 0],
  [0.13, -1, 0],
  [0.33, -1, -1],
  [0.47, -1, 0],
  [0.8, 1, 0],
  [1, 0, 0],
];

/** Yumuşak başla / yumuşak bitir (CSS `ease-in-out`e yakın). */
const ease = (k: number) => 0.5 - 0.5 * Math.cos(Math.PI * k);

/** `t` (0–1) anındaki gövde ve bacak dönüşümü. */
export function walkPose(t: number): { body: string; legs: string } {
  const at = Math.min(Math.max(t, 0), 1);
  const i = Math.max(
    PATH.findIndex(([end]) => at <= end),
    1,
  );
  const [t0, x0, y0] = PATH[i - 1]!;
  const [t1, x1, y1] = PATH[i]!;
  const k = ease((at - t0) / (t1 - t0));
  const x = (x0 + (x1 - x0) * k).toFixed(2);
  const y = (y0 + (y1 - y0) * k).toFixed(2);
  const tucked = (at >= 0.13 && at < 0.27) || (at >= 0.47 && at < 0.6);
  return { body: `translate(${x}px, ${y}px)`, legs: tucked ? "scaleX(0.9)" : "" };
}

/** Göz kırpma: hızlı kapanır, biraz yavaş açılır. */
export function blinkPose(t: number): string {
  const k = t < 0.375 ? ease(t / 0.375) : ease((1 - t) / 0.625);
  return `scaleY(${(1 - 0.85 * k).toFixed(2)})`;
}

/** Kıskaç: kalkar, kısa süre yukarıda kalır, iner. */
export function snapPose(t: number): string {
  const k = t < 0.25 ? ease(t / 0.25) : t > 0.75 ? ease((1 - t) / 0.25) : 1;
  return `translateY(${(-k).toFixed(2)}px)`;
}

/** Çalışırken `n`. kare (lib/frames.ts): bacaklar tıkırdar, gövde zıplar, kıskaç arada kalkar. */
export function workPose(n: number): { body: string; legs: string; pincer: string } {
  return {
    body: n % 4 >= 2 ? "translateY(-1px)" : "",
    legs: n % 2 === 1 ? "scaleX(0.86)" : "",
    pincer: n % 5 === 2 ? "translateY(-1px)" : "",
  };
}
