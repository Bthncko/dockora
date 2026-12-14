// Sürükle-bırak: SortableLists ve dock önizlemesinin ortak taşıma mantığı.

export type Drag = { id: string; from: string };
export type Over = { list: string; index: number };

/**
 * Sürüklenen öğeyi bırakıldığı yere taşır (listeler: anahtar → id sırası). Yerinde bırakma
 * ya da geçersiz hedef `null`. Ayarlardaki dock önizlemesi de aynı mantığı kullanır.
 */
export function moveItem(
  lists: Record<string, string[]>,
  drag: Drag,
  over: Over,
): Record<string, string[]> | null {
  const next = Object.fromEntries(Object.entries(lists).map(([k, ids]) => [k, [...ids]]));
  const source = next[drag.from];
  const target = next[over.list];
  if (!source || !target) return null;
  const fromIndex = source.indexOf(drag.id);
  if (fromIndex < 0) return null;
  let toIndex = over.index;
  if (drag.from === over.list && fromIndex < toIndex) toIndex--;
  if (drag.from === over.list && fromIndex === toIndex) return null;
  source.splice(fromIndex, 1);
  target.splice(toIndex, 0, drag.id);
  return next;
}
