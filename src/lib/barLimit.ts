/** `content` genişlikte çubuğun ekran kenarlarına bırakacağı toplam boşluk (CSS piksel). */
const CONTENT_MARGIN = 16;

/**
 * Çubuğun büyüyebileceği en fazla genişlik. `content` kipinde çubuk içeriğine göre
 * daralır; yer hesabı o anki genişliğe bakarsa küçülen ikonlar çubuğu, daralan çubuk
 * ikonları küçültür ve dock küçük hâlde takılır. O yüzden pencerenin genişliği sayılır.
 */
export function barLimit(bar: HTMLElement): number {
  const host = bar.offsetParent;
  return host && bar.closest('[data-dock-width="content"]')
    ? host.clientWidth - CONTENT_MARGIN
    : bar.clientWidth;
}
