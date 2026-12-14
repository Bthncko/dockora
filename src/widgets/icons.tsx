import type { ReactNode } from "react";

// Dock genelinde kullanılan çizgi ikonlar: hepsi 24×24 ızgarada, çizgi 1.6 (7.3), currentColor.
// Eksik ikon gerekirse tek set: Lucide (ISC). Şimdilik hepsi elle çizildi.

type IconProps = { size?: number; className?: string };

function Svg({ size = 18, className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

// --- müzik ---------------------------------------------------------------------

/** Karıştır: kesişen iki ok. */
export const ShuffleIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 7h3.5c2 0 3 1 4.3 3l.4.6M4 17h3.5c2 0 3-1 4.3-3l2.4-3.6c1.3-2 2.3-3 4.3-3H20" />
    <path d="M14.2 14.6l.3.4c1.3 2 2.3 3 4.3 3H20" />
    <path d="M17.5 4.5 20 7l-2.5 2.5M17.5 14.5 20 17l-2.5 2.5" />
  </Svg>
);

/** Tekrarla; `one` iken ortada "1" (tek şarkı). */
export const RepeatIcon = ({ one, ...p }: IconProps & { one?: boolean }) => (
  <Svg {...p}>
    <path d="M17 3.5 19.5 6 17 8.5" />
    <path d="M4.5 11V9.5A3.5 3.5 0 0 1 8 6h11.5" />
    <path d="M7 20.5 4.5 18 7 15.5" />
    <path d="M19.5 13v1.5A3.5 3.5 0 0 1 16 18H4.5" />
    {one && <path d="M10.6 10.4 12.4 9.2v5.6" strokeWidth={1.8} />}
  </Svg>
);

/** Kapaksız şarkı. */
export const MusicIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 18V6l10-2v12" />
    <circle cx="6.5" cy="18" r="2.5" />
    <circle cx="16.5" cy="16" r="2.5" />
  </Svg>
);

export const PlayIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 5.5v13l10-6.5z" fill="currentColor" stroke="none" />
  </Svg>
);
export const PauseIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="7" y="5.5" width="3.4" height="13" rx="1" fill="currentColor" stroke="none" />
    <rect x="13.6" y="5.5" width="3.4" height="13" rx="1" fill="currentColor" stroke="none" />
  </Svg>
);
export const NextIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 6.5v11l8-5.5z" fill="currentColor" stroke="none" />
    <path d="M17 6.5v11" strokeWidth={2.2} />
  </Svg>
);
export const PrevIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M18 6.5v11l-8-5.5z" fill="currentColor" stroke="none" />
    <path d="M7 6.5v11" strokeWidth={2.2} />
  </Svg>
);

/** Beğen; `filled` iken dolu kalp. */
export const HeartIcon = ({ filled, ...p }: IconProps & { filled?: boolean }) => (
  <Svg {...p}>
    <path
      d="M12 19.5s-7-4.3-7-9.6A3.9 3.9 0 0 1 12 7.6a3.9 3.9 0 0 1 7 2.3c0 5.3-7 9.6-7 9.6z"
      fill={filled ? "currentColor" : "none"}
    />
  </Svg>
);

/** AI: dört köşeli parıltı. */
export const SparkleIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3.5c.6 4.3 2.2 5.9 6.5 6.5-4.3.6-5.9 2.2-6.5 6.5-.6-4.3-2.2-5.9-6.5-6.5 4.3-.6 5.9-2.2 6.5-6.5z" />
    <path d="M18.5 15.5c.25 1.7.8 2.25 2.5 2.5-1.7.25-2.25.8-2.5 2.5-.25-1.7-.8-2.25-2.5-2.5 1.7-.25 2.25-.8 2.5-2.5z" />
  </Svg>
);

export const PlusIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 5.5v13M5.5 12h13" />
  </Svg>
);

/** Sıranın başına al: üstte çizgi, yukarı ok. */
export const PlayNextIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 5h12" />
    <path d="M12 19.5V9.5M8 13l4-4 4 4" />
  </Svg>
);

/** Çalma listesi: satırlar + nota. */
export const PlaylistIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 6.5h11M4 11h11M4 15.5h6" />
    <path d="M16.5 19.5v-6.8l3.5-.9" />
    <circle cx="15" cy="19.5" r="1.6" />
  </Svg>
);

/** Spotify cihazı: hoparlör kutusu. */
export const SpeakerBoxIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="6" y="3" width="12" height="18" rx="2.5" />
    <circle cx="12" cy="14.5" r="3" />
    <path d="M12 7.2h.01" strokeWidth={2.2} />
  </Svg>
);

// --- ses -------------------------------------------------------------------------

export function SpeakerIcon({ level, muted, ...p }: IconProps & { level: number; muted: boolean }) {
  return (
    <Svg {...p}>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke="none" />
      {muted ? (
        <path d="M16 9.5l5 5M21 9.5l-5 5" />
      ) : (
        <>
          {level > 0 && <path d="M15.5 9.2a4 4 0 0 1 0 5.6" />}
          {level > 50 && <path d="M18.2 6.6a7.6 7.6 0 0 1 0 10.8" />}
        </>
      )}
    </Svg>
  );
}

// --- pil -------------------------------------------------------------------------

export function BatteryIcon({ percent, ...p }: IconProps & { percent: number }) {
  const width = Math.max(1, Math.round((Math.min(percent, 100) / 100) * 13));
  return (
    <Svg {...p} size={p.size ?? 20}>
      <rect x="2.5" y="7" width="17" height="10" rx="2.5" />
      <path d="M21.5 10.5v3" strokeWidth={2.2} />
      <rect x="4.5" y="9" width={width} height="6" rx="1" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export const BoltIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M13 3L5.5 13.5H11L10 21l7.5-10.5H12z" fill="currentColor" stroke="none" />
  </Svg>
);

// --- genel -----------------------------------------------------------------------

export const ChevronIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9.5 6.5l5.5 5.5-5.5 5.5" />
  </Svg>
);

export const ChevronLeftIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M14.5 6.5L9 12l5.5 5.5" />
  </Svg>
);

export const CloseIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
  </Svg>
);

/** Enerji tasarrufu. */
export const LeafIcon = (p: IconProps) => (
  <Svg {...p}>
    <path
      d="M5 19c0-8 5-13 15-14-.5 9.5-6 14.5-13 14.5M5 19c2.5-4 5.5-6.5 9-8"
      fill="currentColor"
      fillOpacity={0.9}
    />
  </Svg>
);

/** Parlaklık: güneş. */
export const SunIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
  </Svg>
);

/** Ekran (yenileme hızı). */
export const MonitorIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="4" width="18" height="12.5" rx="2" />
    <path d="M9 20.5h6M12 16.5v4" />
  </Svg>
);

/** Süre (ekranı kapat / uyku). */
export const MoonIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" />
  </Svg>
);

/** Zamanlayıcı: kronometre. */
export const TimerIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="13.5" r="7.5" />
    <path d="M12 9.5v4l2.5 1.5M10 2.5h4M12 2.5V6" />
  </Svg>
);

/** Geri dönüşüm kutusu. */
export const TrashIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 6.5h16M9.5 6.5V4.5h5v2M6 6.5l1 13a1.5 1.5 0 0 0 1.5 1.4h7a1.5 1.5 0 0 0 1.5-1.4l1-13" />
    <path d="M10 10.5v6.5M14 10.5v6.5" />
  </Svg>
);

/** Dünya saati / internet: küre; `off` iken çapraz çizgi. */
export const GlobeIcon = ({ off, ...p }: IconProps & { off?: boolean }) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" />
    {off && <path d="M4 4l16 16" />}
  </Svg>
);

/** Takvim: sıradaki etkinlik. */
export const CalendarIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
  </Svg>
);

// --- Wi-Fi / Bluetooth / pil panelleri ---------------------------------------------

export const LockIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="5.5" y="10.5" width="13" height="9.5" rx="2" />
    <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
  </Svg>
);

export const RefreshIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
    <path d="M19.5 4.5v4h-4" />
  </Svg>
);

/** Klavye / fare gibi giriş aygıtları. */
export const KeyboardIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="6.5" width="18" height="11" rx="2" />
    <path d="M7 10h.01M10.5 10h.01M14 10h.01M17 10h.01M8 14h8" />
  </Svg>
);

/** Dokunmatik yüzey. */
export const TouchpadIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="4" y="4.5" width="16" height="15" rx="2.5" />
    <path d="M4 15h16M12 15v4.5" />
  </Svg>
);

export const PhoneIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="7" y="3" width="10" height="18" rx="2.5" />
    <path d="M11 18h2" />
  </Svg>
);

// --- ses aygıtları (8.5) ---------------------------------------------------------

/** Mikrofon; `muted` iken çapraz çizgi. */
export const MicIcon = ({ muted, ...p }: IconProps & { muted?: boolean }) => (
  <Svg {...p}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    {muted && <path d="M4 4l16 16" />}
  </Svg>
);

/** Kamera; `off` iken çapraz çizgi. */
export const CameraIcon = ({ off, ...p }: IconProps & { off?: boolean }) => (
  <Svg {...p}>
    <rect x="3" y="7" width="13" height="10" rx="2.5" />
    <path d="M16 11l5-3v8l-5-3" />
    {off && <path d="M4 4l16 16" />}
  </Svg>
);

/** Fiş (şarj takıldı); `off` iken çapraz çizgi. */
export const PlugIcon = ({ off, ...p }: IconProps & { off?: boolean }) => (
  <Svg {...p}>
    <path d="M9 3v4M15 3v4M6.5 7h11v3.5a5.5 5.5 0 0 1-11 0V7zM12 16v5" />
    {off && <path d="M4 4l16 16" />}
  </Svg>
);

/** USB: üç dallı çatal; `off` iken çapraz çizgi. */
export const UsbIcon = ({ off, ...p }: IconProps & { off?: boolean }) => (
  <Svg {...p}>
    <path d="M12 4.5v13" />
    <path d="M10.6 5.8 12 3.4l1.4 2.4z" />
    <circle cx="12" cy="19.2" r="1.7" />
    <path d="M12 13 7.5 10.5V9M12 10.5l4.5-2.5V7" />
    <circle cx="7.5" cy="7.8" r="1.2" />
    <rect x="15.4" y="4.8" width="2.2" height="2.2" rx=".4" />
    {off && <path d="M4 4l16 16" />}
  </Svg>
);

/** Ekran görüntüsü: köşe işaretli çerçeve. */
export const ScreenshotIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
    <rect x="8.5" y="9" width="7" height="6" rx="1.2" />
  </Svg>
);

/** Kulaklık (çıkış aygıtı listesi). */
export const HeadphonesIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 15v-3a8 8 0 0 1 16 0v3" />
    <rect x="3.5" y="14" width="4" height="6.5" rx="1.5" />
    <rect x="16.5" y="14" width="4" height="6.5" rx="1.5" />
  </Svg>
);

export const CheckIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Svg>
);

// --- sistem düğmeleri (8.2) -----------------------------------------------------

export const BellIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z" />
    <path d="M10 20.5a2 2 0 0 0 4 0" />
  </Svg>
);

/** Hızlı ayarlar: iki kaydırıcı. */
export const QuickSettingsIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 8h8.5M17.5 8H20M4 16h2.5M11.5 16H20" />
    <circle cx="15" cy="8" r="2.5" />
    <circle cx="9" cy="16" r="2.5" />
  </Svg>
);

/** Görev görünümü: üst üste iki pencere. */
export const TaskViewIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="5" width="13.5" height="10.5" rx="2" />
    <path d="M20 8.5V17a2 2 0 0 1-2 2H7.5" />
  </Svg>
);

/** Tepsi taşma penceresi ("gizli simgeler"). */
export const ChevronUpIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 14.5l6-6 6 6" />
  </Svg>
);

export const SearchIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="10.5" cy="10.5" r="6" />
    <path d="m15 15 5 5" />
  </Svg>
);

export const ClipboardIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 4.5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-12a2 2 0 0 0-2-2h-2" />
    <rect x="9" y="3" width="6" height="3" rx="1" />
    <path d="M9 11h6M9 15h4" />
  </Svg>
);

/** Ekran alıntısı: makas. */
export const SnipIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="6" cy="7" r="2.5" />
    <circle cx="6" cy="17" r="2.5" />
    <path d="M8.2 8.3 19.5 17M8.2 15.7 19.5 7" />
  </Svg>
);

/** Masaüstünü göster: ekran. */
export const DesktopIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="4.5" width="18" height="12" rx="2" />
    <path d="M9 20h6M12 16.5V20" />
  </Svg>
);

// --- radyolar ------------------------------------------------------------------

export function WifiIcon({
  bars,
  off,
  disconnected = false,
  ...p
}: IconProps & { bars: number; off: boolean; disconnected?: boolean }) {
  // 0–5 çubuk → 3 yay. Görünmeyen yaylar soluk.
  const arcs = off || disconnected ? 0 : Math.ceil((Math.min(bars, 5) / 5) * 3);
  const dim = (i: number) => ({ opacity: arcs >= i ? 1 : 0.28 });
  return (
    <Svg {...p}>
      <path d="M2.5 9a14 14 0 0 1 19 0" style={dim(3)} />
      <path d="M5.8 12.4a9.3 9.3 0 0 1 12.4 0" style={dim(2)} />
      <path d="M9 15.7a4.6 4.6 0 0 1 6 0" style={dim(1)} />
      {/* Açık ama hiçbir ağa bağlı değil: nokta yerine sağ altta çarpı. */}
      {disconnected && !off ? (
        <path d="M15.5 16l5 5M20.5 16l-5 5" strokeWidth={2.2} />
      ) : (
        <circle cx="12" cy="19" r="1.3" fill="currentColor" stroke="none" />
      )}
      {off && <path d="M4 4l16 16" />}
    </Svg>
  );
}

/** Kullanıcıdan bir eylem bekleniyor. */
export const AlertIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.8v5M12 16.2h.01" />
  </Svg>
);

/** Kablolu bağlantı: ağ prizi (RJ45). */
export const EthernetIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 4h12a1.5 1.5 0 0 1 1.5 1.5V15H16v2.5h-2V20h-4v-2.5H8V15H4.5V5.5A1.5 1.5 0 0 1 6 4z" />
    <path d="M9 8v2.5M11 8v2.5M13 8v2.5M15 8v2.5" />
  </Svg>
);

export function BluetoothIcon({ off, ...p }: IconProps & { off: boolean }) {
  return (
    <Svg {...p}>
      <path d="M7 7.5l10 9-5 4.5v-18l5 4.5-10 9" />
      {off && <path d="M4 4l16 16" />}
    </Svg>
  );
}

// --- hava durumu ---------------------------------------------------------------

export type WeatherKind =
  "clear" | "partly" | "cloud" | "fog" | "drizzle" | "rain" | "snow" | "thunder";

const Sun = () => (
  <>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
  </>
);
const Moon = () => <path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z" />;
const CloudPath = ({ y = 0 }: { y?: number }) => (
  <path
    d="M7 18.5h10a4 4 0 0 0 .4-8A5.5 5.5 0 0 0 6.8 11 3.8 3.8 0 0 0 7 18.5z"
    transform={`translate(0 ${y})`}
  />
);

export function WeatherIcon({
  kind,
  night,
  ...p
}: IconProps & { kind: WeatherKind; night: boolean }) {
  switch (kind) {
    case "clear":
      return <Svg {...p}>{night ? <Moon /> : <Sun />}</Svg>;
    case "partly":
      return (
        <Svg {...p}>
          <g transform="translate(-3 -4) scale(0.75)">{night ? <Moon /> : <Sun />}</g>
          <CloudPath y={1} />
        </Svg>
      );
    case "cloud":
      return (
        <Svg {...p}>
          <CloudPath y={-1} />
        </Svg>
      );
    case "fog":
      return (
        <Svg {...p}>
          <path d="M4 9h16M3 13h18M5 17h14" />
        </Svg>
      );
    case "drizzle":
      return (
        <Svg {...p}>
          <CloudPath y={-4} />
          <path d="M9 18v1M13 18v1M17 18v1" />
        </Svg>
      );
    case "rain":
      return (
        <Svg {...p}>
          <CloudPath y={-4} />
          <path d="M8.5 17l-1 3M12.5 17l-1 3M16.5 17l-1 3" />
        </Svg>
      );
    case "snow":
      return (
        <Svg {...p}>
          <CloudPath y={-4} />
          <path d="M8 18.5h.01M12 20h.01M16 18.5h.01" strokeWidth={2.6} />
        </Svg>
      );
    case "thunder":
      return (
        <Svg {...p}>
          <CloudPath y={-4} />
          <path d="M12.5 15l-2 3.5h3l-2 3.5" />
        </Svg>
      );
  }
}
