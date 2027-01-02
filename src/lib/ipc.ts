import { invoke } from "@tauri-apps/api/core";

// Rust komutlarının tipli sarmalayıcıları. Komut ve olay adları
// src-tauri/src/commands.rs ve servis dosyalarıyla aynı.

// --- tipler -------------------------------------------------------------------

export type WidgetRef = { id: string };

export type PinnedApp = { id: string; name: string; exe?: string | null; aumid?: string | null };

export type AutostartState = { enabled: boolean; available: boolean };

export type ThemeMode = "dark" | "light" | "auto" | "schedule";

/** Bulanık duvar kâğıdı şeridi (7.2). Yoksa düz cam. */
export type Backdrop = { image: string; luma: number } | null;

/** Bildirim kartlarının köşesi / kenarı. */
export type NotifyAnchor =
  "topLeft" | "topCenter" | "topRight" | "bottomLeft" | "bottomCenter" | "bottomRight";

/** `x`/`y`: köşenin kenarlarından uzaklık (mantıksal piksel); ortada `x` yok sayılır. */
export type NotifyPosition = { anchor: NotifyAnchor; x: number; y: number };

export type FlyoutMonitor = "primary" | "cursor" | "focused";
export type FlyoutEasing = "spring" | "linear" | "sine" | "quad" | "cubic";
export type FlyoutMediaBackground = "none" | "coverGlow" | "risingGlow" | "blur";
export type FlyoutPreset = "apple" | "fluent" | "minimal" | "segmented" | "ring" | "vertical";
export type FlyoutFill = "white" | "accent" | "album" | "custom" | "gradient";
export type FlyoutEnter = "rise" | "side" | "grow" | "fade";

/** Kartların görünümü (`flyouts.style`). */
export type FlyoutStyle = {
  preset: FlyoutPreset;
  /** 0.8–1.4 */
  scale: number;
  /** 0–1: 1 = hazır stilin kendi yuvarlaklığı (tam hap), 0 = keskin köşe. */
  radius: number;
  /** 0.2–1: cam örtü yoğunluğu çarpanı. */
  glassOpacity: number;
  fill: FlyoutFill;
  /** "#rrggbb": özel / gradyan başlangıcı. */
  fillColor: string;
  /** "#rrggbb": gradyan bitişi. */
  fillColor2: string;
  showIcon: boolean;
  showValue: boolean;
  enter: FlyoutEnter;
  /** 0–1: yay esnekliği (yalnızca yaylı eğride). */
  bounce: number;
  holdOnHover: boolean;
  /** Kart penceresine eklenen özel CSS (en çok 8 KB; `@import` / `url(` içeren kurallar atılır). */
  customCss: string;
};

export type FlyoutLockKey = "caps" | "num" | "scroll" | "insert" | "touchpad";

/** Sistem olayı kartı türleri (`flyouts.system.<tür>`). */
export type FlyoutSysKind =
  "mic" | "camera" | "power" | "bluetooth" | "network" | "keyboardLayout" | "screenshot" | "usb";

export type FlyoutRuleKind = "fullscreen" | "presentation" | "time" | "apps";

/** Profilin koşulu: `start` / `end` "HH:MM" (gece yarısını aşabilir), `apps` exe adları. */
export type FlyoutRule = { kind: FlyoutRuleKind; start: string; end: string; apps: string[] };

/** Koşul sağlanınca `flyouts` üstüne binen kısmi ayar (`overrides`: yalnızca verilen alanlar). */
export type FlyoutProfile = {
  id: string;
  name: string;
  enabled: boolean;
  rule: FlyoutRule;
  overrides: Record<string, unknown>;
  /** Uygulanan temanın kimliği (yalnızca ayarlarda gösterilir). */
  themeId: string;
  /** Dock tarafı bindirmesi: `theme`, `layout`, `widgets`'ın kısmi kopyası. */
  dockOverrides: Record<string, unknown>;
};

/** Etkin profil (`null`: hiçbiri) ve onunla birleşmiş ayar; `profiles` temel ayardaki gibi. `dock`: etkin profilin dock bindirmesi. */
export type FlyoutProfileState = {
  active: string | null;
  flyouts: FlyoutsConfig;
  dock: Record<string, unknown> | null;
};

/** Kullanıcının kaydettiği tema; `data` sayfada doğrulanır (`windows/dock/themes.ts`). */
export type UserTheme = { id: string; name: string; data: unknown };

/** Dynamic Island kipi (`flyouts.island`). */
export type FlyoutIsland = {
  enabled: boolean;
  /** `pill`: boşta küçük hap görünür; `hidden`: olay gelene dek görünmez. */
  idle: "pill" | "hidden";
  /** `top`: ekranın üst ortası; `aboveDock`: alt orta, dock'un üstü. */
  position: "top" | "aboveDock";
  /** Boşta hapta çalan müziğin küçük kapağı ve dalgası. */
  idleMedia: boolean;
  /** Claude Code çalışırken hapta yengeç (canlı etkinlik). */
  liveClaude: boolean;
  /** Zamanlayıcı ve pomodoro hapta canlı etkinlik. */
  liveTimer: boolean;
  /** Kronometre hapta canlı etkinlik. */
  liveStopwatch: boolean;
  /** Mikrofon / kamera kullanılırken hapın kenarında turuncu / yeşil nokta. */
  livePrivacy: boolean;
  /** Ekran yakalanırken kırmızı nokta ve süre. */
  liveCapture: boolean;
  /** Şarj takılınca yeşil dolum animasyonu ve yüzde. */
  liveCharging: boolean;
  /** İndirilenler klasöründeki indirmeler: ilerleme, hız ve "İndirildi". */
  liveDownloads: boolean;
  /** Yaklaşan takvim etkinliği: geri sayım, "Şimdi" ve "Katıl" düğmesi. */
  liveCalendar: boolean;
  /** Sürükle-bırak rafı: adaya bırakılan dosyalar geçici rafta durur, geri sürüklenir. */
  liveShelf: boolean;
  /** Raf uygulama yeniden başlayınca da korunur (yalnızca dosya yolları saklanır). */
  shelfKeep: boolean;
  /** Pano geçmişi: son 20 pano öğesi bellekte tutulur, adada listelenir (varsayılan kapalı). */
  liveClipboard: boolean;
  /** Pano geçmişi diske de yazılsın (varsayılan kapalı). */
  clipboardKeep: boolean;
  /** Adayı pano listesine açan genel kısayol ("Ctrl+Shift+V"); boş = kapalı. */
  clipboardHotkey: string;
  /** Yağmur uyarısı: yağış 15–60 dk içinde başlayacaksa hapta bulut ve geri sayım. */
  liveRain: boolean;
  /** Canlı şarkı sözleri (LRCLIB, lrclib.net'e ağ isteği; varsayılan kapalı). */
  liveLyrics: boolean;
  /** Geri sayım toplantıdan kaç dakika önce başlasın. */
  calendarLeadMin: number;
  /** Pomodoro odak / mola süreleri (dakika). */
  pomodoroFocusMin: number;
  pomodoroBreakMin: number;
  /** Bildirimler nereye: `card` (bildirim kartları), `island` (adadan damla) ya da `both`. */
  notifyTarget: NotifyTarget;
  /** Oyun modu: tam ekranda ada gizliyken damlası yine de kısa görünen uygulamalar (AUMID). */
  gameNotifyApps: string[];
};

export type NotifyTarget = "card" | "island" | "both";

/** Ekran üstü kartlar (flyout). `placement`: alt kenarda `y` dock'un üstünden ölçülür. */
export type FlyoutsConfig = {
  enabled: boolean;
  placement: NotifyPosition;
  monitor: FlyoutMonitor;
  hideInFullscreen: boolean;
  /** Hız çarpanı; 0 = animasyonsuz. */
  animationSpeed: number;
  easing: FlyoutEasing;
  albumAccent: boolean;
  glass: boolean;
  style: FlyoutStyle;
  /** `apps`: oynatıcı kimlikleri (medya oturumunun `sourceApp`'i). */
  appFilter: { mode: "off" | "allow" | "block"; apps: string[] };
  media: {
    /** Bu kart için ayrı konum; yoksa genel `placement`. */
    placement?: NotifyPosition;
    enabled: boolean;
    durationMs: number;
    alwaysShow: boolean;
    compact: boolean;
    centerText: boolean;
    showPlayer: boolean;
    showRepeat: boolean;
    showShuffle: boolean;
    showSeekbar: boolean;
    background: FlyoutMediaBackground;
    /** Ses tuşları medya kartını açmasın. */
    excludeVolumeKeys: boolean;
    /** Bir oturum çalmaya başlayınca diğerlerini duraklat. */
    pauseOthers: boolean;
  };
  nextUp: { enabled: boolean; durationMs: number };
  lockKeys: {
    placement?: NotifyPosition;
    enabled: boolean;
    durationMs: number;
    caps: boolean;
    num: boolean;
    scroll: boolean;
    insert: boolean;
    touchpad: boolean;
    bold: boolean;
    animated: boolean;
  };
  volume: {
    placement?: NotifyPosition;
    enabled: boolean;
    durationMs: number;
    aboveMedia: boolean;
    mixer: boolean;
    highlightActive: boolean;
  };
  brightness: { placement?: NotifyPosition; enabled: boolean; durationMs: number };
  /** Sistem olayları: tür başına açma anahtarı; kartlar ortak süre / konum kullanır. */
  system: { placement?: NotifyPosition; durationMs: number } & Record<FlyoutSysKind, boolean>;
  island: FlyoutIsland;
  /** Koşula göre devreye giren ayar kümeleri; listedeki ilk eşleşen kazanır. */
  profiles: FlyoutProfile[];
};

/** Yalnızca "flyout" penceresine, `events.flyoutShow` ile. */
export type FlyoutShow =
  | { kind: "media"; trigger: "mediaKey" | "volumeKey" }
  | {
      kind: "nextUp";
      title: string;
      artist: string;
      album?: string;
      /** Kapak: MediaState.artwork ile aynı biçim (data URL). */
      art?: string;
      appId: string;
    }
  | { kind: "lockKey"; key: FlyoutLockKey; on: boolean }
  | { kind: "volume"; level: number; muted: boolean; device: string }
  | { kind: "brightness"; level: number }
  | {
      kind: "status";
      sys: FlyoutSysKind;
      /** Olumlu durum: mikrofon açık, şarj takılı, bağlandı, internet var... */
      on: boolean;
      title: string;
      detail?: string;
      /** 0–100: küçük seviye çubuğu. */
      level?: number;
      /** Küçük önizleme resmi (veri URL'si). */
      image?: string;
    };

/** Ses karıştırıcısı satırı (varsayılan çıkış aygıtındaki bir uygulama oturumu). */
export type AudioSession = {
  id: string;
  pid: number;
  name: string;
  /** data URL */
  icon: string | null;
  /** 0–100 */
  volume: number;
  muted: boolean;
  /** Şu an ses çıkarıyor. */
  active: boolean;
};

/** Medya oturumunun zaman çizelgesi (ms); oturum yoksa null. */
export type MediaTimeline = { positionMs: number; durationMs: number; playing: boolean } | null;

/** "smart": yalnızca bir pencere dock'un alanına girince gizlenir. */
export type AutoHide = "never" | "always" | "smart";

/** Dock genişliği: "full" | "content" (araçlar kadar, ortalı) | 40–100 (ekranın yüzdesi). */
export type DockWidth = "full" | "content" | number;
export type DockPreset = "strip" | "floating" | "island" | "minimal" | "macos";

/** `theme.dock`. Varsayılanlar bugünkü dock'tur ("strip"). Alan sınırları Rust'ta (config.rs) uygulanır. */
export type DockConfig = {
  preset: DockPreset;
  /** Çubuk yüksekliği (mantıksal px), 40–88. Ayrılan şerit = 4 + height + edgeGap. */
  height: number;
  /** Kenardan ayrık: pencere bölgesi yalnızca görünen şekli kapsar (dışı tıklamayı geçirir). */
  floating: boolean;
  /** Ekran kenarına uzaklık (px), 0–32. */
  edgeGap: number;
  width: DockWidth;
  /** Uygulama simgeleri (px), 28–64. */
  iconSize: number;
  /** Simgeler arası (px), 0–16. */
  iconGap: number;
  /** Büyütme çarpanı, 1.0–2.2; eski `widgets.apps.magnify` ile eşit tutulur. */
  magnify: number;
  /** İş alanından yer ayır (false: pencerelerin üstünde yüzer). */
  reserve: boolean;
  /** Köşe yuvarlaklığı (px); null = `theme.radius`. */
  radius: number | null;
  border: "none" | "hairline" | "glow";
  /** Gölge yoğunluğu, 0–1 (0.35 = bugünkü). */
  shadow: number;
  /** `transparent`: zemin, kenarlık ve gölge çizilmez (yalnızca araçlar). */
  background: "glass" | "solid" | "gradient" | "tinted" | "transparent";
  /** "#rrggbb": solid ve gradient (başlangıç). */
  bgColor: string;
  /** "#rrggbb": gradient (bitiş). */
  bgColor2: string;
  separators: boolean;
  /** Dock penceresine eklenen özel CSS (en çok 8 KB). */
  customCss: string;
};

/** Araç başına ortak görünüm; verilmeyen alan aracın kendi varsayılanıdır. */
export type WidgetLook = {
  showIcon?: boolean;
  showLabel?: boolean;
  /** "#rrggbb". */
  color?: string;
  size?: "s" | "m" | "l";
  pill?: boolean;
  compact?: boolean;
};

export type Config = {
  version: number;
  position: "top" | "bottom";
  hideWindowsTaskbar: boolean;
  /** Küçültülen pencere dock ikonuna girer / dock'tan açılınca çıkar. */
  minimizeToDock: boolean;
  /** Yeni sürüm çıkınca kendiliğinden indirip kur. */
  autoUpdate: boolean;
  /** Bildirimler dock tarzı kartlarla (Windows'un kutucukları kapanır). */
  ownNotifications: boolean;
  /** Bildirim kartlarının yeri; alt kenarda uzaklık dock'un üstünden ölçülür. */
  notifyPosition: NotifyPosition;
  /** Ekran üstü kartlar: medya, sıradaki şarkı, kilit tuşları, ses, parlaklık. */
  flyouts: FlyoutsConfig;
  /** Arayüz dili: "auto" Windows'un diline uyar. */
  language: "auto" | "tr" | "en" | "zh" | "ja" | "ru" | "ko" | "es" | "de";
  /** İlk açılış rehberi gösterildi ya da atlandı (false: rehber açılır). */
  onboarded: boolean;
  /** Otomatik gizlenme (8.10). */
  autoHide: AutoHide;
  theme: {
    /** "#rrggbb", "auto" (Windows vurgu rengi) ya da "wallpaper" (duvar kâğıdının baskın rengi). */
    accent: string;
    opacity: number;
    radius: number;
    glass: "wallpaper" | "flat";
    /** 0.85–1.25: dock ve paneller CSS zoom ile, ayrılan şerit Rust'ta. */
    scale: number;
    font: "inter" | "system";
    reduceMotion: "system" | "reduce" | "full";
    /** Renk takımı: koyu, açık, Windows'u izle, saate göre. */
    mode: ThemeMode;
    /** "schedule" kipinde açık temanın saatleri ("SS:DD"). */
    lightFrom: string;
    lightTo: string;
    /** Dock'un geometrisi ve görünümü (PLAN-DOCK.md). */
    dock: DockConfig;
  };
  layout: { left: WidgetRef[]; center: WidgetRef[]; right: WidgetRef[] };
  widgets: {
    apps: { pinned: PinnedApp[]; magnify: number; previews: boolean; previewDelayMs: number };
    weather: {
      lat: number;
      lon: number;
      city: string;
      unit: "C" | "F";
      /** Çubukta ek ayrıntı. */
      detail: ("humidity" | "wind")[];
    };
    /** `eventCount`: gösterilecek yaklaşan etkinlik sayısı (1–10). */
    calendar: { icsUrls: string[]; eventCount: number };
    clock: {
      showSeconds: boolean;
      showDate: boolean;
      /** "auto" = bölgeye göre. */
      hourCycle: "auto" | "12" | "24";
      dateFormat: "short" | "numeric" | "long";
    };
    system: { buttons: SystemButton[] };
    sysmon: { view: SysmonView; metrics: ("cpu" | "ram" | "net")[] };
    worldClock: { cities: WorldCity[] };
    battery: { showPercent: boolean; showTimeLeft: boolean };
    /** `moods`: yengeç duruma göre kılık değiştirir. */
    aiUsage: { moods: boolean };
    /** Araç başına ortak görünüm (anahtar: araç kimliği). */
    look: Record<string, WidgetLook>;
  } & Record<string, unknown>;
  /** Kullanıcının kaydettiği temalar (hazır olanlar sayfada). */
  themes: UserTheme[];
  /** En son uygulanan temanın kimliği; boş: hiçbiri. */
  activeTheme: string;
};

/** Sistem düğmeleri (8.2); her biri Windows'un kendi panelini açar. */
export type SystemButton =
  | "notifications"
  | "quickSettings"
  | "taskView"
  | "search"
  | "clipboard"
  | "snip"
  | "desktop"
  | "tray"
  | "nightLight"
  | "inputSwitch";

/** Dünya saati (8.8): IANA saat dilimi ("Europe/London"). */
export type WorldCity = { label: string; tz: string };

/** Zamanlayıcı (8.8). Çalışırken `endsAt` (Unix ms) dolu; geri sayım sayfada. */
export type TimerState = {
  total: number;
  remainingMs: number;
  endsAt: number | null;
  finished: boolean;
  /** `pomodoro`: odak / mola döngüsü (`phase`, `round`). */
  mode: "timer" | "pomodoro";
  phase: "focus" | "break";
  round: number;
  focusSecs: number;
  breakSecs: number;
  /** Her bitiş / evre geçişinde artar (ada "bitti" haberi). */
  alertSeq: number;
};

/** Kronometre (A1). Çalışırken `startedAt` (Unix ms) dolu; sayım sayfada. */
export type StopwatchState = { elapsedMs: number; startedAt: number | null };
export type RecycleState = { items: number; bytes: number };
export type KeyboardState = { short: string; name: string };

/** Pencere önizlemesi (8.3). */
export type PreviewOpen = { appId: string; seq: number };
export type SourceSize = { hwnd: number; width: number; height: number };
export type ThumbRect = { hwnd: number; x: number; y: number; width: number; height: number };
export type Rect = { x: number; y: number; width: number; height: number };

/** Sistem izleyici (8.4). Baytlar; `disks`/`processes` yalnızca panel açıkken dolu. */
export type SysmonView = "compact" | "bars" | "net";
export type SysState = {
  cpu: number;
  ramUsed: number;
  ramTotal: number;
  netDown: number;
  netUp: number;
  history: number[];
  disks: { root: string; used: number; total: number }[];
  processes: { name: string; cpu: number; memory: number }[];
} | null;

export type AppItem = {
  id: string; // gruplama anahtarı
  name: string;
  icon: string | null; // data URL
  pinned: boolean;
  windows: { hwnd: number; title: string }[];
  focused: boolean;
};

export type MediaState = {
  title: string;
  artist: string;
  /** Albüm adı; bilinmiyorsa boş. */
  album: string;
  artwork: string | null;
  playing: boolean;
  canPrev: boolean;
  canNext: boolean;
  sourceApp: string;
  /** Karıştırma; oynatıcı desteklemiyorsa null. */
  shuffle: boolean | null;
  /** Tekrar kipi; oynatıcı desteklemiyorsa null. */
  repeat: RepeatMode | null;
} | null;

export type RepeatMode = "off" | "list" | "track";

export type AudioDevice = { id: string; name: string; default: boolean };
export type AudioState = {
  volume: number;
  muted: boolean;
  device: string;
  /** Etkin çıkış aygıtları (8.5). */
  outputs: AudioDevice[];
  /** Varsayılan mikrofon. */
  mic: { name: string; volume: number; muted: boolean } | null;
} | null;

export type PowerState = {
  percent: number;
  plugged: boolean;
  charging: boolean;
  /** Enerji / pil tasarrufu açık. */
  saver: boolean;
  /** Pilde kalan süre (sn); prizde ya da bilinmiyorsa null. */
  secondsLeft: number | null;
  mode: PowerMode | null;
} | null;

export type RadioInfo = { on: boolean; disabled: boolean };
export type RadiosState = {
  wifi: RadioInfo | null;
  bluetooth: RadioInfo | null;
  ssid: string | null;
  signal: number | null;
  /** İnternet kablodan (Ethernet) geliyor. */
  ethernet: boolean;
  /** Wi-Fi bağlı ama internet için tarayıcıdan giriş gerekiyor. */
  actionRequired: boolean;
};

export type SpotifyStatus = {
  clientId: string;
  connected: boolean;
  /** Bağlı hesabın görünen adı. */
  account: string | null;
  /** Spotify panelinde kayıtlı olması gereken yönlendirme adresi. */
  redirectUri: string;
  /** Eski bağlantı: yeni özelliklerin (beğen, listeler) izinleri yok. */
  needsReconnect: boolean;
};

export type QueueItem = {
  uri: string;
  title: string;
  artist: string;
  image: string | null;
  durationMs: number;
  /** Spotify sırasındaki yeri (gizlenenler dahil). */
  position: number;
  /** Aynı şarkının sıradaki kaçıncı geçişi. */
  occurrence: number;
};

export type SpotifyQueue = {
  current: QueueItem | null;
  items: QueueItem[];
  /** Panelden kaldırılıp gizlenenler. */
  hidden: number;
};

export type SpotifyDevice = {
  id: string;
  name: string;
  /** "Computer", "Smartphone", "Speaker" ... */
  kind: string;
  active: boolean;
  volume: number | null;
  supportsVolume: boolean;
};

export type SpotifyPlayer = {
  uri: string | null;
  playing: boolean;
  progressMs: number;
  durationMs: number;
  /** Ölçüm anı (epoch ms). */
  at: number;
  device: SpotifyDevice | null;
  liked: boolean | null;
} | null;

export type SpotifyPlaylist = {
  uri: string;
  name: string;
  owner: string;
  image: string | null;
  total: number | null;
};

export type UpdateStatus =
  | { state: "idle" | "checking" | "upToDate" }
  | { state: "available"; version: string }
  | { state: "downloading"; version: string; percent: number }
  | { state: "installing"; version: string }
  | { state: "error"; message: string };

export type UpdateInfo = { current: string; status: UpdateStatus; store: boolean };

// --- olaylar ------------------------------------------------------------------

export const events = {
  config: "config://changed",
  apps: "apps://changed",
  media: "media://changed",
  audio: "audio://changed",
  power: "power://changed",
  radios: "radios://changed",
  backdrop: "backdrop://changed",
  /** Windows vurgu rengi değişti ("#rrggbb" | null). */
  accent: "accent://changed",
  /** Tam ekran uygulama açıldı (true) / kapandı (false). */
  fullscreen: "fullscreen://changed",
  /** Otomatik gizlenme: `true` = çubuk kenara kaysın (8.10). */
  autohide: "autohide://changed",
  /** Yalnızca popup penceresine: hangi panel çizilecek. */
  popupOpen: "popup://open",
  popupClosed: "popup://closed",
  /** Rust kapanma istiyor (odak kaybı, ikinci tıklama): animasyonla kapat. */
  popupClose: "popup://close",
  sysmon: "sysmon://changed",
  timer: "timer://changed",
  stopwatch: "stopwatch://changed",
  recycle: "recycle://changed",
  keyboard: "keyboard://changed",
  aiUsage: "ai-usage://changed",
  /** Claude Code çalışıyor mu (ada canlı etkinliği; ClaudeLive). */
  claudeLive: "claude-live://changed",
  /** Ada: mikrofon / kamera / ekran yakalama / şarj (IslandLive). */
  islandLive: "island-live://changed",
  /** Ada: İndirilenler klasörü (DownloadsLive). */
  downloads: "downloads://changed",
  /** Ada: sürükle-bırak rafı (ShelfState). */
  shelf: "shelf://changed",
  /** Ada: pano geçmişi (ClipboardState). */
  clipboard: "clipboard://changed",
  /** Pano kısayoluna basıldı: ada pano listesine açılır. */
  clipboardOpen: "clipboard://open",
  /** Yalnızca ada: imleç hapın üstünde mi (boolean; Rust yoklar). */
  islandHover: "island://hover",
  /** Yalnızca ada penceresine: bildirim damlası (IslandNotice). */
  islandNotice: "island://notice",
  /** Yalnızca bildirim penceresine: yeni kart (Notice) / kaldırılan bildirim (id). */
  notifyShow: "notify://show",
  notifyGone: "notify://gone",
  /** Bildirim kartlarının buzlu camı (NotifyBackdrop), kart olayından hemen önce. */
  notifyBackdrop: "notify://backdrop",
  /** Yalnızca "flyout" penceresine: gösterilecek kart (FlyoutShow). */
  flyoutShow: "flyout:show",
  /** Etkin profil ya da birleşmiş gösterge ayarı değişti (FlyoutProfileState). */
  flyoutProfile: "flyout://profile",
  /** Kendi tepsimizdeki simgeler (TrayState). */
  tray: "tray://changed",
  /** Yalnızca önizleme penceresine: hangi uygulamanın pencereleri (PreviewOpen). */
  previewOpen: "preview://open",
  previewClosed: "preview://closed",
  /** Önizlemesi açık uygulama (`null`: kapalı); dock isim balonunu gizler. */
  previewState: "preview://state",
  /** Açık ayarlar penceresi: bu bölüme geç. */
  settingsPage: "settings://page",
  /** Spotify bağlandı / bağlantı kesildi ya da düştü (SpotifyStatus). */
  spotify: "spotify://changed",
  /** Güncelleme durumu (UpdateInfo). */
  update: "update://status",
} as const;

/** `widgetId` "radios/wifi" gibi sayfa içerebilir (bir widget'ın birden çok paneli). */
export type PopupOpen = { widgetId: string; seq: number };

export type PowerMode = "efficiency" | "balanced" | "performance";
/** Pil panelindeki ayarlar; okunamayan alan `null`. Süreler saniye (0 = hiçbir zaman). */
export type BatterySettings = {
  brightness: number | null;
  refresh: { current: number; options: number[] } | null;
  screenOff: number | null;
  sleep: number | null;
  saverThreshold: number | null;
};
/** Uygulama bildirimi (kendi kartımız). */
export type Notice = {
  id: number;
  /** Gönderen uygulamanın AUMID'si (yerel kartlarda boş). */
  aumid: string;
  app: string;
  icon: string | null;
  title: string;
  body: string;
};
/** Ada bildirim damlası; `game`: ada tam ekranda gizliydi (oyun modu). */
export type IslandNotice = Notice & { game: boolean };
/** Ayarlardaki oyun modu seçim satırı: son bildirim gönderen uygulama. */
export type RecentApp = { aumid: string; name: string; icon: string | null };
/** Kartların arkasındaki ekranın bulanık görüntüsü; alan CSS pikseli, yığınla aynı köşeye yaslı. */
export type NotifyBackdrop = { image: string; luma: number; width: number; height: number };
export type TrayIcon = { id: string; tip: string; icon: string | null };
/** `active: false`: simgeler Windows'ta (kendi tepsimiz açılamadı). */
/** AI kullanımı (8.9): Claude hesabındaki limitler (`/usage` ile aynı). */
export type AiLimit = {
  label: string;
  /** 0–100. */
  percent: number;
  /** Sıfırlanma (epoch ms); pencere başlamadıysa null. */
  resetsAt: number | null;
  /** Claude'un kendi uyarı eşiği aşıldı. */
  warning: boolean;
};
export type AiUsage = {
  /** Hiç alınamadıysa null. */
  limits: {
    session: AiLimit | null;
    weekly: AiLimit | null;
    other: AiLimit[];
    fetchedAt: number;
  } | null;
  /** Son deneme başarısızsa nedeni (önceki değer gösterilmeye devam eder). */
  limitsError: string | null;
  /** Bu bilgisayardaki Claude Code kayıtları (son 7 gün); yoksa null. */
  activity: {
    /** Son 8 günün saatlik ağırlıkları: [saat başı (epoch ms), ağırlık]; yalnızca oran için. */
    hourly: [number, number][];
    /** share: son 7 günkü pay (%). */
    models: { name: string; share: number; requests: number }[];
    tokens: { input: number; output: number; cacheRead: number; cacheWrite: number };
    requests: number;
  } | null;
} | null;

/** Claude Code şu an çalışıyor mu; `project`: çalışılan klasörün adı. */
/** `done`: cevap az önce tamamlandı (kısa süre). `unseen`: biten iş henüz görülmedi. */
export type ClaudeLive = {
  working: boolean;
  done: boolean;
  /** Claude kullanıcıyı bekliyor; `away`: penceresi önde değil. */
  waiting: { kind: "permission" | "answer"; since: number; away: boolean } | null;
  unseen: boolean;
  project: string | null;
};

/** Bir izni (mikrofon, kamera, ekran yakalama) kullanan uygulama; `since`: Unix ms. */
export type LiveSource = { name: string; since: number };
/** Ada canlı durumu (A2); pil yoksa `battery` null. */
export type IslandLive = {
  mic: LiveSource | null;
  camera: LiveSource | null;
  capture: LiveSource | null;
  battery: { plugged: boolean; charging: boolean; percent: number } | null;
};

/** Sürmekte olan indirme; `name` boşsa ad henüz bilinmiyor, `total` yoksa ilerleme belirsiz. */
export type DownloadActive = {
  name: string;
  bytes: number;
  speed: number;
  total: number | null;
  paused: boolean;
};
export type DownloadFinished = { name: string; path: string; size: number; at: number };
/** Ada indirme durumu (A3); `seq` her bitişte artar. */
export type ShelfItem = { path: string; name: string; dir: boolean };
export type ShelfState = { items: ShelfItem[] };
/** Pano geçmişi öğesi: yalnızca önizleme (tam içerik Rust'ta kalır). */
export type ClipItem = {
  id: number;
  kind: "text" | "image" | "files";
  preview: string;
  thumb: string | null;
  count: number;
  at: number;
};
export type ClipboardState = { items: ClipItem[]; hotkeyFailed: boolean };

export type DownloadsLive = { active: DownloadActive[]; finished: DownloadFinished[]; seq: number };

export type TrayState = { active: boolean; icons: TrayIcon[] };
export type WifiNetwork = {
  ssid: string;
  bars: number;
  secured: boolean;
  enterprise: boolean;
  saved: boolean;
  connected: boolean;
};
export type BtDevice = {
  name: string;
  connected: boolean;
  kind: "audio" | "input" | "phone" | "other";
  id: string;
  /** Yalnızca düşük enerjili (LE) aygıt. */
  le: boolean;
};
/** `popup_ready` yanıtı: tıklanan widget'ın ortası, panelin sol kenarından (CSS px). */
export type PopupPlaced = {
  originX: number;
  /** Panelin arkasındaki ekranın bulanık görüntüsü (buzlu cam). */
  backdrop: string | null;
  /** O görüntünün ortalama parlaklığı (0–1). */
  luma: number | null;
} | null;

// --- komutlar -----------------------------------------------------------------

export const commands = {
  /** Büyütme sırasında görünür bölgeyi açar / bara daraltır (3.2). */
  setDockExpanded: (expanded: boolean) => invoke<void>("set_dock_expanded", { expanded }),
  /** Otomatik gizlenme (8.10): imleç dock penceresine girdi / çıktı. */
  /** "content" genişlik: çubuğun gerçek genişliği (ekran CSS pikseli, zoom'lu). */
  dockContentWidth: (px: number) => invoke<void>("dock_content_width", { px }),
  dockPointer: (inside: boolean) => invoke<void>("dock_pointer", { inside }),
  /** "Ekranda dene": kaydedilmemiş dock ayarı bir süre gerçek dock'ta (config.json yazılmaz). Süre (ms) döner. */
  dockTrial: (dock: DockConfig, layout: Config["layout"], widgets: Config["widgets"]) =>
    invoke<number>("dock_trial", { dock, layout, widgets }),
  dockTrialEnd: () => invoke<void>("dock_trial_end"),
  openSystemSettings: (
    page:
      | "wifi"
      | "wifi-sign-in"
      | "ethernet"
      | "bluetooth"
      | "sound"
      | "sound-mixer"
      | "battery"
      | "power"
      | "nightlight"
      | "spotify-dashboard",
  ) => invoke<void>("open_system_settings", { page }),
  /** Windows'un hızlı ayarlar paneli; "wifi" doğrudan ağ listesini açar. */
  openQuickSettings: (panel: "wifi" | "bluetooth" | "battery") =>
    invoke<void>("open_quick_settings", { panel }),

  /** Widget'ın panelini aç / kapat. `anchor`: widget'ın dock'taki yatay konumu (CSS px). */
  showPopup: (widgetId: string, anchor: { x: number; width: number }) =>
    invoke<void>("show_popup", { widgetId, anchor }),
  /** Popup sayfası paneli çizdi; boyut mantıksal piksel. */
  popupReady: (seq: number, width: number, height: number) =>
    invoke<PopupPlaced>("popup_ready", { seq, width, height }),
  /** Kapanış animasyonu bitti; `seq` verilirse yalnızca o açılış kapanır. */
  hidePopup: (seq?: number) => invoke<void>("hide_popup", { seq: seq ?? null }),

  /** ICS aboneliğini metin olarak indirir (CORS yüzünden Rust'ta). */
  fetchIcs: (url: string) => invoke<string>("fetch_ics", { url }),

  /** `page`: açılınca gösterilecek bölüm (ör. "weather"). */
  openSettings: (page?: string) => invoke<void>("open_settings", { page: page ?? null }),
  takeSettingsPage: () => invoke<string | null>("take_settings_page"),
  /** Dock'un boş yerine sağ tık: tepsi menüsü. */
  showDockMenu: () => invoke<void>("show_dock_menu"),
  getBackdrop: () => invoke<Backdrop>("get_backdrop"),
  getSystemAccent: () => invoke<string | null>("get_system_accent"),
  getAutostart: () => invoke<AutostartState>("get_autostart"),
  setAutostart: (enabled: boolean) => invoke<AutostartState>("set_autostart", { enabled }),
  /** Bildirim sesi: kendi seslerimizden biri, "windows" ya da "custom" (Windows'tan seçilmiş başka ses). */
  getNotificationSound: () => invoke<string>("get_notification_sound"),
  setNotificationSound: (id: string) => invoke<void>("set_notification_sound", { id }),
  /** Bir kez çal; hemen döner. */
  previewNotificationSound: (id: string) => invoke<void>("preview_notification_sound", { id }),

  getConfig: () => invoke<Config>("get_config"),
  setConfig: (value: Config) => invoke<void>("set_config", { value }),

  getApps: () => invoke<AppItem[]>("get_apps"),
  activateApp: (id: string) => invoke<void>("activate_app", { id }),
  launchApp: (id: string) => invoke<void>("launch_app", { id }),
  closeWindow: (hwnd: number) => invoke<void>("close_window", { hwnd }),
  pinApp: (id: string) => invoke<void>("pin_app", { id }),
  unpinApp: (id: string) => invoke<void>("unpin_app", { id }),
  /** Dosyalar uygulama ikonuna bırakıldı (8.7). */
  openFilesWithApp: (id: string, paths: string[]) =>
    invoke<void>("open_files_with_app", { id, paths }),
  /** `.exe` / `.lnk` dock'a bırakıldı: sabitle. */
  pinPath: (path: string) => invoke<void>("pin_path", { path }),
  reorderPinned: (ids: string[]) => invoke<void>("reorder_pinned", { ids }),
  showAppMenu: (id: string) => invoke<void>("show_app_menu", { id }),
  /** İkonların dinlenme konumları (dock CSS pikseli): küçültme animasyonunun hedefi. */
  setAppIconRects: (rects: { id: string; x: number; y: number; size: number }[]) =>
    invoke<void>("set_app_icon_rects", { rects }),
  openStart: () => invoke<void>("open_start"),
  getSysmon: () => invoke<SysState>("get_sysmon"),
  /** Panel açık: her saniye, diskler ve süreçlerle. */
  sysmonDetail: (on: boolean) => invoke<void>("sysmon_detail", { on }),
  openTaskManager: () => invoke<void>("open_task_manager"),

  /** İmleç açık penceresi olan bir ikona girdi; `anchor`: ikonun dock'taki yeri (CSS px). */
  previewEnter: (appId: string, anchor: { x: number; width: number }) =>
    invoke<void>("preview_enter", { appId, anchor }),
  previewLeave: () => invoke<void>("preview_leave"),
  previewHover: (inside: boolean) => invoke<void>("preview_hover", { inside }),
  previewSizes: (seq: number, hwnds: number[]) =>
    invoke<SourceSize[]>("preview_sizes", { seq, hwnds }),
  /** Kartlar dizildi: pencereyi konumla, küçük resimleri yerleştir, göster. */
  previewLayout: (seq: number, width: number, height: number, thumbs: ThumbRect[], clip: Rect) =>
    invoke<void>("preview_layout", { seq, width, height, thumbs, clip }),
  hidePreview: () => invoke<void>("hide_preview"),
  activateWindow: (hwnd: number) => invoke<void>("activate_window", { hwnd }),
  systemShortcut: (action: SystemButton) => invoke<void>("system_shortcut", { action }),
  /** Tepsi taşma penceresi, düğmenin üstünde (8.6). */
  openTray: (anchor?: { x: number; width: number }) =>
    invoke<void>("open_tray", { anchor: anchor ?? null }),

  getMedia: () => invoke<MediaState>("get_media"),
  mediaToggle: () => invoke<void>("media_toggle"),
  mediaNext: () => invoke<void>("media_next"),
  mediaPrev: () => invoke<void>("media_prev"),
  mediaSetShuffle: (on: boolean) => invoke<void>("media_set_shuffle", { on }),
  mediaSetRepeat: (mode: RepeatMode) => invoke<void>("media_set_repeat", { mode }),

  spotifyStatus: () => invoke<SpotifyStatus>("spotify_status"),
  /** Tarayıcıda Spotify onayını bekler (en çok 3 dk). */
  spotifyConnect: (clientId: string) => invoke<SpotifyStatus>("spotify_connect", { clientId }),
  spotifyDisconnect: () => invoke<SpotifyStatus>("spotify_disconnect"),
  spotifyQueue: () => invoke<SpotifyQueue>("spotify_queue"),
  /** Sıradakilerdeki öğeyi doğrudan çal (`position`: Spotify sırasındaki yeri). */
  spotifyPlayItem: (position: number, uri: string) =>
    invoke<void>("spotify_play_item", { position, uri }),
  /** Listede gizle; çalmaya başlarsa hemen geçilir. */
  spotifyQueueRemove: (item: QueueItem) =>
    invoke<void>("spotify_queue_remove", {
      uri: item.uri,
      occurrence: item.occurrence,
      title: item.title,
    }),
  /** Sıranın başının istenen hâli (sürükle-bırak, "sıradaki yap"). */
  spotifyQueueReorder: (order: QueueItem[]) =>
    invoke<void>("spotify_queue_reorder", {
      order: order.map((i) => ({ position: i.position, uri: i.uri, title: i.title })),
    }),
  spotifyQueueReset: () => invoke<void>("spotify_queue_reset"),
  spotifyPlayer: () => invoke<SpotifyPlayer>("spotify_player"),
  spotifySetVolume: (percent: number) => invoke<number>("spotify_set_volume", { percent }),
  spotifyVolumeStep: (delta: number) => invoke<number>("spotify_volume_step", { delta }),
  spotifyToggleMute: (current: number) => invoke<number>("spotify_toggle_mute", { current }),
  spotifySeek: (positionMs: number) => invoke<void>("spotify_seek", { positionMs }),
  spotifyDevices: () => invoke<SpotifyDevice[]>("spotify_devices"),
  spotifyTransfer: (deviceId: string) => invoke<void>("spotify_transfer", { deviceId }),
  spotifySearch: (query: string) => invoke<QueueItem[]>("spotify_search", { query }),
  spotifyAddToQueue: (uri: string) => invoke<void>("spotify_add_to_queue", { uri }),
  spotifyPlayUri: (uri: string) => invoke<void>("spotify_play_uri", { uri }),
  spotifyPlayContext: (uri: string) => invoke<void>("spotify_play_context", { uri }),
  spotifySetLiked: (uri: string, liked: boolean) =>
    invoke<void>("spotify_set_liked", { uri, liked }),
  spotifyPlaylists: () => invoke<SpotifyPlaylist[]>("spotify_playlists"),

  getUpdateInfo: () => invoke<UpdateInfo>("get_update_info"),
  /** Sonuç `events.update` ile gelir; yeni sürüm varsa kurulur (uygulama yeniden açılır). */
  checkUpdate: () => invoke<void>("check_update"),

  getAudio: () => invoke<AudioState>("get_audio"),
  /** v: 0–1 */
  setVolume: (v: number) => invoke<void>("set_volume", { v }),
  setMute: (muted: boolean) => invoke<void>("set_mute", { muted }),
  setMicVolume: (v: number) => invoke<void>("set_mic_volume", { v }),
  setMicMute: (muted: boolean) => invoke<void>("set_mic_mute", { muted }),
  /** Belgelenmemiş API; hata verirse Windows ses ayarları açılmalı. */
  setDefaultOutput: (id: string) => invoke<void>("set_default_output", { id }),

  getPower: () => invoke<PowerState>("get_power"),

  getRadios: () => invoke<RadiosState>("get_radios"),
  setRadio: (kind: "wifi" | "bluetooth", on: boolean) => invoke<void>("set_radio", { kind, on }),
  setPowerMode: (mode: PowerMode) => invoke<void>("set_power_mode", { mode }),
  getBatterySettings: () => invoke<BatterySettings>("get_battery_settings"),
  setEnergySaver: (on: boolean) => invoke<void>("set_energy_saver", { on }),
  setBrightness: (percent: number) => invoke<void>("set_brightness", { percent }),
  setRefreshRate: (hz: number) => invoke<void>("set_refresh_rate", { hz }),
  setPowerTimeout: (kind: "screen" | "sleep", seconds: number) =>
    invoke<void>("set_power_timeout", { kind, seconds }),
  getTray: () => invoke<TrayState>("get_tray"),
  /** Eksik simgeleri Windows'tan tamamlar; sonuç `events.tray` ile gelir. */
  refreshTray: () => invoke<void>("refresh_tray"),
  timerGet: () => invoke<TimerState>("timer_get"),
  timerControl: (action: "start" | "pause" | "resume" | "reset" | "skip", seconds?: number) =>
    invoke<void>("timer_control", { action, seconds }),
  timerStartPomodoro: (focusMin: number, breakMin: number) =>
    invoke<void>("timer_start_pomodoro", { focusMin, breakMin }),
  timerAdd: (seconds: number) => invoke<void>("timer_add", { seconds }),
  stopwatchGet: () => invoke<StopwatchState>("stopwatch_get"),
  stopwatchControl: (action: "start" | "pause" | "reset") =>
    invoke<void>("stopwatch_control", { action }),
  getRecycle: () => invoke<RecycleState | null>("get_recycle"),
  openRecycleBin: () => invoke<void>("open_recycle_bin"),
  emptyRecycleBin: () => invoke<void>("empty_recycle_bin"),
  /** Dosyaları geri dönüşüm kutusuna gönder; döner: sıraya giren öğe sayısı. */
  recycleFiles: (paths: string[]) => invoke<number>("recycle_files", { paths }),
  getKeyboard: () => invoke<KeyboardState | null>("get_keyboard"),
  getAiUsage: () => invoke<AiUsage>("get_ai_usage"),
  /** Beklemeden yeniden oku; sonuç `events.aiUsage` ile gelir. */
  aiUsageRefresh: () => invoke<void>("ai_usage_refresh"),
  getClaudeLive: () => invoke<ClaudeLive>("get_claude_live"),
  /** "Bitti" işareti görüldü. */
  claudeLiveSeen: () => invoke<void>("claude_live_seen"),
  islandLiveGet: () => invoke<IslandLive>("island_live_get"),
  downloadsGet: () => invoke<DownloadsLive>("downloads_get"),
  downloadsOpen: (path: string) => invoke<void>("downloads_open", { path }),
  downloadsReveal: (path: string) => invoke<void>("downloads_reveal", { path }),
  shelfGet: () => invoke<ShelfState>("shelf_get"),
  shelfAdd: (paths: string[]) => invoke<ShelfState>("shelf_add", { paths }),
  shelfRemove: (path: string) => invoke<void>("shelf_remove", { path }),
  shelfClear: () => invoke<void>("shelf_clear"),
  shelfReveal: (path: string) => invoke<void>("shelf_reveal", { path }),
  shelfThumb: (path: string) => invoke<string | null>("shelf_thumb", { path }),
  /** Panoya CF_HDROP: verilmezse rafın tamamı. */
  shelfCopy: (paths?: string[]) => invoke<void>("shelf_copy", { paths: paths ?? null }),
  /** OLE sürükleme (fare bırakılana dek sürer): "copy" | "link" | "cancel". */
  shelfDrag: (paths: string[]) => invoke<string>("shelf_drag", { paths }),
  clipboardGet: () => invoke<ClipboardState>("clipboard_get"),
  /** Öğeyi panoya geri koyar ve listenin başına taşır. */
  clipboardRestore: (id: number) => invoke<void>("clipboard_restore", { id }),
  clipboardRemove: (id: number) => invoke<void>("clipboard_remove", { id }),
  clipboardClear: () => invoke<void>("clipboard_clear"),
  /** Toplantı bağlantısını (Meet / Zoom / Teams, yalnızca https) varsayılan tarayıcıda açar. */
  openMeetingLink: (url: string) => invoke<void>("open_meeting_link", { url }),
  getBrightness: () => invoke<number | null>("get_brightness"),
  notifyLayout: (width: number, height: number) => invoke<void>("notify_layout", { width, height }),
  notifyHovered: () => invoke<boolean>("notify_hovered"),
  /** Flyout penceresi: içerik boyutu (CSS px, tam pencere) ve kart türü; konumlar ve gösterir. 0 → gizle. */
  flyoutLayout: (width: number, height: number, kind: FlyoutShow["kind"]) =>
    invoke<Backdrop>("flyout_layout", { width, height, kind }),
  /** Kart sayfası dinleyicisini kaydetti (bekleyen kart varsa gönderilir). */
  flyoutReady: () => invoke<void>("flyout_ready"),
  flyoutHide: () => invoke<void>("flyout_hide"),
  /** İmleç kartın üzerinde: Rust tarafına bilgi (otomatik gizleme sayfada). */
  flyoutHold: (hold: boolean) => invoke<void>("flyout_hold", { hold }),
  /** Ada kipi: pencere boyu (çerçevenin CSS boyu, zoom öncesi). */
  flyoutIslandLayout: (width: number, height: number, zoom: number) =>
    invoke<void>("flyout_island_layout", { width, height, zoom }),
  /** Ada kipi: hapın evresi + hedef boyu (tıklanır bölge ve görünürlük). */
  flyoutIslandPhase: (
    phase: "hidden" | "idle" | "expanded",
    width: number,
    height: number,
    zoom: number,
  ) => invoke<void>("flyout_island_phase", { phase, width, height, zoom }),
  flyoutIslandOff: () => invoke<void>("flyout_island_off"),
  /** Etkin profil ve birleşmiş ayar (kartları çizen ve gösteren ayar bu). */
  flyoutProfileState: () => invoke<FlyoutProfileState>("flyout_profile_state"),
  /** "Ekranda dene": gerçek kart penceresinde örnek kart; tür kapalıysa false. Hiçbir şeyi değiştirmez. */
  flyoutTest: (kind: "volume" | "brightness" | "lockKey" | "media" | `status/${FlyoutSysKind}`) =>
    invoke<boolean>("flyout_test", { kind }),
  /** Varsayılan çıkış aygıtındaki uygulama oturumları (ses karıştırıcı). */
  audioSessions: () => invoke<AudioSession[]>("audio_sessions"),
  setSessionVolume: (id: string, volume: number) =>
    invoke<void>("set_session_volume", { id, volume }),
  setSessionMute: (id: string, muted: boolean) => invoke<void>("set_session_mute", { id, muted }),
  /** Geçerli medya oturumunun konumu / süresi. */
  mediaTimeline: () => invoke<MediaTimeline>("media_timeline"),
  /** Şarkının zaman damgalı sözü (LRC); yoksa null. Ayar kapalıysa Rust istek yapmaz. */
  lyricsGet: (title: string, artist: string, album: string, durationSecs: number) =>
    invoke<string | null>("lyrics_get", { title, artist, album, durationSecs }),
  mediaSeek: (positionMs: number) => invoke<void>("media_seek", { positionMs }),
  notifyActivate: (id: number) => invoke<void>("notify_activate", { id }),
  notifyRecentApps: () => invoke<RecentApp[]>("notify_recent_apps"),
  /** Oyun modu: tam ekranda gizli ada, damla için görünsün / yeniden gizlensin. */
  islandPeek: (on: boolean) => invoke<void>("island_peek", { on }),
  /** Ayarlar → "Dene": örnek kart; `silent` ise ses çalmaz. */
  notifyTest: (silent = false) => invoke<void>("notify_test", { silent }),
  trayClick: (id: string, button: "left" | "double" | "right") =>
    invoke<void>("tray_click", { id, button }),
  /** Tarama birkaç saniye sürer. */
  /** `fresh: false` önbellekteki listeyi anında verir; true yeni tarama bekler. */
  wifiScan: (fresh = true) => invoke<WifiNetwork[]>("wifi_scan", { fresh }),
  /** Şifre isteyen kayıtsız ağda `password` yoksa hata "password_required". */
  wifiConnect: (ssid: string, password?: string) =>
    invoke<void>("wifi_connect", { ssid, password: password ?? null }),
  /** Kurumsal (802.1X) ağ. Hata "cert_trust": sunucu sertifikasını Windows'ta onayla. */
  wifiConnectEnterprise: (ssid: string, username: string, password: string, auto: boolean) =>
    invoke<void>("wifi_connect_enterprise", { ssid, username, password, auto }),
  wifiDisconnect: () => invoke<void>("wifi_disconnect"),
  btDevices: () => invoke<BtDevice[]>("bt_devices"),
  /** Hata "use_settings" ise bu aygıt programla ayrılamaz: Windows ayarlarını aç. */
  btSetConnected: (id: string, le: boolean, connect: boolean) =>
    invoke<void>("bt_set_connected", { id, le, connect }),
};

/** Komut hatalarını yutmadan konsola yazar; widget ayakta kalır. */
export function report(label: string) {
  return (e: unknown) => console.error(label, e);
}
