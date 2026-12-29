/**
 * Piksel çizimlerde bir karenin CSS boyu: ekranda tam sayıda piksele denk gelir (`size` / `cells`
 * değerine en yakını, en az 2). Yoksa %125 gibi ölçeklerde karelerin kimi 1, kimi 2 piksel olur.
 */
export function cellSize(size: number, cells: number, scale: number) {
  return Math.max(2, Math.round((size * scale) / cells)) / scale;
}
