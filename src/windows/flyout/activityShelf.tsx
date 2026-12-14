import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { commands, events, report, type ShelfItem, type ShelfState } from "../../lib/ipc";
import { nf, t } from "../../lib/i18n";
import { useService } from "../../lib/useService";
import { CloseIcon } from "../../widgets/icons";
import { Btn } from "./activityParts";
import { COLOR, act } from "./activityUtil";
import styles from "./Flyout.module.css";

/** Bırakmadan sonra panelin (imleç henüz hapı "görmeden") açık kalma süresi (ms). */
const HOLD_MS = 1800;

export type ShelfView = {
  items: ShelfItem[];
  /** Adanın üstünde dosya sürükleniyor (bırakma hedefi olarak açılır). */
  dragging: boolean;
  /** Panel açık kalmalı: sürükleme sürüyor, yeni bırakıldı ya da raftan sürükleniyor. */
  hold: boolean;
  /** Raftan başka bir pencereye OLE sürüklemesi başlat. */
  dragOut: (paths: string[]) => void;
};

/**
 * Raf: Rust'taki yol listesi + adaya sürüklenen dosyalar. Tauri'nin sürükle-bırak olayı yalnızca
 * pencerenin (SetWindowRgn ile kırpılmış) hap bölgesindeyken gelir; böylece ekranın geri kalanı
 * etkilenmez. Metin / resim sürüklemesi yalnızca dosya yolu taşıyan olayları kapsar.
 */
export function useShelf(on: boolean): ShelfView {
  const state = useService<ShelfState>(commands.shelfGet, events.shelf);
  const [dragging, setDragging] = useState(false);
  const [recent, setRecent] = useState(false);
  const [outDrag, setOutDrag] = useState(false);
  const timer = useRef(0);
  const bump = useCallback(() => {
    setRecent(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setRecent(false), HOLD_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (!on) return;
    const un = getCurrentWebview().onDragDropEvent(({ payload }) => {
      switch (payload.type) {
        case "enter":
          setDragging(payload.paths.length > 0);
          break;
        case "drop":
          setDragging(false);
          if (payload.paths.length > 0) {
            bump();
            commands.shelfAdd(payload.paths).catch(report("shelf_add"));
          }
          break;
        case "leave":
          setDragging(false);
          break;
      }
    });
    return () => {
      setDragging(false);
      un.then((off) => off());
    };
  }, [on, bump]);

  const dragOut = useCallback(
    (paths: string[]) => {
      setOutDrag(true);
      commands
        .shelfDrag(paths)
        .catch(report("shelf_drag"))
        .finally(() => {
          setOutDrag(false);
          bump();
        });
    },
    [bump],
  );

  const items = on ? (state?.items ?? NONE) : NONE;
  const drag = on && dragging;
  const hold = on && (dragging || recent || outDrag);
  return useMemo(() => ({ items, dragging: drag, hold, dragOut }), [items, drag, hold, dragOut]);
}

const NONE: ShelfItem[] = [];

// --- hapta ---------------------------------------------------------------------------

/** Raf simgesi: üst üste dizilmiş sayfalar. */
function Stack({ size }: { size: number }) {
  return (
    <svg
      className={styles.actGlyph}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M4 14.5v3.2c0 .9.7 1.6 1.6 1.6h12.8c.9 0 1.6-.7 1.6-1.6v-3.2" />
      <path d="M12 4.5v9M8.2 10.2L12 14l3.8-3.8" />
    </svg>
  );
}

export function ShelfLeft() {
  return <Stack size={18} />;
}

export function ShelfRight({ count }: { count: number }) {
  return (
    <span className={styles.actClock} style={{ minWidth: 18 }}>
      {nf({ maximumFractionDigits: 0 }).format(count)}
    </span>
  );
}

// --- geniş görünüm -------------------------------------------------------------------

const thumbs = new Map<string, string | null>();

/** Küçük resim (kabuk küçük resmi ya da dosya simgesi); gelene dek `undefined`. Karo yola bağlı (key). */
function useThumb(path: string): string | null | undefined {
  const [thumb, setThumb] = useState<string | null | undefined>(() => thumbs.get(path));
  useEffect(() => {
    if (thumbs.has(path)) return;
    let alive = true;
    commands
      .shelfThumb(path)
      .catch(() => null)
      .then((v) => {
        thumbs.set(path, v);
        if (alive) setThumb(v);
      });
    return () => {
      alive = false;
    };
  }, [path]);
  return thumb;
}

/** Sol tuş basılıyken birkaç piksel hareket: sürükleme başlar. */
const DRAG_SLOP = 6;

function useDragStart(onStart: () => void) {
  const origin = useRef<{ x: number; y: number } | null>(null);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button === 0) origin.current = { x: e.clientX, y: e.clientY };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const o = origin.current;
      if (!o || (e.buttons & 1) === 0) return;
      if (Math.hypot(e.clientX - o.x, e.clientY - o.y) > DRAG_SLOP) {
        origin.current = null;
        onStart();
      }
    },
    onPointerUp: () => {
      origin.current = null;
    },
    onPointerLeave: () => {
      origin.current = null;
    },
  };
}

function Tile({ item, dragOut }: { item: ShelfItem; dragOut: ShelfView["dragOut"] }) {
  const thumb = useThumb(item.path);
  const drag = useDragStart(() => dragOut([item.path]));
  const stop = (e: React.PointerEvent) => e.stopPropagation();
  return (
    <div className={styles.shelfTile} title={item.path} {...drag}>
      <span className={styles.shelfThumb}>
        {thumb ? <img src={thumb} alt="" draggable={false} /> : <i data-pending />}
      </span>
      <span className={styles.shelfName}>{item.name}</span>
      <span className={styles.shelfTools}>
        <button
          type="button"
          className={styles.shelfTool}
          aria-label={t("Klasörde göster")}
          title={t("Klasörde göster")}
          onPointerDown={stop}
          onClick={() => commands.shelfReveal(item.path).catch(report("shelf_reveal"))}
        >
          <svg width={10} height={10} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M3 6.5A1.5 1.5 0 014.5 5h5l2 2.2h8A1.5 1.5 0 0121 8.7v9.8a1.5 1.5 0 01-1.5 1.5h-15A1.5 1.5 0 013 18.5z" />
          </svg>
        </button>
        <button
          type="button"
          className={styles.shelfTool}
          aria-label={t("Raftan kaldır")}
          title={t("Raftan kaldır")}
          onPointerDown={stop}
          onClick={() => commands.shelfRemove(item.path).catch(report("shelf_remove"))}
        >
          <CloseIcon size={9} />
        </button>
      </span>
    </div>
  );
}

/**
 * Geniş görünümde raf: küçük resimler + adlar; üzerine dosya sürüklenince bırakma alanı,
 * küçük resimden sürüklemek dosyayı başka pencereye bırakır (dosya yolu aktarılır, kopyalanmaz).
 */
export function ShelfSection({
  items,
  dragging,
  dragOut,
}: {
  items: ShelfItem[];
  dragging: boolean;
  dragOut: ShelfView["dragOut"];
}) {
  const all = useDragStart(() => dragOut(items.map((i) => i.path)));
  const count = nf({ maximumFractionDigits: 0 }).format(items.length);
  return (
    <div className={styles.shelf} style={act(COLOR.shelf)} data-over={dragging || undefined}>
      <div className={styles.shelfHead}>
        <span
          className={styles.shelfTitle}
          title={items.length > 1 ? t("Tümünü sürükle") : undefined}
          data-grab={items.length > 1 || undefined}
          {...(items.length > 1 ? all : {})}
        >
          <Stack size={18} />
          <b>{t("Raf")}</b>
          {items.length > 0 && <span>{count}</span>}
        </span>
        {items.length > 0 && (
          <span className={styles.shelfBtns}>
            <Btn onClick={() => commands.shelfCopy().catch(report("shelf_copy"))}>
              {t("Kopyala")}
            </Btn>
            <Btn onClick={() => commands.shelfClear().catch(report("shelf_clear"))}>
              {t("Rafı temizle")}
            </Btn>
          </span>
        )}
      </div>
      {items.length === 0 ? (
        <div className={styles.shelfEmpty}>{t("Dosyaları buraya bırak")}</div>
      ) : (
        <>
          <div className={styles.shelfGrid}>
            {items.map((it) => (
              <Tile key={it.path} item={it} dragOut={dragOut} />
            ))}
          </div>
          <div className={styles.shelfHint}>
            {dragging
              ? t("Rafa eklemek için bırak")
              : t("Küçük resmi Gezgin'e ya da başka bir pencereye sürükle")}
          </div>
        </>
      )}
    </div>
  );
}
