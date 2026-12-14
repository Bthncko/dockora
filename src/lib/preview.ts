import { createContext, useContext } from "react";
import {
  events,
  type AiUsage,
  type AppItem,
  type AudioState,
  type KeyboardState,
  type MediaState,
  type PowerState,
  type RadiosState,
  type RecycleState,
  type SysState,
  type TimerState,
} from "./ipc";

/**
 * Ayarlardaki dock önizlemesi (PLAN-DOCK D3): içindeki widget'lar gerçek bileşenlerdir ama
 * dünya örnektir. `useService` olaya / komuta bağlanmaz, buradaki örnek değeri döndürür;
 * komut gönderen widget parçaları (uygulamalar, hava, parlaklık, takvim) `usePreview()` ile
 * kendini koruyor. Tıklama / odak ayrıca `inert` ile kapalı.
 */
export const PreviewCtx = createContext(false);
export const usePreview = () => useContext(PreviewCtx);

const APP_NAMES = ["Dosyalar", "Tarayıcı", "Terminal", "Notlar", "Müzik"];

/** Örnek uygulamalar: simge yok (önizleme harf rozeti çizer). */
export const SAMPLE_APPS: AppItem[] = APP_NAMES.map((name, i) => ({
  id: `sample-${i}`,
  name,
  icon: null,
  pinned: i < 4,
  windows: i === 1 || i === 2 ? [{ hwnd: i, title: name }] : [],
  focused: i === 1,
}));

const MEDIA: NonNullable<MediaState> = {
  title: "Blinding Lights",
  artist: "The Weeknd",
  album: "After Hours",
  artwork: null,
  playing: true,
  canPrev: true,
  canNext: true,
  sourceApp: "Spotify.exe",
  shuffle: false,
  repeat: "off",
};

const AUDIO: NonNullable<AudioState> = {
  volume: 48,
  muted: false,
  device: "Speaker",
  outputs: [],
  mic: { name: "Microphone", volume: 70, muted: false },
};

const POWER: NonNullable<PowerState> = {
  percent: 72,
  plugged: false,
  charging: false,
  saver: false,
  secondsLeft: 5 * 3600 + 20 * 60,
  mode: "balanced",
};

const RADIOS: RadiosState = {
  wifi: { on: true, disabled: false },
  bluetooth: { on: true, disabled: false },
  ssid: "Home",
  signal: 3,
  ethernet: false,
  actionRequired: false,
};

const SYS: NonNullable<SysState> = {
  cpu: 34,
  ramUsed: 9.4e9,
  ramTotal: 16e9,
  netDown: 1.2e6,
  netUp: 2.4e5,
  history: [12, 18, 30, 22, 40, 34, 28, 36, 42, 34],
  disks: [],
  processes: [],
};

const TIMER: TimerState = {
  total: 300,
  remainingMs: 192_000,
  endsAt: null,
  finished: false,
  mode: "timer",
  phase: "focus",
  round: 0,
  focusSecs: 0,
  breakSecs: 0,
  alertSeq: 0,
};
const RECYCLE: RecycleState = { items: 3, bytes: 2.4e6 };
const KEYBOARD: KeyboardState = { short: "TR", name: "Türkçe" };

const AI: NonNullable<AiUsage> = {
  limits: {
    session: { label: "Session", percent: 38, resetsAt: null, warning: false },
    weekly: { label: "Weekly", percent: 62, resetsAt: null, warning: false },
    other: [],
    fetchedAt: 0,
  },
  limitsError: null,
  activity: null,
};

/** Servis olayı → örnek değer (widget'ların `useService`'i önizlemede bunu okur). */
export const SERVICE_SAMPLES: Record<string, unknown> = {
  [events.apps]: SAMPLE_APPS,
  [events.media]: MEDIA,
  [events.audio]: AUDIO,
  [events.power]: POWER,
  [events.radios]: RADIOS,
  [events.sysmon]: SYS,
  [events.timer]: TIMER,
  [events.recycle]: RECYCLE,
  [events.keyboard]: KEYBOARD,
  [events.aiUsage]: AI,
  [events.previewState]: null,
};

/** Örnek hava durumu (hava widget'ı önizlemede ağa çıkmaz). */
export const sampleWeather = () => ({
  temperature: 18,
  code: 2,
  isDay: true,
  humidity: 54,
  wind: 12,
  fetchedAt: Date.now(),
});

/** Örnek etkinlik: 25 dk sonra başlayan toplantı (sıradaki etkinlik widget'ı). */
export const sampleEvent = (now: number) => ({
  key: "sample",
  title: "Team sync",
  start: new Date(now + 25 * 60_000),
  end: new Date(now + 55 * 60_000),
  allDay: false,
  location: "",
  link: null,
  source: 0,
});
