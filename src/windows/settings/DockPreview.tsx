import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import type { Config } from "../../lib/ipc";
import { PreviewCtx } from "../../lib/preview";
import { DEFAULT_DOCK, dockMetrics, dockOverlay, dockStyle, uiScale } from "../../lib/theme";
import { useScheme } from "../../lib/themeEnv";
import { t } from "../../lib/i18n";
import { allLookCss, setLookSheet } from "../../widgets/look";
import { registry } from "../../widgets/registry";
import type { DockSection } from "../../widgets/types";
import { Glass } from "../Glass";
import { useCompact, useReportBarBox } from "../dock/layoutHooks";
import { dockCss, useAverageColor } from "../dock/style";
import { moveItem, type Drag, type Over } from "./moveItem";
import dock from "../DockWindow.module.css";
import styles from "./DockPreview.module.css";

/** Önizlemedeki sanal ekran genişliği (mantıksal px); kutuya sığacak kadar küçültülür. */
const PREVIEW_W = 1360;
/** Çubuğun üstünde bırakılan boşluk (gölge, taşan ikonlar). */
const TOP_ROOM = 14;
const SECTIONS: DockSection[] = ["left", "center", "right"];
const UNUSED = "unused";
const SCOPE = "dock-preview-scope";
/** Sol listeler ile aynı "kullanılmayan" kutusu için sürükleme anahtarı. */
const MIME = "text/plain";

/** Örnek duvar kâğıdı: bulanık, ufuk çizgili degrade (dış kaynak yok). */
const WALL = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="240" viewBox="0 0 1200 240"><defs><filter id="b"><feGaussianBlur stdDeviation="22"/></filter><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b5fa8"/><stop offset=".5" stop-color="#9a6fb0"/><stop offset="1" stop-color="#d98a5b"/></linearGradient></defs><rect width="1200" height="240" fill="url(#g)"/><g filter="url(#b)"><circle cx="900" cy="60" r="70" fill="#f4e3c0"/><rect x="80" y="110" width="260" height="160" fill="#14304f"/></g></svg>`,
)}`;
/** Örnek duvar kâğıdının parlaklığı (gerçek dock `luma` ile cam örtüsünü ayarlar). */
const LUMA = 0.42;

const attrsOf = (attrs: Record<string, string | null>) =>
  Object.fromEntries(Object.entries(attrs).filter(([, v]) => v !== null)) as Record<string, string>;

/**
 * Canlı dock önizlemesi: gerçek dock bileşenleri (cam, bölümler, widget'lar) örnek veriyle,
 * ayarlar penceresine sızmadan (kapsamlı değişkenler / öznitelikler / CSS) küçültülmüş çizilir.
 * Widget'lar sürüklenip bölümler arasında taşınır; tıklanınca `onSelect` (görünüm paneli).
 */
export function DockPreview({
  config,
  selected,
  onSelect,
  onLayout,
}: {
  config: Config;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Her listenin (left, center, right, unused) yeni id sırası. */
  onLayout: (next: Record<string, string[]>) => void;
}) {
  const theme = config.theme;
  const d = { ...DEFAULT_DOCK, ...theme.dock };
  const m = dockMetrics(d);
  const zoom = uiScale(theme);
  const rootH = TOP_ROOM + m.height + m.edgeGap + 6;

  const stageRef = useRef<HTMLDivElement>(null);
  const scopeRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0.55);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOver] = useState<Over | null>(null);

  // Kutu genişliğine göre küçültme.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setK(Math.max(0.2, Math.min(1, el.clientWidth / PREVIEW_W)));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Gerçek config'in genel araç görünümü sayfası önizlemeyi bozmasın (kapsamlı olanı çizilir).
  useEffect(() => {
    setLookSheet(false);
    return () => setLookSheet(true);
  }, []);

  const avg = useAverageColor(WALL, d.background === "tinted");
  const scheme = useScheme(theme);
  const { vars, attrs } = useMemo(() => dockStyle(theme, avg, scheme), [theme, avg, scheme]);
  const flat = theme.glass === "flat";
  const alpha = dockOverlay(attrs["data-scheme"] === "light" ? "light" : "dark", LUMA);
  const lists: Record<string, string[]> = {
    left: config.layout.left.map((r) => r.id).filter((id) => registry[id]),
    center: config.layout.center.map((r) => r.id).filter((id) => registry[id]),
    right: config.layout.right.map((r) => r.id).filter((id) => registry[id]),
  };
  const used = new Set(Object.values(lists).flat());
  lists[UNUSED] = Object.keys(registry).filter((id) => !used.has(id));

  const layoutKey =
    SECTIONS.map((s) => lists[s].join(",")).join("|") +
    `@${zoom}|${JSON.stringify(config.widgets.look)}`;
  useCompact(barRef, layoutKey, scopeRef);
  useReportBarBox(barRef, d.width, scopeRef, true);

  const scopeStyle = {
    ...Object.fromEntries(Object.entries(vars).filter(([, v]) => v !== null)),
    "--glass-alpha": alpha.toFixed(3),
    zoom,
    width: PREVIEW_W / zoom,
    height: rootH / zoom,
  } as CSSProperties;

  const css = dockCss(d.customCss);

  const end = () => {
    setDrag(null);
    setOver(null);
  };

  /** İmleğin altındaki ekleme noktası: widget ortalarına göre (yatay). */
  const indexAt = (listEl: HTMLElement, x: number) => {
    const items = listEl.querySelectorAll<HTMLElement>("[data-pv-item]");
    let i = 0;
    for (const el of items) {
      // Boş (gizli) widget'lar da dizide sayılır, ama imleç onlara göre ölçülmez.
      if (el.getClientRects().length > 0) {
        const r = el.getBoundingClientRect();
        if (x < r.left + r.width / 2) return i;
      }
      i++;
    }
    return i;
  };

  const dragOver = (list: string) => (e: DragEvent<HTMLElement>) => {
    if (!drag) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const index = list === UNUSED ? lists[UNUSED].length : indexAt(e.currentTarget, e.clientX);
    if (over?.list !== list || over.index !== index) setOver({ list, index });
  };

  const drop = (e: DragEvent) => {
    e.preventDefault();
    if (drag && over) {
      const next = moveItem(lists, drag, over);
      if (next) onLayout(next);
    }
    end();
  };

  const startDrag = (id: string, from: string) => (e: DragEvent) => {
    e.dataTransfer.setData(MIME, id);
    e.dataTransfer.effectAllowed = "move";
    setDrag({ id, from });
  };

  const key = (e: KeyboardEvent, id: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(selected === id ? null : id);
    }
  };

  return (
    <>
      <div
        ref={stageRef}
        className={styles.stage}
        style={{ backgroundImage: `url("${WALL}")`, height: rootH * k }}
        onClick={(e) => e.target === e.currentTarget && onSelect(null)}
      >
        <div className={styles.canvas} style={{ width: PREVIEW_W, height: rootH, scale: k }}>
          <div
            ref={scopeRef}
            className={`${styles.scope} ${SCOPE}`}
            data-dock-scope
            data-glass={flat ? "flat" : "glass"}
            style={scopeStyle}
            {...attrsOf(attrs)}
          >
            {css && <style>{`@scope (.${SCOPE}) {\n${css}\n}`}</style>}
            <style>{allLookCss(config.widgets.look, `.${SCOPE}`)}</style>
            <PreviewCtx.Provider value>
              <div className={dock.root} data-edge="bottom" data-glass={flat ? "flat" : undefined}>
                <div ref={barRef} className={dock.bar} data-dock-bar>
                  <Glass image={WALL} />
                  {SECTIONS.map((section) => {
                    const ids = lists[section];
                    const here = over?.list === section ? over.index : -1;
                    const mark = <span key="__mark" className={styles.mark} aria-hidden />;
                    return (
                      <div
                        key={section}
                        className={`${dock.section} ${dock[section]} ${styles.section}`}
                        data-section={section}
                        data-over={here >= 0 || undefined}
                        onDragOver={dragOver(section)}
                        onDragLeave={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                            setOver(null);
                        }}
                        onDrop={drop}
                      >
                        {ids.map((id, i) => {
                          const { Bar, defaultConfig, name } = registry[id];
                          return [
                            i === here ? mark : null,
                            <div
                              key={id}
                              className={`${dock.widget} ${styles.slot}`}
                              data-widget={id}
                              data-pv-item
                              data-selected={selected === id || undefined}
                              data-dragging={drag?.id === id || undefined}
                              draggable
                              role="button"
                              tabIndex={0}
                              aria-pressed={selected === id}
                              aria-label={name}
                              onDragStart={startDrag(id, section)}
                              onDragEnd={end}
                              onClick={() => onSelect(selected === id ? null : id)}
                              onKeyDown={(e) => key(e, id)}
                            >
                              <div className={styles.inert} inert>
                                <Bar config={config.widgets[id] ?? defaultConfig} />
                              </div>
                            </div>,
                          ];
                        })}
                        {here === ids.length && ids.length > 0 && mark}
                        {ids.length === 0 && (
                          <span className={styles.empty} aria-hidden>
                            {here === 0 && mark}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </PreviewCtx.Provider>
          </div>
        </div>
      </div>
      <div
        className={styles.tray}
        data-over={over?.list === UNUSED || undefined}
        onDragOver={dragOver(UNUSED)}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
        }}
        onDrop={drop}
      >
        <span className={styles.trayTitle}>{t("Kullanılmayan")}</span>
        {lists[UNUSED].length === 0 && <span>{t("Kapatmak için buraya sürükle")}</span>}
        {lists[UNUSED].map((id) => (
          <button
            key={id}
            type="button"
            className={styles.chip}
            draggable
            data-dragging={drag?.id === id || undefined}
            title={t("Dock'a eklemek için tıkla ya da dock'a sürükle")}
            onDragStart={startDrag(id, UNUSED)}
            onDragEnd={end}
            onClick={() => {
              const section = registry[id].defaultSection ?? "right";
              onLayout({ ...lists, [section]: [...lists[section], id] });
            }}
          >
            {registry[id].name}
          </button>
        ))}
      </div>
    </>
  );
}
