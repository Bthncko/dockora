import type { CSSProperties } from "react";
import type { FlyoutStyle } from "../../lib/ipc";
import { PAD } from "./style";

/**
 * Hapın ekran kenarına uzaklığı (CSS px; Rust `win/island.rs → gap_css` ile aynı):
 * üstte kenara yapışık (0), dock'un üstünde (`bottom`) 10.
 */
export const islandGap = (bottom: boolean): number => (bottom ? 10 : 0);

/** Üzerine gelme niyeti: açmadan önce / bıraktıktan sonra beklenen süre (ms). */
export const HOVER_OPEN_MS = 150;
export const HOVER_CLOSE_MS = 320;

/**
 * Hapın sayfadaki yaşam döngüsü:
 * - `idle`: küçük hap (ya da görünmez);
 * - `opening`: yeni olay geldi, tıklanır bölge hedef boya açılıyor (CSS henüz genişlemedi);
 * - `open`: hap kartın boyuna genişledi (art arda olaylarda içerik yerinde değişir);
 * - `closing`: süre bitti, hap küçülüyor (bölge bitince daralır).
 */
export type IslandPhase = "idle" | "opening" | "open" | "closing";
/** `show`: olay geldi; `ready`: bölge açıldı; `expire`: süre bitti; `settled`: küçülme bitti. */
export type IslandEvent = "show" | "ready" | "expire" | "settled";

export function stepIsland(p: IslandPhase, e: IslandEvent): IslandPhase {
  switch (e) {
    case "show":
      // Açıkken yeni olay hapı kapatıp açmaz; küçülürken gelirse yeniden açılır.
      return p === "open" ? "open" : "opening";
    case "ready":
      return p === "opening" ? "open" : p;
    case "expire":
      return p === "idle" ? "idle" : "closing";
    case "settled":
      return p === "closing" ? "idle" : p;
  }
}

export type Size = { w: number; h: number };

/** Boşta hapta bir etkinliğin sol / sağ içeriğinin genişliği (CSS px). */
export type CompactWidth = { leftW: number; rightW: number };

/** Aynı anda hapta görünen en çok kompakt etkinlik (bölünmüş hap). */
export const MAX_COMPACT = 2;

/**
 * Etkinlikleri sıralar: öncelik büyük olan önce; eşitse bitiş anı yakın olan önce
 * (bitişi olmayan en sonda).
 */
export function rankActivities<T extends { priority: number; endsAt: number | null }>(
  list: readonly T[],
): T[] {
  return [...list].sort(
    (a, b) => b.priority - a.priority || (a.endsAt ?? Infinity) - (b.endsAt ?? Infinity) || 0,
  );
}

/** Sıralı listeden hapta görünecekler (en fazla `MAX_COMPACT`); kalanlar yalnız geniş görünümde. */
export const compactOf = <T extends { expandedOnly?: boolean }>(ranked: readonly T[]): T[] =>
  ranked.filter((a) => !a.expandedOnly).slice(0, MAX_COMPACT);

/** Hapın kenarındaki gizlilik noktaları için her yana ayrılan boşluk (CSS px); nokta yoksa 0. */
export const dotGutter = (dots: number): number => (dots > 0 ? 8 + dots * 11 : 0);

const groupW = (c: CompactWidth) => c.leftW + c.rightW + (c.leftW > 0 && c.rightW > 0 ? 6 : 0);

/**
 * Boşta hapın boyu (CSS px): kompakt etkinliklerin genişliğine göre. Hiçbiri yoksa küçük
 * hap; biri varsa sol içerik solda, sağ içerik sağda; ikisi varsa hap iki yarıya bölünür.
 */
export function idleSize(compact: readonly CompactWidth[], gutter = 0): Size {
  const [a, b] = compact;
  const extra = gutter * 2;
  if (!a) return { w: 104 + extra, h: 30 };
  if (!b) return { w: Math.max(124, groupW(a) + 44) + extra, h: 30 };
  return { w: Math.max(160, groupW(a) + groupW(b) + 40) + extra, h: 30 };
}

/**
 * Hapın köşeleri: üstte kenara yapışıkken (çentik) üst köşeler düz, alt köşeler yuvarlak;
 * havada duruyorsa dört köşe.
 */
export function pillRadius(r: number, attached: boolean): string {
  return attached ? `0 0 ${r}px ${r}px` : `${r}px`;
}

/** Pencerenin en küçük içerik boyu (en büyük kart henüz ölçülmeden önce). */
export const MIN_CARD: Size = { w: 348, h: 150 };

/** Yalnızca büyür: `need` sığıyorsa `prev`'in kendisi döner. */
export function growCard(prev: Size, need: Size): Size {
  return need.w <= prev.w && need.h <= prev.h
    ? prev
    : { w: Math.max(prev.w, need.w), h: Math.max(prev.h, need.h) };
}

/** Pencere içindeki çerçevenin boyu: kart + gölge payı + kenara uzaklık (zoom öncesi). */
export function frameSize(card: Size, bottom = false): Size {
  return { w: card.w + PAD * 2, h: card.h + PAD + islandGap(bottom) };
}

/** Açık hapın köşe yarıçapı: ayardaki yuvarlaklık (0–1), yarı yükseklikle sınırlı. */
export function openRadius(h: number, radius: number): number {
  return Math.min(h / 2, 8 + 26 * radius);
}

/** Bölgeyi kapatırken (küçülme) gereken boy: büyük kartın üstünde kalmak için ikisinin büyüğü. */
export function coverSize(prev: Size, target: Size): Size {
  return { w: Math.max(prev.w, target.w), h: Math.max(prev.h, target.h) };
}

/** Çerçevenin pencere içindeki yeri (üstte / altta) ve boyu. */
export function frameStyle(card: Size, bottom: boolean): CSSProperties {
  const fs = frameSize(card, bottom);
  const gap = islandGap(bottom);
  return {
    width: fs.w,
    height: fs.h,
    padding: bottom ? `${PAD}px ${PAD}px ${gap}px` : `${gap}px ${PAD}px ${PAD}px`,
    alignItems: bottom ? "flex-end" : "flex-start",
  };
}

/** Hapta dikey stil anlamsız (dar şerit): apple'a döner. */
export const islandStyle = (st: FlyoutStyle): FlyoutStyle =>
  st.preset === "vertical" ? { ...st, preset: "apple" } : st;
