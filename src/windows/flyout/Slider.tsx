import { useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import styles from "./Flyout.module.css";

type Props = {
  /** 0–1 */
  value: number;
  onChange?: (v: number) => void;
  /** Sürükleme bitince (arama çubuğu gibi yalnızca sonda iş yapanlar için). */
  onCommit?: (v: number) => void;
  /** Yalnızca gösterge. */
  readOnly?: boolean;
  label: string;
  thin?: boolean;
  /** Dikey çubuk: aşağıdan dolar, işaretçinin Y ekseni izlenir. */
  vertical?: boolean;
  /** Bu kadar kare dilim (dolu dilimler `--fill`); değer dilimlere yuvarlanır. */
  segments?: number;
  /** Yuvarlak topuz (ince çubuk). */
  thumb?: boolean;
  /** İnce, hover'da kalınlaşmayan çizgi. */
  line?: boolean;
  /**
   * Kalın çubuğun içindeki simge ve yazı (Denetim Merkezi tarzı). İki kez çizilir:
   * boş kısmın üstünde açık, dolu kısmın üstünde koyu; dolgu ilerledikçe renk
   * tam kenarda döner.
   */
  children?: ReactNode;
};

/** Sürüklenebilir çubuk (işaretçi yakalamalı); sürerken kendi değerini gösterir. */
export function Slider({
  value,
  onChange,
  onCommit,
  readOnly,
  label,
  thin,
  vertical,
  segments,
  thumb,
  line,
  children,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const shown = Math.min(1, Math.max(0, drag ?? value));

  const at = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect();
    const raw = vertical ? 1 - (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
    const v = Math.min(1, Math.max(0, raw));
    return segments ? Math.round(v * segments) / segments : v;
  };

  const key = (e: KeyboardEvent) => {
    if (readOnly) return;
    const unit = segments ? 1 / segments : 0.05;
    const step =
      e.key === "ArrowRight" || e.key === "ArrowUp"
        ? unit
        : e.key === "ArrowLeft" || e.key === "ArrowDown"
          ? -unit
          : 0;
    if (!step) return;
    e.preventDefault();
    const v = Math.min(1, Math.max(0, shown + step));
    onChange?.(v);
    onCommit?.(v);
  };

  return (
    <div
      ref={ref}
      className={styles.slider}
      data-thin={thin || undefined}
      data-fat={children ? "" : undefined}
      data-vertical={vertical || undefined}
      data-segmented={segments ? "" : undefined}
      data-thumb={thumb || undefined}
      data-line={line || undefined}
      data-readonly={readOnly || undefined}
      data-drag={drag !== null || undefined}
      role="slider"
      tabIndex={readOnly ? -1 : 0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(shown * 100)}
      aria-orientation={vertical ? "vertical" : undefined}
      style={{ "--v": shown } as CSSProperties}
      onKeyDown={key}
      onPointerDown={(e) => {
        if (readOnly || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const v = at(e);
        setDrag(v);
        onChange?.(v);
      }}
      onPointerMove={(e) => {
        if (drag === null) return;
        const v = at(e);
        setDrag(v);
        onChange?.(v);
      }}
      onPointerUp={(e) => {
        if (drag === null) return;
        const v = at(e);
        setDrag(null);
        onCommit?.(v);
      }}
      onPointerCancel={() => setDrag(null)}
    >
      {segments ? (
        <div className={styles.segs} aria-hidden>
          {Array.from({ length: segments }, (_, i) => (
            <i key={i} data-on={i < Math.round(shown * segments) || undefined} />
          ))}
        </div>
      ) : (
        <div className={styles.track}>
          <div className={styles.fill} />
        </div>
      )}
      {thumb && <span className={styles.thumb} aria-hidden />}
      {children && (
        <>
          <div className={styles.inner}>{children}</div>
          <div className={styles.inner} data-filled aria-hidden>
            {children}
          </div>
        </>
      )}
    </div>
  );
}

/** Halka (ring stili): 12 yönünden saat yönünde dolar; halkanın üstünde sürüklenir. */
export function RingSlider({
  value,
  onChange,
  onCommit,
  label,
  children,
}: Pick<Props, "value" | "onChange" | "onCommit" | "label" | "children">) {
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const shown = Math.min(1, Math.max(0, drag ?? value));

  // Açı → değer; 0 ile 1 arasında kesinti atlamasın diye önceki değere yakın kalır.
  const at = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect();
    const a = Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2)));
    let v = (a < 0 ? a + Math.PI * 2 : a) / (Math.PI * 2);
    const prev = drag ?? shown;
    if (prev > 0.75 && v < 0.25) v = 1;
    else if (prev < 0.25 && v > 0.75) v = 0;
    return v;
  };

  const key = (e: KeyboardEvent) => {
    const step =
      e.key === "ArrowRight" || e.key === "ArrowUp"
        ? 0.05
        : e.key === "ArrowLeft" || e.key === "ArrowDown"
          ? -0.05
          : 0;
    if (!step) return;
    e.preventDefault();
    const v = Math.min(1, Math.max(0, shown + step));
    onChange?.(v);
    onCommit?.(v);
  };

  return (
    <div
      ref={ref}
      className={styles.ring}
      data-drag={drag !== null || undefined}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(shown * 100)}
      style={{ "--v": shown } as CSSProperties}
      onKeyDown={key}
      onPointerDown={(e) => {
        if (e.button !== 0 || (e.target as Element).closest("button")) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const v = at(e);
        setDrag(v);
        onChange?.(v);
      }}
      onPointerMove={(e) => {
        if (drag === null) return;
        const v = at(e);
        setDrag(v);
        onChange?.(v);
      }}
      onPointerUp={(e) => {
        if (drag === null) return;
        const v = at(e);
        setDrag(null);
        onCommit?.(v);
      }}
      onPointerCancel={() => setDrag(null)}
    >
      <svg viewBox="0 0 100 100" className={styles.ringSvg} aria-hidden>
        <circle className={styles.ringTrack} cx="50" cy="50" r="42" pathLength="100" />
        <circle className={styles.ringArc} cx="50" cy="50" r="42" pathLength="100" />
      </svg>
      <div className={styles.ringCenter}>{children}</div>
    </div>
  );
}
