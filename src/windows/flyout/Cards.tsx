import { useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  commands,
  report,
  type AudioSession,
  type FlyoutLockKey,
  type FlyoutShow,
  type FlyoutStyle,
  type FlyoutsConfig,
  type MediaTimeline,
  type RepeatMode,
} from "../../lib/ipc";
import { pct, t, tc } from "../../lib/i18n";
import { DormantCtx, useAudio, useEnv, useMedia } from "./env";
import { rgbCss, type Rgb } from "../../lib/color";
import {
  BatteryIcon,
  BluetoothIcon,
  CameraIcon,
  ChevronIcon,
  CloseIcon,
  GlobeIcon,
  KeyboardIcon,
  MicIcon,
  MusicIcon,
  PlugIcon,
  RepeatIcon,
  ScreenshotIcon,
  ShuffleIcon,
  SpeakerIcon,
  SunIcon,
  TouchpadIcon,
  UsbIcon,
} from "../../widgets/icons";
import { artAccent } from "./accent";
import { RingSlider, Slider } from "./Slider";
import styles from "./Flyout.module.css";

const KNOWN: Record<string, string> = {
  msedge: "Microsoft Edge",
  chrome: "Google Chrome",
  firefox: "Firefox",
  vlc: "VLC",
  zunemusic: "Medya Oynatıcı",
};

/** "SpotifyAB.SpotifyMusic_…!Spotify" / "chrome.exe" → okunur oynatıcı adı. */
function playerName(id: string): string {
  let n = id.includes("!") ? id.slice(id.lastIndexOf("!") + 1) : id;
  n =
    n
      .replace(/\.exe$/i, "")
      .split(/[\\/]/)
      .pop() ?? n;
  if (n.includes(".") && !id.includes("!")) n = n.split(".").pop() ?? n;
  const k = KNOWN[n.toLowerCase()];
  if (k) return k === "Medya Oynatıcı" ? t(k) : k;
  return n.charAt(0).toUpperCase() + n.slice(1);
}

const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Sürüklerken her harekette değil ~60 ms'de bir çağırır. */
function useThrottle<A extends unknown[]>(fn: (...a: A) => void, ms = 60) {
  const last = useRef(0);
  return (...a: A) => {
    const now = performance.now();
    if (now - last.current < ms) return;
    last.current = now;
    fn(...a);
  };
}

/**
 * Sürükleme bırakıldıktan `ms` sonrasına kadar açık kalan bayrak (sunucudan gelen
 * eski değer sürüklenen değerin üstüne yazılmasın). Yeni sürükleme önceki süreyi
 * iptal eder; kaldırılırken zamanlayıcı temizlenir.
 */
function useHold(ms: number) {
  const flag = useRef(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return {
    flag,
    hold() {
      window.clearTimeout(timer.current);
      flag.current = true;
    },
    release() {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => (flag.current = false), ms);
    },
  };
}

// --- ses satırı ------------------------------------------------------------------

type Vol = { level: number; muted: boolean; device: string };

/** Canlı ses durumu: başlangıç olayın değeri, sonra `audio` olayı. */
function useVolume(init: Vol): [Vol, (v: Vol) => void] {
  const [vol, setVol] = useState(init);
  const audio = useAudio();
  // Olay / ses durumu değişince değeri yeniden al (render sırasında türetme).
  const [seen, setSeen] = useState({ init, audio });
  if (
    seen.init.level !== init.level ||
    seen.init.muted !== init.muted ||
    seen.init.device !== init.device
  ) {
    setSeen({ ...seen, init });
    setVol({ level: init.level, muted: init.muted, device: init.device });
  } else if (seen.audio !== audio) {
    setSeen({ ...seen, audio });
    if (audio)
      setVol({ level: Math.round(audio.volume), muted: audio.muted, device: audio.device });
  }
  return [vol, setVol];
}

function VolumeRow({ init }: { init: Vol }) {
  const { cmd } = useEnv();
  const [vol, setVol] = useVolume(init);
  const send = useThrottle((v: number) => cmd.setVolume(v).catch(report("set_volume")));
  return (
    <div className={styles.volRow}>
      <button
        type="button"
        className={styles.iconBtn}
        aria-label={t("Sessiz")}
        aria-pressed={vol.muted}
        onClick={() => {
          setVol({ ...vol, muted: !vol.muted });
          cmd.setMute(!vol.muted).catch(report("set_mute"));
        }}
      >
        <SpeakerIcon level={vol.level} muted={vol.muted || vol.level === 0} size={18} />
      </button>
      <Slider
        label={t("Ses")}
        value={vol.muted ? 0 : vol.level / 100}
        onChange={(v) => {
          setVol({ ...vol, level: Math.round(v * 100), muted: false });
          send(v);
        }}
        onCommit={(v) => cmd.setVolume(v).catch(report("set_volume"))}
      />
      <span className={styles.pct}>{vol.muted ? t("Sessiz") : pct(vol.level)}</span>
    </div>
  );
}

// --- ses / parlaklık çubuğu (hazır stillere göre) ---------------------------------

type LevelProps = {
  st: FlyoutStyle;
  label: string;
  /** 0–1 */
  value: number;
  icon: ReactNode;
  text: string;
  onChange: (v: number) => void;
  onCommit: (v: number) => void;
  /** Simgeye basınca (ses: sessiz). */
  onIcon?: () => void;
  iconLabel?: string;
  iconTitle?: string;
  iconPressed?: boolean;
  /** Karıştırıcı düğmesi (yalnızca apple / fluent). */
  chevron?: { open: boolean; label: string; onToggle: () => void };
};

/** Seviye çubuğunun tek gövdesi: stil `st.preset`, simge / değer anahtarları `st`. */
function Level({
  st,
  label,
  value,
  icon,
  text,
  onChange,
  onCommit,
  onIcon,
  iconLabel,
  iconTitle,
  iconPressed,
  chevron,
}: LevelProps) {
  const { preset, showIcon, showValue } = st;
  const iconBtn = showIcon ? (
    onIcon ? (
      <button
        type="button"
        className={styles.iconBtn}
        aria-label={iconLabel}
        aria-pressed={iconPressed}
        title={iconTitle}
        onClick={onIcon}
      >
        {icon}
      </button>
    ) : (
      <span className={styles.iconBtn}>{icon}</span>
    )
  ) : null;
  const num = showValue ? <span className={styles.levelNum}>{text}</span> : null;
  const chev = chevron ? (
    <button
      type="button"
      className={styles.chevBtn}
      aria-expanded={chevron.open}
      aria-label={chevron.label}
      data-open={chevron.open || undefined}
      onClick={chevron.onToggle}
    >
      <ChevronIcon size={14} />
    </button>
  ) : null;

  if (preset === "ring") {
    return (
      <div className={styles.ringBox}>
        <RingSlider label={label} value={value} onChange={onChange} onCommit={onCommit}>
          {iconBtn}
        </RingSlider>
        {num}
      </div>
    );
  }

  if (preset === "fluent" || preset === "minimal" || preset === "segmented") {
    return (
      <div className={styles.rowLevel}>
        {iconBtn}
        <Slider
          label={label}
          value={value}
          onChange={onChange}
          onCommit={onCommit}
          thin={preset !== "segmented"}
          thumb={preset === "fluent"}
          line={preset === "minimal"}
          segments={preset === "segmented" ? 16 : undefined}
        />
        {num}
        {chev}
      </div>
    );
  }

  // apple / vertical: kalın çubuk, simge ve değer içinde.
  const vertical = preset === "vertical";
  const valueText = showValue ? <span className={styles.levelText}>{text}</span> : null;
  return (
    <div className={styles.levelRow}>
      <Slider
        label={label}
        value={value}
        onChange={onChange}
        onCommit={onCommit}
        vertical={vertical}
      >
        {vertical ? (
          <>
            {valueText}
            {showIcon && icon}
          </>
        ) : (
          <>
            {showIcon ? icon : <span />}
            <span className={styles.levelEnd}>
              {valueText}
              {chevron && (
                <span className={styles.chev} data-open={chevron.open || undefined}>
                  <ChevronIcon size={14} />
                </span>
              )}
            </span>
          </>
        )}
      </Slider>
      {/* Çubuğun üstündeki simgeler de düğme: sürüklemeyi başlatmasın diye ayrı katman. */}
      {onIcon && showIcon && (
        <button
          type="button"
          className={styles.muteHit}
          aria-label={iconLabel}
          aria-pressed={iconPressed}
          title={iconTitle}
          onClick={onIcon}
        />
      )}
      {chevron && (
        <button
          type="button"
          className={styles.chevHit}
          aria-expanded={chevron.open}
          aria-label={chevron.label}
          onClick={chevron.onToggle}
        />
      )}
    </div>
  );
}

/** Karıştırıcı yalnızca bu stillerde açılır. */
const MIXER_PRESETS: FlyoutStyle["preset"][] = ["apple", "fluent"];

// --- ses kartı (+ karıştırıcı) -------------------------------------------------

export function VolumeCard({
  cfg,
  init,
  st,
}: {
  cfg: FlyoutsConfig["volume"];
  init: Vol;
  st: FlyoutStyle;
}) {
  const { cmd } = useEnv();
  const [open, setOpen] = useState(false);
  const [vol, setVol] = useVolume(init);
  const send = useThrottle((v: number) => cmd.setVolume(v).catch(report("set_volume")));
  const silent = vol.muted || vol.level === 0;
  const mixer = cfg.mixer && MIXER_PRESETS.includes(st.preset);
  const iconSize = st.preset === "minimal" ? 16 : st.preset === "ring" ? 26 : 22;
  return (
    <div className={styles.levelCard} data-open={(mixer && open) || undefined}>
      <Level
        st={st}
        label={t("Ses")}
        value={vol.muted ? 0 : vol.level / 100}
        icon={<SpeakerIcon level={vol.level} muted={silent} size={iconSize} />}
        text={vol.muted ? t("Sessiz") : pct(vol.level)}
        onChange={(v) => {
          setVol({ ...vol, level: Math.round(v * 100), muted: false });
          send(v);
        }}
        onCommit={(v) => cmd.setVolume(v).catch(report("set_volume"))}
        onIcon={() => {
          setVol({ ...vol, muted: !vol.muted });
          cmd.setMute(!vol.muted).catch(report("set_mute"));
        }}
        iconLabel={t("Sessiz")}
        iconPressed={vol.muted}
        iconTitle={vol.device || undefined}
        chevron={
          mixer ? { open, label: t("Uygulama sesleri"), onToggle: () => setOpen(!open) } : undefined
        }
      />
      {mixer && open && <Mixer highlight={cfg.highlightActive} />}
    </div>
  );
}

function Mixer({ highlight }: { highlight: boolean }) {
  const { cmd } = useEnv();
  const [rows, setRows] = useState<AudioSession[] | null>(null);
  const { flag: editing, hold, release } = useHold(400);
  useEffect(() => {
    let alive = true;
    const load = () => {
      if (editing.current) return;
      commands
        .audioSessions()
        .then((r) => alive && !editing.current && setRows(r))
        .catch(report("audio_sessions"));
    };
    load();
    const id = window.setInterval(load, 1500);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [editing]);
  const patch = (id: string, p: Partial<AudioSession>) =>
    setRows((rs) => rs?.map((r) => (r.id === id ? { ...r, ...p } : r)) ?? rs);
  const send = useThrottle((id: string, v: number) =>
    cmd.setSessionVolume(id, v).catch(report("set_session_volume")),
  );
  if (!rows) return null;
  if (rows.length === 0) return <p className={styles.note}>{t("Ses çalan uygulama yok")}</p>;
  return (
    <div className={styles.mixer}>
      {rows.map((r) => (
        <div
          key={r.id}
          className={styles.session}
          data-active={(highlight && r.active) || undefined}
        >
          {r.icon ? (
            <img className={styles.appIcon} src={r.icon} alt="" draggable={false} />
          ) : (
            <span className={styles.appIcon} data-fallback>
              <MusicIcon size={12} />
            </span>
          )}
          <span className={styles.appName}>
            <span>{r.name}</span>
            {highlight && r.active && <i className={styles.dot} />}
          </span>
          <Slider
            thin
            label={r.name}
            value={r.muted ? 0 : r.volume / 100}
            onChange={(v) => {
              hold();
              patch(r.id, { volume: Math.round(v * 100), muted: false });
              send(r.id, Math.round(v * 100));
            }}
            onCommit={(v) => {
              commands
                .setSessionVolume(r.id, Math.round(v * 100))
                .catch(report("set_session_volume"));
              release();
            }}
          />
          <button
            type="button"
            className={styles.iconBtn}
            data-small
            aria-label={t("Sessiz")}
            aria-pressed={r.muted}
            onClick={() => {
              patch(r.id, { muted: !r.muted });
              cmd.setSessionMute(r.id, !r.muted).catch(report("set_session_mute"));
            }}
          >
            <SpeakerIcon level={r.volume} muted={r.muted} size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}

// --- parlaklık ---------------------------------------------------------------

export function BrightnessCard({ level, st }: { level: number; st: FlyoutStyle }) {
  const { cmd } = useEnv();
  const [v, setV] = useState(level);
  const [seen, setSeen] = useState(level);
  if (seen !== level) {
    setSeen(level);
    setV(level);
  }
  const send = useThrottle((p: number) => cmd.setBrightness(p).catch(report("set_brightness")));
  const iconSize = st.preset === "minimal" ? 16 : st.preset === "ring" ? 26 : 22;
  return (
    <div className={styles.levelCard}>
      <Level
        st={st}
        label={t("Parlaklık")}
        value={v / 100}
        icon={<SunIcon size={iconSize} />}
        text={pct(v)}
        onChange={(x) => {
          setV(Math.round(x * 100));
          send(Math.round(x * 100));
        }}
        onCommit={(x) => cmd.setBrightness(Math.round(x * 100)).catch(report("set_brightness"))}
      />
    </div>
  );
}

// --- kilit tuşları ---------------------------------------------------------------

function lockName(key: FlyoutLockKey) {
  switch (key) {
    case "caps":
      return "Caps Lock";
    case "num":
      return "Num Lock";
    case "scroll":
      return "Scroll Lock";
    case "insert":
      return "Insert";
    case "touchpad":
      return t("Dokunmatik yüzey");
  }
}

function lockState(key: FlyoutLockKey, on: boolean) {
  if (key === "insert") return on ? t("Üzerine yazma") : t("Ekleme");
  return on ? tc("anahtar", "Açık") : t("Kapalı");
}

/** Asma kilit: kapanınca halkası iner, açılınca kalkıp yana döner. */
function Padlock() {
  return (
    <svg
      className={styles.padlock}
      width={20}
      height={20}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      aria-hidden
    >
      <path className={styles.shackle} d="M8 11V7.8a4 4 0 0 1 8 0V11" />
      <rect x="5" y="10.5" width="14" height="10" rx="3" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Caps Lock: klavyedeki ok; açıkken dolu. */
function CapsGlyph({ on }: { on: boolean }) {
  return (
    <svg
      width={20}
      height={20}
      viewBox="0 0 24 24"
      fill={on ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 3.5 4.5 11.5h4v4h7v-4h4z" />
      <rect x="8.5" y="18.2" width="7" height="2.6" rx="0.8" />
    </svg>
  );
}

export function LockCard({
  cfg,
  st,
  lockKey,
  on,
  seq,
}: {
  cfg: FlyoutsConfig["lockKeys"];
  st: FlyoutStyle;
  lockKey: FlyoutLockKey;
  on: boolean;
  seq: number;
}) {
  return (
    <div className={styles.lock} data-bold={cfg.bold || undefined} data-on={on || undefined}>
      {st.showIcon && (
        <span
          key={cfg.animated ? seq : "static"}
          className={styles.lockBadge}
          data-on={on || undefined}
          data-animated={cfg.animated || undefined}
        >
          {lockKey === "caps" ? (
            <CapsGlyph on={on} />
          ) : lockKey === "insert" ? (
            <KeyboardIcon size={20} />
          ) : lockKey === "touchpad" ? (
            <TouchpadIcon size={20} />
          ) : (
            <Padlock />
          )}
        </span>
      )}
      <span className={styles.lockText}>{lockName(lockKey)}</span>
      {st.showValue && <span className={styles.lockState}>{lockState(lockKey, on)}</span>}
    </div>
  );
}

// --- sistem olayları ---------------------------------------------------------------

type StatusData = Extract<FlyoutShow, { kind: "status" }>;

/** Durum hapının simgesi; `on` / `off` hâlleri anlamlı olanlarda farklı çizilir. */
function StatusGlyph({ sys, on, level }: Pick<StatusData, "sys" | "on" | "level">) {
  const size = 20;
  switch (sys) {
    case "mic":
      return <MicIcon size={size} muted={!on} />;
    case "camera":
      return <CameraIcon size={size} off={!on} />;
    case "power":
      if (on) return <PlugIcon size={size} />;
      return level === undefined ? (
        <PlugIcon size={size} off />
      ) : (
        <BatteryIcon size={size} percent={level} />
      );
    case "bluetooth":
      return <BluetoothIcon size={size} off={!on} />;
    case "network":
      return <GlobeIcon size={size} off={!on} />;
    case "keyboardLayout":
      return <KeyboardIcon size={size} />;
    case "screenshot":
      return <ScreenshotIcon size={size} />;
    case "usb":
      return <UsbIcon size={size} off={!on} />;
  }
}

/** Durum hapı: simge + başlık + ayrıntı; isteğe bağlı küçük seviye çubuğu ve önizleme resmi. */
export function StatusCard({ data, st, seq }: { data: StatusData; st: FlyoutStyle; seq: number }) {
  const level = st.showValue ? data.level : undefined;
  return (
    <div className={styles.status} data-on={data.on || undefined}>
      {st.showIcon && (
        <span key={seq} className={styles.lockBadge} data-on={data.on || undefined} data-animated>
          <StatusGlyph sys={data.sys} on={data.on} level={data.level} />
        </span>
      )}
      <span className={styles.statusText}>
        <span className={styles.statusTitle}>{data.title}</span>
        {st.showValue && data.detail && <span className={styles.statusDetail}>{data.detail}</span>}
        {level !== undefined && (
          <span className={styles.statusLevel} role="presentation">
            <span style={{ width: `${Math.min(Math.max(level, 0), 100)}%` }} />
          </span>
        )}
      </span>
      {data.image && (
        <img className={styles.statusImage} src={data.image} alt="" draggable={false} />
      )}
    </div>
  );
}

// --- sıradaki -------------------------------------------------------------------

function Art({ src, size }: { src?: string | null; size: number }) {
  return src ? (
    <img
      className={styles.art}
      src={src}
      alt=""
      draggable={false}
      style={{ width: size, height: size }}
    />
  ) : (
    <span className={styles.art} data-fallback style={{ width: size, height: size }}>
      <MusicIcon size={size * 0.45} />
    </span>
  );
}

export function NextUpCard({
  title,
  artist,
  art,
}: {
  title: string;
  artist: string;
  art?: string;
}) {
  return (
    <div className={styles.nextUp}>
      <Art src={art} size={48} />
      <div className={styles.text}>
        <span className={styles.kicker}>{t("Sıradaki")}</span>
        <span className={styles.title}>{title}</span>
        <span className={styles.artist}>{artist}</span>
      </div>
    </div>
  );
}

/* Dolgun, köşeleri yuvarlak oynatma simgeleri (dock'takiler ince ve küçük). */
const GLYPH = {
  viewBox: "0 0 32 32",
  fill: "currentColor",
  stroke: "currentColor",
  strokeWidth: 2.4,
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

const PlayGlyph = () => (
  <svg {...GLYPH} width={32} height={32}>
    <path d="M10 6.5v19L25.5 16z" />
  </svg>
);
const PauseGlyph = () => (
  <svg {...GLYPH} width={32} height={32} stroke="none">
    <rect x="8" y="5.5" width="5.6" height="21" rx="1.8" />
    <rect x="18.4" y="5.5" width="5.6" height="21" rx="1.8" />
  </svg>
);
const NextGlyph = () => (
  <svg {...GLYPH} width={28} height={28}>
    <path d="M4.5 9.5v13L15 16zM17 9.5v13L27.5 16z" />
  </svg>
);
const PrevGlyph = () => (
  <svg {...GLYPH} width={28} height={28}>
    <path d="M27.5 9.5v13L17 16zM15 9.5v13L4.5 16z" />
  </svg>
);

// --- medya -------------------------------------------------------------------------

const NEXT_REPEAT: Record<RepeatMode, RepeatMode> = { off: "list", list: "track", track: "off" };

export function MediaCard({
  cfg,
  albumAccent,
  trigger,
  aboveMedia,
  onClose,
}: {
  cfg: FlyoutsConfig["media"];
  albumAccent: boolean;
  trigger: "mediaKey" | "volumeKey";
  aboveMedia: boolean;
  onClose: () => void;
}) {
  const { cmd } = useEnv();
  const media = useMedia() ?? null;
  const audio = useAudio();
  const [art, setArt] = useState<Rgb | null>(null);
  const artSrc = media?.artwork ?? null;
  useEffect(() => {
    let alive = true;
    artAccent(artSrc).then((c) => alive && setArt(c));
    return () => {
      alive = false;
    };
  }, [artSrc]);

  // Zaman çizelgesi: kart görünürken ~500 ms'de bir.
  const [tl, setTl] = useState<MediaTimeline>(null);
  const { flag: seeking, hold: holdSeek, release: releaseSeek } = useHold(600);
  // Hapta görünmeyen (bekleyen) kartta yoklama sürekli dönmez: yalnız bir kez okunur (çubuk
  // yeri hazır olsun), görününce hemen yenilenip sürer.
  const dormant = useContext(DormantCtx);
  useEffect(() => {
    if (!cfg.showSeekbar) return;
    let alive = true;
    const poll = () =>
      commands
        .mediaTimeline()
        .then((x) => alive && !seeking.current && setTl(x))
        .catch(report("media_timeline"));
    poll();
    const id = dormant ? 0 : window.setInterval(poll, 500);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [cfg.showSeekbar, seeking, dormant]);
  const [dragPos, setDragPos] = useState<number | null>(null);

  const compact = cfg.compact;
  const useArt = art && artSrc ? art : null;
  const style = {
    ...(albumAccent && useArt
      ? {
          "--accent": rgbCss(useArt),
          "--accent-soft": `rgb(${useArt.join(" ")} / 0.2)`,
          "--fill": `color-mix(in srgb, ${rgbCss(useArt)} 45%, white)`,
          "--fill-solid": `color-mix(in srgb, ${rgbCss(useArt)} 45%, white)`,
          "--on-fill": "#1c1c1e",
        }
      : null),
    "--glow": useArt ? rgbCss(useArt) : "var(--accent)",
  } as CSSProperties;

  const volRow =
    trigger === "volumeKey" && audio ? (
      <div className={styles.mediaVol}>
        <VolumeRow
          init={{
            level: Math.round(audio.volume),
            muted: audio.muted,
            device: audio.device,
          }}
        />
      </div>
    ) : null;

  const repeat = media?.repeat ?? null;
  const dur = tl?.durationMs ?? 0;
  const pos = dragPos ?? tl?.positionMs ?? 0;
  const bg = cfg.background;
  const artSize = compact ? 44 : 60;

  return (
    <div
      className={styles.media}
      data-compact={compact || undefined}
      data-center={cfg.centerText || undefined}
      style={style}
    >
      {bg === "blur" && artSrc && (
        <img className={styles.bgBlur} src={artSrc} alt="" draggable={false} />
      )}
      {bg === "coverGlow" && artSrc && (
        <img className={styles.bgCover} src={artSrc} alt="" draggable={false} />
      )}
      {bg === "risingGlow" && <div className={styles.bgRising} />}
      {cfg.alwaysShow && (
        <button type="button" className={styles.close} aria-label={t("Kapat")} onClick={onClose}>
          <CloseIcon size={10} />
        </button>
      )}
      <div className={styles.mediaBody}>
        {aboveMedia && volRow}
        <div className={styles.mediaTop}>
          <Art src={artSrc} size={artSize} />
          <div className={styles.text}>
            {cfg.showPlayer && !compact && media?.sourceApp && (
              <span className={styles.kicker}>{playerName(media.sourceApp)}</span>
            )}
            <span className={styles.title}>
              {media ? media.title || t("Bilinmeyen parça") : t("Çalan medya yok")}
            </span>
            {media && <span className={styles.artist}>{media.artist}</span>}
          </div>
        </div>
        {media && cfg.showSeekbar && tl && dur > 0 && (
          <div className={styles.seek}>
            <Slider
              thin
              label={t("Konum")}
              value={pos / dur}
              onChange={(v) => {
                holdSeek();
                setDragPos(v * dur);
              }}
              onCommit={(v) => {
                cmd.mediaSeek(Math.round(v * dur)).catch(report("media_seek"));
                setTl({ ...tl, positionMs: v * dur });
                setDragPos(null);
                releaseSeek();
              }}
            />
            <div className={styles.times}>
              <span>{fmt(pos)}</span>
              <span>-{fmt(dur - pos)}</span>
            </div>
          </div>
        )}
        {media && (
          <div className={styles.controls}>
            {cfg.showShuffle && !compact && media.shuffle !== null && (
              <button
                type="button"
                className={styles.ctl}
                data-small
                data-on={media.shuffle || undefined}
                aria-label={t("Karıştır")}
                aria-pressed={media.shuffle}
                onClick={() =>
                  cmd.mediaSetShuffle(!media.shuffle).catch(report("media_set_shuffle"))
                }
              >
                <ShuffleIcon size={16} />
              </button>
            )}
            <button
              type="button"
              className={styles.ctl}
              disabled={!media.canPrev}
              aria-label={t("Önceki")}
              onClick={() => cmd.mediaPrev().catch(report("media_prev"))}
            >
              <PrevGlyph />
            </button>
            <button
              type="button"
              className={styles.ctl}
              data-main
              aria-label={media.playing ? t("Duraklat") : t("Oynat")}
              onClick={() => cmd.mediaToggle().catch(report("media_toggle"))}
            >
              {media.playing ? <PauseGlyph /> : <PlayGlyph />}
            </button>
            <button
              type="button"
              className={styles.ctl}
              disabled={!media.canNext}
              aria-label={t("Sonraki")}
              onClick={() => cmd.mediaNext().catch(report("media_next"))}
            >
              <NextGlyph />
            </button>
            {cfg.showRepeat && !compact && repeat !== null && (
              <button
                type="button"
                className={styles.ctl}
                data-small
                data-on={repeat !== "off" || undefined}
                aria-label={t("Tekrar")}
                onClick={() =>
                  cmd.mediaSetRepeat(NEXT_REPEAT[repeat]).catch(report("media_set_repeat"))
                }
              >
                <RepeatIcon one={repeat === "track"} size={16} />
              </button>
            )}
          </div>
        )}
        {!aboveMedia && volRow}
      </div>
    </div>
  );
}
