import { useEffect, type RefObject } from "react";
import { useDockVisible } from "./dockVisible";
import { useReducedMotion } from "./motion";

/**
 * Sürekli küçük hareketler (müzik çubukları, çalışan yengeç, noktalar) için ortak sayaç.
 * CSS animasyonu değil: WebView2 kademeli (`steps`) olanı bile her ekran yenilemesinde
 * hesaplayıp saydam pencereyi yeniden birleştiriyor. Tek sayaç olduğundan hepsi aynı karede
 * çizilir; yan yana duran iki hareket iki kat kare üretmez.
 */
export const FRAME_MS = 110;

const jobs = new Set<(n: number) => void>();
let timer = 0;
let count = 0;

function addJob(job: (n: number) => void) {
  jobs.add(job);
  job(count);
  timer ||= window.setInterval(() => {
    count += 1;
    for (const j of jobs) j(count);
  }, FRAME_MS);
  return () => {
    jobs.delete(job);
    if (jobs.size > 0) return;
    window.clearInterval(timer);
    timer = 0;
  };
}

/**
 * `draw`ı her karede çağırır (kare sayısıyla; dururken `null` = duran hâline dön). Hareket
 * azaltılınca, tam ekranda ve görünmeyen hap içeriğinde çizmez. `draw` modül düzeyinde olmalı.
 */
export function useFrames<T extends Element>(
  ref: RefObject<T | null>,
  draw: (el: T, n: number | null) => void,
  active = true,
) {
  const visible = useDockVisible();
  const reduced = useReducedMotion();
  const on = active && visible && !reduced;
  useEffect(() => {
    const el = ref.current;
    if (!el || !on) return;
    const stop = addJob((n) => {
      if (!el.closest("[data-gone], [data-hidden]")) draw(el, n);
    });
    return () => {
      stop();
      draw(el, null);
    };
  }, [ref, draw, on]);
}
