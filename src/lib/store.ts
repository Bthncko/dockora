import { create } from "zustand";
import { listen } from "@tauri-apps/api/event";
import { commands, events, report, type Config, type FlyoutProfileState } from "./ipc";
import { withDockOverrides } from "./overlay";
import { withRetry } from "./retry";

// Uygulama durumu (bölüm 10). Config tek kaynaktan: Rust. Burada yalnızca son
// gelen kopya tutulur; değişiklikler `set_config` ile Rust'a gider ve
// `config://changed` ile tüm pencerelere geri döner.
//
// Ayarlar penceresi dışındaki pencereler etkin profilin dock bindirmesini (PLAN-DOCK D5)
// `config` üstüne bindirilmiş görür; `base` her zaman kaydedilen ayardır ve `updateConfig`
// ondan hesaplar (bindirme asla geri yazılmaz).

type ConfigState = {
  config: Config | undefined;
  base: Config | undefined;
  dock: FlyoutProfileState["dock"];
};

export const useConfigStore = create<ConfigState>(() => ({
  config: undefined,
  base: undefined,
  dock: null,
}));

let raw = false;

function setBase(base: Config) {
  const { dock } = useConfigStore.getState();
  useConfigStore.setState({ base, config: raw ? base : withDockOverrides(base, dock) });
}

let started = false;
/** Bu pencerenin henüz Rust'a ulaşmamış bir değişikliği var mı. */
let writeTimer: number | undefined;
let writesInFlight = 0;

/** Bir kez çağrılır: ilk config'i al, sonra değişiklikleri dinle. */
export function startConfigSync(options: { raw?: boolean } = {}) {
  if (started) return;
  started = true;
  raw = options.raw ?? false;
  let gotEvent = false;
  listen<Config>(events.config, (e) => {
    gotEvent = true;
    // Kendi bekleyen yazımız varken gelen ara değerler (ör. kaydırıcı
    // sürüklenirken) yerel durumu geri itmesin; son yazım zaten gelecek.
    if (writeTimer !== undefined || writesInFlight > 0) return;
    setBase(e.payload);
  });
  if (!raw) {
    const setDock = (dock: FlyoutProfileState["dock"]) => {
      const { base } = useConfigStore.getState();
      useConfigStore.setState({ dock, config: base ? withDockOverrides(base, dock) : base });
    };
    listen<FlyoutProfileState>(events.flyoutProfile, (e) => setDock(e.payload.dock));
    withRetry(commands.flyoutProfileState)
      .then((state) => setDock(state.dock))
      .catch((e) => console.error("flyout_profile_state", e));
  }
  // Açılışta Rust durumu henüz kaydetmemiş olabilir (lib/retry.ts).
  withRetry(commands.getConfig)
    .then((config) => {
      if (!gotEvent) setBase(config);
    })
    .catch((e) => console.error("get_config", e));
}

export const useConfig = () => useConfigStore((s) => s.config);

/**
 * Config'i değiştir: bu pencerede hemen uygulanır, Rust'a `delayMs` sonra
 * yazılır (kaydırıcılar her harekette diske yazmasın). Her zaman en güncel
 * kopyadan hesaplanır.
 */
export function updateConfig(change: (c: Config) => Config, delayMs = 0) {
  const current = useConfigStore.getState().base;
  if (!current) return;
  setBase(change(current));
  window.clearTimeout(writeTimer);
  writeTimer = window.setTimeout(() => {
    writeTimer = undefined;
    const latest = useConfigStore.getState().base;
    if (!latest) return;
    writesInFlight++;
    commands
      .setConfig(latest)
      .catch(report("set_config"))
      .finally(() => writesInFlight--);
  }, delayMs);
}
