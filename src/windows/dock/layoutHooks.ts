import { useLayoutEffect, type RefObject } from "react";
import { barLimit } from "../../lib/barLimit";
import { commands, type Config } from "../../lib/ipc";

/**
 * Dar dock'ta (`content` / yüzde genişlik) çubuğun yerini sayfa bilir: arka plan
 * görüntüsü buna göre hizalanır (`--bar-x`, `--win-w`); `content` kipinde gerçek
 * genişlik Rust'a da bildirilir (pencere bölgesi çubuğa daralır, dışı tıklamayı geçirir).
 */
export function useReportBarBox(
  bar: RefObject<HTMLDivElement | null>,
  width: Config["theme"]["dock"]["width"],
  host: RefObject<HTMLElement | null>,
  preview?: boolean,
) {
  useLayoutEffect(() => {
    const el = bar.current;
    const root = host.current;
    if (!el || !root || width === "full") return;
    let timer: number | undefined;
    let last = -1;
    const measure = () => {
      // Önizlemede dönüşüm (küçültme) de var: çevre kutusunun ölçeği gerçek çarpandır.
      const z = preview
        ? root.getBoundingClientRect().width / (root.offsetWidth || 1) || 1
        : el.currentCSSZoom || 1;
      const r = el.getBoundingClientRect();
      root.style.setProperty("--bar-x", `${r.left / z}px`);
      root.style.setProperty("--win-w", `${root.getBoundingClientRect().width / z}px`);
      if (preview || width !== "content" || Math.abs(r.width - last) < 0.5) return;
      last = r.width;
      window.clearTimeout(timer);
      timer = window.setTimeout(
        () =>
          commands.dockContentWidth(r.width).catch((e) => console.error("dock_content_width", e)),
        80,
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(root);
    return () => {
      ro.disconnect();
      window.clearTimeout(timer);
      root.style.removeProperty("--bar-x");
      root.style.removeProperty("--win-w");
    };
  }, [bar, width, host, preview]);
}

/** Uygulama ikonlarına en az bırakılacak yer (dört küçük ikon, CSS piksel). */
const APPS_MIN = 120;

/**
 * Sıkışık mod: widget'lar çubuğa sığmıyorsa (çok widget ya da büyük boyut
 * ayarı) `html[data-compact]`; geniş karolar ikincil yazılarını gizler (ses
 * aygıtı adı, hava durumu açıklaması, AI etiketleri, dar müzik başlığı).
 *
 * Karar her zaman sıkışık OLMAYAN hâlin ölçüsüyle verilir (öznitelik ölçüm
 * için anlık kaldırılıp geri konur; aynı karede, titreme yok): böylece mod
 * kendi etkisiyle gidip gelmez. Uygulamalar küçülüp kaydığı için onların
 * yerine `APPS_MIN` sayılır.
 */
export function useCompact(
  bar: RefObject<HTMLDivElement | null>,
  layoutKey: string,
  host: RefObject<HTMLElement | null>,
) {
  useLayoutEffect(() => {
    const el = bar.current;
    const html = host.current;
    if (!el || !html) return;
    const measure = () => {
      html.removeAttribute("data-compact");
      const sections = [...el.querySelectorAll<HTMLElement>("[data-section]")];
      const need = sections.reduce((sum, section) => {
        const gap = parseFloat(getComputedStyle(section).columnGap) || 0;
        const widths = [...section.children]
          .map((c) =>
            (c as HTMLElement).dataset.widget === "apps"
              ? APPS_MIN
              : (c as HTMLElement).offsetWidth,
          )
          .filter((w) => w > 0);
        return sum + widths.reduce((s, w) => s + w, 0) + gap * Math.max(widths.length - 1, 0);
      }, 0);
      const cs = getComputedStyle(el);
      const room =
        barLimit(el) -
        parseFloat(cs.paddingLeft) -
        parseFloat(cs.paddingRight) -
        (parseFloat(cs.columnGap) || 0) * (sections.length - 1);
      if (need > room) html.setAttribute("data-compact", "");
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const s of el.querySelectorAll("[data-section]")) ro.observe(s);
    return () => ro.disconnect();
  }, [bar, layoutKey, host]);
}
