import { useEffect, useState, type RefObject } from "react";
import { cellSize } from "./cellSize";
import { useConfig } from "./store";

/** `cellSize`; ekran ölçeği ve boyut ayarı (CSS zoom) değişince yenilenir. */
export function useCellSize(ref: RefObject<Element | null>, size: number, cells: number) {
  const config = useConfig();
  const [cell, setCell] = useState(() => cellSize(size, cells, window.devicePixelRatio || 1));
  useEffect(() => {
    const measure = () => {
      const scale = (window.devicePixelRatio || 1) * (ref.current?.currentCSSZoom || 1);
      setCell(cellSize(size, cells, scale));
    };
    measure();
    // Boyut ayarını üst bileşenin etkisi yazar (applyTheme): bu etkiden sonra bir daha ölç.
    const frame = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
    };
  }, [ref, size, cells, config]);
  return cell;
}
