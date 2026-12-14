import { useCallback, useEffect, useRef, useState } from "react";
import { commands, report, type Config, type DockConfig, type WidgetLook } from "../../lib/ipc";
import { updateConfig } from "../../lib/store";
import { DEFAULT_DOCK } from "../../lib/theme";
import { mergeLook } from "../../widgets/look";
import type { Shared } from "../dock/share";

/** Dock düzenleyicisinin düzenlediği parçalar: görünüm, yerleşim, araç görünümleri. */
export type DockDraft = {
  dock: DockConfig;
  layout: Config["layout"];
  look: Record<string, WidgetLook>;
  /** Araca özel seçenekler (`widgets[id]`); yalnızca düzenlenenler (saat saniyesi vb.). */
  opts: Record<string, unknown>;
};

export const draftOf = (c: Config): DockDraft => ({
  dock: { ...DEFAULT_DOCK, ...c.theme.dock },
  layout: c.layout,
  look: c.widgets.look ?? {},
  opts: {},
});

export const withDraft = (c: Config, d: DockDraft): Config => ({
  ...c,
  theme: { ...c.theme, dock: d.dock },
  layout: d.layout,
  widgets: { ...c.widgets, ...d.opts, look: d.look },
});

/** Bölüm başına id listelerinden `layout`. */
export const toLayout = (next: Record<string, string[]>): Config["layout"] => ({
  left: next.left.map((id) => ({ id })),
  center: next.center.map((id) => ({ id })),
  right: next.right.map((id) => ({ id })),
});

/** İçe aktarılanı taslağa uygular (dosyada olmayan parçalar olduğu gibi kalır). */
export function applyShared(d: DockDraft, s: Shared): DockDraft {
  return {
    dock: { ...d.dock, ...s.dock },
    layout: s.layout ? toLayout(s.layout) : d.layout,
    look: s.look ?? d.look,
    opts: d.opts,
  };
}

/** "Ekranda dene" süresi dolduktan sonra sayaç kapanır; Rust süreyi kendisi bildirir. */
export type Trial = { until: number } | null;

/**
 * Dock düzenleyicisinin durumu. İki kip:
 * - hemen kaydet (varsayılan): değişiklik config'e yazılır, dock'ta anında görünür (bugünkü davranış);
 * - taslak: değişiklik yalnızca burada durur; "Ekranda dene" 10 sn gerçek dock'a uygular
 *   (config.json yazılmaz), "Kaydet" kalıcı yapar, "Vazgeç" atar.
 * Taslak sayfadan çıkınca kaybolur.
 */
export function useDockEdit(live: Config) {
  const [draft, setDraft] = useState<DockDraft | null>(null);
  const [trial, setTrial] = useState<Trial>(null);
  const [now, setNow] = useState(() => Date.now());
  const trialOn = useRef(false);
  const config = draft ? withDraft(live, draft) : live;
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(draftOf(live));

  const change = useCallback(
    (fn: (d: DockDraft) => DockDraft, delayMs = 0) => {
      if (draft) setDraft((d) => (d ? fn(d) : d));
      else updateConfig((c) => withDraft(c, fn(draftOf(c))), delayMs);
    },
    [draft],
  );

  const stopTrial = useCallback(() => {
    if (!trialOn.current) return;
    trialOn.current = false;
    setTrial(null);
    commands.dockTrialEnd().catch(report("dock_trial_end"));
  }, []);

  const startDraft = () => setDraft(draftOf(live));
  /** İçe aktarma: taslak yoksa canlı ayardan açılır; değişiklik hep taslağa gider. */
  const importShared = (fn: (d: DockDraft) => DockDraft) => setDraft((d) => fn(d ?? draftOf(live)));
  const discard = () => {
    stopTrial();
    setDraft(null);
  };
  const save = () => {
    if (!draft) return;
    // set_config denemeyi kendisi bitirir.
    trialOn.current = false;
    setTrial(null);
    updateConfig((c) => withDraft(c, draft));
    setDraft(null);
  };
  const tryOnScreen = () => {
    if (!draft) return;
    commands
      .dockTrial(draft.dock, draft.layout, withDraft(live, draft).widgets)
      .then((ms) => {
        trialOn.current = true;
        setNow(Date.now());
        setTrial({ until: Date.now() + ms });
      })
      .catch(report("dock_trial"));
  };

  // Geri sayım; süre dolunca Rust zaten geri aldı.
  useEffect(() => {
    if (!trial) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= trial.until) {
        trialOn.current = false;
        setTrial(null);
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [trial]);

  // Sayfadan çıkınca deneme geri alınır.
  useEffect(() => stopTrial, [stopTrial]);

  const setLook = (id: string, ch: Partial<WidgetLook>, delay?: number) =>
    change((d) => ({ ...d, look: mergeLook(d.look, id, ch) }), delay);
  const resetLook = (id: string) =>
    change((d) => {
      const look = { ...d.look };
      delete look[id];
      return { ...d, look };
    });

  const setOptions = (id: string, next: unknown) =>
    change((d) => ({ ...d, opts: { ...d.opts, [id]: next } }));

  return {
    /** Etkin ayar: taslak varsa onunla birleşmiş. */
    config,
    drafting: !!draft,
    dirty,
    change,
    startDraft,
    importShared,
    discard,
    save,
    tryOnScreen,
    stopTrial,
    secondsLeft: trial ? Math.max(0, Math.ceil((trial.until - now) / 1000)) : null,
    setLook,
    resetLook,
    setOptions,
  };
}

export type DockEdit = ReturnType<typeof useDockEdit>;
