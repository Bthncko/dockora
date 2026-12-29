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

const jobs = new Map<(n: number) => void, number>();
let timer = 0;
let count = 0;
/** Sayaç kaç karede bir uyanıyor: en sık çizilen işinki. */
let step = 0;

function tick() {
  count += step - (count % step);
  for (const [job, every] of jobs) if (count % every === 0) job(count / every);
}

function schedule() {
  const next = jobs.size > 0 ? Math.min(...jobs.values()) : 0;
  if (next === step) return;
  window.clearInterval(timer);
  step = next;
  timer = step > 0 ? window.setInterval(tick, FRAME_MS * step) : 0;
}

function addJob(job: (n: number) => void, every: number) {
  jobs.set(job, every);
  job(Math.floor(count / every));
  schedule();
  return () => {
    jobs.delete(job);
    schedule();
  };
}

/**
 * `draw`ı her karede çağırır (kare sayısıyla; dururken `null` = duran hâline dön). Hareket
 * azaltılınca, tam ekranda ve görünmeyen hap içeriğinde çizmez. `draw` modül düzeyinde olmalı.
 * `every`: kaç karede bir (2'nin kuvveti); yavaş işte sayaç da seyrek uyanır.
 */
export function useFrames<T extends Element>(
  ref: RefObject<T | null>,
  draw: (el: T, n: number | null) => void,
  active = true,
  every = 1,
) {
  const visible = useDockVisible();
  const reduced = useReducedMotion();
  const on = active && visible && !reduced;
  useEffect(() => {
    const el = ref.current;
    if (!el || !on) return;
    const stop = addJob((n) => {
      if (!el.closest("[data-gone], [data-hidden]")) draw(el, n);
    }, every);
    return () => {
      stop();
      draw(el, null);
    };
  }, [ref, draw, on, every]);
}
