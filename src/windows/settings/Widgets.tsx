import { useState } from "react";
import type { Config } from "../../lib/ipc";
import { updateConfig } from "../../lib/store";
import { registry } from "../../widgets/registry";
import { CATEGORIES, type DockSection, type WidgetCategory } from "../../widgets/types";
import { Card, Row, Section } from "./controls";
import { WidgetLookPanel } from "./WidgetLookPanel";
import { SortableLists, type SortList } from "./SortableLists";
import styles from "./Settings.module.css";
import lookStyles from "./WidgetLookPanel.module.css";
import { t } from "../../lib/i18n";

const SECTIONS: { key: DockSection; title: string }[] = [
  {
    key: "left",
    get title() {
      return t("Sol");
    },
  },
  {
    key: "center",
    get title() {
      return t("Orta");
    },
  },
  {
    key: "right",
    get title() {
      return t("Sağ");
    },
  },
];
const UNUSED = "unused";

const item = (id: string) => ({ id, label: registry[id].name });

export function Widgets({ config }: { config: Config }) {
  const [openLook, setOpenLook] = useState<string | null>(null);
  const used = new Set(SECTIONS.flatMap((s) => config.layout[s.key].map((r) => r.id)));

  const lists: SortList[] = [
    ...SECTIONS.map((s) => ({
      key: s.key,
      title: s.title,
      // Bilinmeyen (kaldırılmış) widget'lar listelenmez; ilk kayıtta temizlenir.
      items: config.layout[s.key].filter((r) => registry[r.id]).map((r) => item(r.id)),
    })),
    {
      key: UNUSED,
      title: t("Kullanılmayan"),
      items: Object.keys(registry)
        .filter((id) => !used.has(id))
        .map(item),
      empty: t("Kapatmak için buraya sürükle"),
    },
  ];

  const save = (next: Record<string, string[]>) =>
    updateConfig((c) => ({
      ...c,
      layout: {
        left: next.left.map((id) => ({ id })),
        center: next.center.map((id) => ({ id })),
        right: next.right.map((id) => ({ id })),
      },
    }));

  /** Katalogdan ekle: widget'ın varsayılan bölümünün sonuna. */
  const add = (id: string) => {
    const section = registry[id].defaultSection ?? "right";
    updateConfig((c) => ({
      ...c,
      layout: { ...c.layout, [section]: [...c.layout[section], { id }] },
    }));
  };

  // Katalog: kategoriye göre gruplu (8.1); boş kategori gösterilmez.
  const groups = (Object.keys(CATEGORIES) as WidgetCategory[])
    .map((cat) => [cat, Object.values(registry).filter((w) => w.category === cat)] as const)
    .filter(([, defs]) => defs.length > 0);

  // Dock'taki widget'ların kendi ayarları (ör. hangi sistem düğmeleri).
  const configurable = Object.values(registry).filter((w) => w.Settings && used.has(w.id));
  const setWidgetConfig = (id: string, next: unknown) =>
    updateConfig((c) => ({ ...c, widgets: { ...c.widgets, [id]: next } }));

  /** Sıralı listedeki "Görünüm" düğmesi: aracın panelini açıp görünür yapar. */
  const showLook = (id: string) => {
    setOpenLook(id);
    requestAnimationFrame(() =>
      document
        .getElementById(`look-${id}`)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
    );
  };

  // Görünüm paneli yalnızca dock'taki araçlar için, dock'taki sırayla.
  const looked = SECTIONS.flatMap((s) => config.layout[s.key].map((r) => r.id)).filter(
    (id, i, all) => registry[id] && all.indexOf(id) === i,
  );

  /** × düğmesi: sürüklemeden kapatma. */
  const remove = (id: string) =>
    save(
      Object.fromEntries(
        lists.map((l) => [l.key, l.items.map((i) => i.id).filter((x) => x !== id)]),
      ),
    );

  return (
    <Section
      title={t("Widget'lar")}
      intro={t(
        "Sürükleyerek sırala ya da bölümler arasında taşı. Kapatmak için “Kullanılmayan”a sürükle.",
      )}
    >
      <SortableLists
        lists={lists}
        onChange={save}
        renderActions={(it, listKey) =>
          listKey !== UNUSED && (
            <>
              <button
                type="button"
                className={lookStyles.lookButton}
                aria-label={t("{label} görünümü", { label: it.label })}
                title={t("Görünüm")}
                onClick={() => showLook(it.id)}
              >
                {t("Görünüm")}
              </button>
              <button
                type="button"
                className={styles.itemAction}
                aria-label={t("{label} kapat", { label: it.label })}
                title={t("Kapat")}
                onClick={() => remove(it.id)}
              >
                ×
              </button>
            </>
          )
        }
      />

      {looked.length > 0 && <h3 className={styles.subTitle}>{t("Araç görünümü")}</h3>}
      <div className={lookStyles.list}>
        {looked.map((id) => (
          <WidgetLookPanel
            key={id}
            id={id}
            config={config}
            open={openLook === id}
            onToggle={() => setOpenLook(openLook === id ? null : id)}
          />
        ))}
      </div>

      {configurable.length > 0 && <h3 className={styles.subTitle}>{t("Widget ayarları")}</h3>}
      {configurable.map(({ id, name, Settings, defaultConfig }) => (
        <div key={id} className={styles.listBox}>
          <h4 className={styles.listTitle}>{name}</h4>
          {Settings && (
            <Settings
              config={config.widgets[id] ?? defaultConfig}
              onChange={(next) => setWidgetConfig(id, next)}
            />
          )}
        </div>
      ))}

      <h3 className={styles.subTitle}>{t("Widget ekle")}</h3>
      {groups.map(([cat, defs]) => (
        <div key={cat} className={styles.listBox}>
          <h4 className={styles.listTitle}>{CATEGORIES[cat]}</h4>
          <Card>
            {defs.map((w) => (
              <Row key={w.id} label={w.name} hint={w.description}>
                {used.has(w.id) ? (
                  <span className={styles.inUse}>{t("Dock'ta")}</span>
                ) : (
                  <button type="button" className={styles.button} onClick={() => add(w.id)}>
                    {t("Ekle")}
                  </button>
                )}
              </Row>
            ))}
          </Card>
        </div>
      ))}
    </Section>
  );
}
