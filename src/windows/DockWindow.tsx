import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { setDockVisible } from "../lib/dockVisible";
import { commands, events, report, type Config } from "../lib/ipc";
import { useReducedMotion } from "../lib/motion";
import { usePresence } from "../lib/presence";
import { useService } from "../lib/useService";
import { Glass } from "./Glass";
import { startConfigSync, useConfig } from "../lib/store";
import { applyTheme } from "../lib/theme";
import { useAccentSource, useScheme } from "../lib/themeEnv";
import { registry } from "../widgets/registry";
import { dockCss, useAverageColor } from "./dock/style";
import { useCompact, useReportBarBox } from "./dock/layoutHooks";
import type { DockSection } from "../widgets/types";
import styles from "./DockWindow.module.css";

// src-tauri/src/win/placement.rs → EDGE ile aynı tutulmalı.
// (Config'teki `position` Aşama 6'da Rust'a bağlanınca buradan okunacak.)
const DOCK_EDGE: "top" | "bottom" = "bottom";

const SECTIONS: DockSection[] = ["left", "center", "right"];
const COLLAPSE_DELAY_MS = 150;

/**
 * 3.2: pencere hep bar + pay yüksekliğinde, ama normalde yalnızca bar şeridi
 * görünür ve tıklanır (Rust'ta pencere bölgesi). İmleç dock'a girince bölgeyi
 * açtırırız; imleç bardan ve büyümüş ikonlardan çıkınca kısa gecikmeyle daraltırız.
 */
function useExpandOnHover() {
  const expanded = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const set = (value: boolean) => {
      if (expanded.current === value) return;
      expanded.current = value;
      commands.setDockExpanded(value).catch((e) => console.error("set_dock_expanded", e));
    };
    const cancel = () => window.clearTimeout(timer.current);
    const scheduleCollapse = () => {
      cancel();
      timer.current = window.setTimeout(() => set(false), COLLAPSE_DELAY_MS);
    };

    const onMove = (e: PointerEvent) => {
      const hit = (e.target as Element | null)?.closest("[data-hit]");
      if (hit) {
        cancel();
        set(true);
      } else if (expanded.current) {
        scheduleCollapse();
      }
    };

    const root = document.documentElement;
    window.addEventListener("pointermove", onMove);
    root.addEventListener("mouseleave", scheduleCollapse);
    return () => {
      cancel();
      window.removeEventListener("pointermove", onMove);
      root.removeEventListener("mouseleave", scheduleCollapse);
    };
  }, []);
}

/**
 * 8.10: imleç dock penceresine (görünür bölgesine) girdi / çıktı → Rust
 * otomatik gizlenmeyi yönetir. Gizliyken bölge kenardaki ince şerittir;
 * imleç ona değince buradan haber gider.
 */
function useReportPointer() {
  useEffect(() => {
    let inside: boolean | null = null;
    const report = (value: boolean) => {
      if (inside === value) return;
      inside = value;
      commands.dockPointer(value).catch((e) => console.error("dock_pointer", e));
    };
    const enter = () => report(true);
    const leave = () => report(false);
    const root = document.documentElement;
    root.addEventListener("mouseenter", enter);
    root.addEventListener("mouseleave", leave);
    // Giriş olayı kaçarsa (bölge imlecin altında değişti) ilk hareket yakalar.
    window.addEventListener("pointermove", enter);
    // Gezgin'den dosya sürüklenirken fare olayı gelmez: gizli dock, dosya kenara
    // gelince de açılsın (uygulamaya / çöp kutusuna bırakılabilsin).
    const unlistenDrag = getCurrentWebview().onDragDropEvent(({ payload }) => {
      if (payload.type === "enter" || payload.type === "over") report(true);
      else report(false);
    });
    return () => {
      root.removeEventListener("mouseenter", enter);
      root.removeEventListener("mouseleave", leave);
      window.removeEventListener("pointermove", enter);
      unlistenDrag.then((off) => off());
    };
  }, []);
}

/** Dock sayfasında ölçü / öznitelikler belgenin köküne yazılır. */
const DOCUMENT_HOST = { current: document.documentElement };

startConfigSync();

/** İlk açılış rehberi için ayarlar penceresi bu oturumda yalnız bir kez istenir. */
let onboardingAsked = false;

export function DockWindow() {
  useExpandOnHover();
  useReportPointer();
  const config = useConfig();
  // Config ilk geldiğinde rehber gerekiyorsa ayarlar penceresini aç (yalnız yeni kurulum).
  const needsOnboarding = config ? !config.onboarded : undefined;
  useEffect(() => {
    if (needsOnboarding === undefined || onboardingAsked) return;
    onboardingAsked = true;
    if (needsOnboarding) commands.openSettings().catch(report("open_settings"));
  }, [needsOnboarding]);
  const barRef = useRef<HTMLDivElement>(null);
  const layoutKey = config
    ? SECTIONS.map((s) => config.layout[s].map((r) => r.id).join(",")).join("|") +
      `@${config.theme.scale}`
    : "";
  useCompact(barRef, layoutKey, DOCUMENT_HOST);
  useReportBarBox(barRef, config?.theme.dock?.width ?? "full", DOCUMENT_HOST);
  const service = useService(commands.getBackdrop, events.backdrop) ?? null;
  // Düz zemin (7.9): duvar kâğıdı şeridi kullanılmaz; çubuk mat ve opak (DockWindow.module.css).
  const flat = config?.theme.glass === "flat";
  const backdrop = flat ? null : service;
  const luma = backdrop?.luma;
  const dockBg = config?.theme.dock?.background;
  const backdropAvg = useAverageColor(backdrop?.image ?? null, dockBg === "tinted");
  const systemAccent = useAccentSource(config?.theme);
  const scheme = useScheme(config?.theme);

  const [fullscreen, setFullscreen] = useState(false);
  const [autoHidden, setAutoHidden] = useState(false);

  useEffect(() => {
    if (config)
      applyTheme(config.theme, { luma, systemAccent, scheme, zoomDocument: true, backdropAvg });
  }, [config?.theme, luma, systemAccent, scheme, backdropAvg]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tam ekrana girerken çubuk aşağı kayar; Rust dock'u ancak sonra arkaya alır.
  useEffect(() => {
    const unlisten = listen<boolean>(events.fullscreen, (e) => setFullscreen(e.payload));
    // Otomatik gizlenme (8.10): aynı kayma; Rust bölgeyi ancak sonra daraltır.
    const unlistenHide = listen<boolean>(events.autohide, (e) => setAutoHidden(e.payload));
    return () => {
      unlisten.then((off) => off());
      unlistenHide.then((off) => off());
    };
  }, []);

  // Çubuk ekranda değilken sürekli güncellenen widget'lar durur (lib/dockVisible).
  useEffect(() => {
    const visible = !fullscreen && !autoHidden;
    setDockVisible(visible);
    // Görünmezken sonsuz CSS animasyonları (kayan başlık, zıplayan ikon…) da durur (global.css).
    document.documentElement.toggleAttribute("data-dock-hidden", !visible);
  }, [fullscreen, autoHidden]);

  return (
    <div
      className={styles.root}
      data-edge={DOCK_EDGE}
      data-glass={flat ? "flat" : undefined}
      data-fullscreen={fullscreen || undefined}
      data-autohidden={autoHidden || undefined}
    >
      <DockCss css={config?.theme.dock?.customCss ?? ""} />
      <div
        ref={barRef}
        className={styles.bar}
        data-hit
        data-dock-bar
        // Widget'ların kendi sağ tık menüleri varsa onlar önce davranır.
        onContextMenu={(e) => {
          if (e.defaultPrevented) return;
          e.preventDefault();
          commands.showDockMenu().catch((err) => console.error("show_dock_menu", err));
        }}
      >
        <Glass image={backdrop?.image ?? null} />
        {config &&
          SECTIONS.map((section) => (
            <Section
              key={section}
              section={section}
              ids={config.layout[section].map((r) => r.id).filter((id) => registry[id])}
              widgets={config.widgets}
            />
          ))}
      </div>
    </div>
  );
}

/** `theme.dock.customCss`: süzülmüş (sanitizeCss) özel stil, dock penceresine. */
function DockCss({ css }: { css: string }) {
  const clean = dockCss(css);
  return clean ? <style>{clean}</style> : null;
}

/** Tam ekran / otomatik gizlenme / duvar kâğıdı değişince araçlar yeniden çizilmesin:
 *  `ids` her çizimde yeni dizi olur, içeriğine bakılır. */
const Section = memo(
  function Section({
    section,
    ids,
    widgets,
  }: {
    section: DockSection;
    ids: string[];
    widgets: Config["widgets"];
  }) {
    const [items, drop] = usePresence(ids);
    return (
      <div className={`${styles.section} ${styles[section]}`} data-section={section}>
        {items.map(({ id, entering, leaving }) => {
          const widget = registry[id];
          const { Bar } = widget;
          // Widget'ın kendi ayarları config.widgets[id]; yoksa varsayılanı.
          const widgetConfig = widgets[id] ?? widget.defaultConfig;
          return (
            // Anahtar aynı kalır: çıkan widget yeniden takılmaz, son hâli kaybolur.
            <WidgetSlot
              key={id}
              id={id}
              entering={entering}
              leaving={leaving}
              onGone={() => drop(id)}
            >
              <Bar config={widgetConfig} />
            </WidgetSlot>
          );
        })}
      </div>
    );
  },
  (a, b) =>
    a.section === b.section && a.widgets === b.widgets && a.ids.join("|") === b.ids.join("|"),
);

/** Widget eklenince / çıkarılınca (ayarlardan): genişlik + opaklık, 250 ms (7.7). */
const SLOT_MS = 250;

function WidgetSlot({
  id,
  entering,
  leaving,
  onGone,
  children,
}: {
  id: string;
  entering: boolean;
  leaving: boolean;
  onGone: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const gone = useRef(onGone);
  useEffect(() => {
    gone.current = onGone;
  });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || (!entering && !leaving)) return;
    // Düzen pikseli (zoom'suz): animasyon CSS genişliği yazıyor (7.9).
    const width = el.offsetWidth;
    // Boş widget (ör. müzik çalmıyor) ya da animasyonlar kapalı: hemen.
    if (width === 0 || reduced) {
      if (leaving) gone.current();
      return;
    }
    // Bölüm aralığı da kapansın: komşusu olan taraftaki boşluk eriyerek.
    const gap = parseFloat(getComputedStyle(el.parentElement!).columnGap) || 0;
    const side = el.nextElementSibling ? "marginRight" : "marginLeft";
    const shown = { width: `${width}px`, opacity: 1, [side]: "0px" };
    const hidden = { width: "0px", opacity: 0, [side]: `${-gap}px` };
    el.style.overflow = "hidden";
    const anim = el.animate(entering ? [hidden, shown] : [shown, hidden], {
      duration: SLOT_MS,
      easing: entering ? "ease-out" : "ease-in",
      fill: leaving ? "forwards" : "none",
    });
    anim.onfinish = () => {
      el.style.overflow = "";
      if (leaving) gone.current();
    };
    return () => {
      anim.onfinish = null;
      anim.cancel();
      el.style.overflow = "";
    };
  }, [entering, leaving, reduced]);

  return (
    <div ref={ref} className={styles.widget} data-widget={id} data-leaving={leaving || undefined}>
      {children}
    </div>
  );
}
