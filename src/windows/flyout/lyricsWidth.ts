let measureCtx: CanvasRenderingContext2D | null = null;

/** Hapta söz satırının kapladığı genişlik (CSS px; `.lyricLine` yazı tipiyle ölçülür). */
export function lyricLineWidth(text: string): number {
  if (!text) return 0;
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * 7.5;
  const family = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
  measureCtx.font = `600 12.5px ${family}`;
  return Math.ceil(measureCtx.measureText(text).width);
}

/**
 * Hapta söz yuvasının genişliği: satır ne kadar uzunsa hap o kadar büyür (kesilmez);
 * yalnız ekranın kendisi sınırdır. Ara satırda (söz yok) dalga kadar.
 */
export function lyricSlotWidth(text: string): number {
  if (!text) return 16;
  const max = Math.max(200, (window.screen?.availWidth || 1920) - 160);
  return Math.min(max, Math.max(40, lyricLineWidth(text) + 6));
}
