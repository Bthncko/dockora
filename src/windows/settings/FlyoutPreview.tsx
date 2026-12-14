import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  commands,
  type Config,
  type FlyoutShow,
  type FlyoutStyle,
  type FlyoutSysKind,
  type FlyoutsConfig,
} from "../../lib/ipc";
import { useAccentSource, useScheme } from "../../lib/themeEnv";
import { t } from "../../lib/i18n";
import { FlyoutCard } from "../flyout/FlyoutCard";
import { CardEnvCtx, previewCmd, type CardEnv } from "../flyout/env";
import { IslandPill } from "../flyout/Island";
import { IslandIdleLive } from "../flyout/activityParts";
import {
  claudeActivity,
  musicActivity,
  sampleTimer,
  timerActivity,
  type Activity,
} from "../flyout/activities";
import { compactOf, idleSize, islandStyle, rankActivities, type Size } from "../flyout/islandState";
import {
  PAD,
  anchorOf,
  fillOf,
  isLevelKind,
  motionVars,
  normStyle,
  timingOf,
  widthOf,
} from "../flyout/style";
import flyStyles from "../flyout/Flyout.module.css";
import { Segmented } from "./controls";
import styles from "./Settings.module.css";

type Tab = "volume" | "brightness" | "lockKey" | "status" | "media";

const SAMPLES: Record<Exclude<Tab, "status">, FlyoutShow> = {
  volume: { kind: "volume", level: 48, muted: false, device: "Speaker" },
  brightness: { kind: "brightness", level: 72 },
  lockKey: { kind: "lockKey", key: "caps", on: true },
  media: { kind: "media", trigger: "mediaKey" },
};

/** Durum kartı örnekleri (örnek veri; `src-tauri/.../sys_events/mod.rs → sample` ile aynı fikir). */
function statusSample(sys: FlyoutSysKind): FlyoutShow {
  const status = (
    on: boolean,
    title: string,
    rest: Partial<Extract<FlyoutShow, { kind: "status" }>> = {},
  ) => ({ kind: "status", sys, on, title, ...rest }) as FlyoutShow;
  switch (sys) {
    case "mic":
      return status(false, t("Mikrofon kapalı"));
    case "camera":
      return status(true, t("Kamera kullanımda"), { detail: "Microsoft Teams" });
    case "power":
      return status(true, t("Şarj takıldı"), { detail: "%64", level: 64 });
    case "bluetooth":
      return status(true, t("Bluetooth bağlandı"), { detail: "AirPods Pro", level: 80 });
    case "network":
      return status(false, t("İnternet koptu"));
    case "keyboardLayout":
      return status(true, t("Giriş dili değişti"), { detail: "TR" });
    case "screenshot":
      return status(true, t("Ekran görüntüsü kaydedildi"), {
        detail: "Screenshot 2026-12-14.png",
        image: THUMB,
      });
    case "usb":
      return status(true, t("Depolama aygıtı takıldı"), { detail: "E: Backup" });
  }
}

const SYS_TABS: { value: FlyoutSysKind; label: () => string }[] = [
  { value: "mic", label: () => t("Mikrofon") },
  { value: "camera", label: () => t("Kamera") },
  { value: "power", label: () => t("Şarj") },
  { value: "bluetooth", label: () => "Bluetooth" },
  { value: "network", label: () => t("Ağ") },
  { value: "keyboardLayout", label: () => t("Giriş dili") },
  { value: "screenshot", label: () => t("Ekran görüntüsü") },
  { value: "usb", label: () => "USB" },
];

/** Örnek kapak ve zemin: dış kaynak yok, SVG veri adresi. */
const svg = (body: string, w: number, h: number) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`,
  )}`;
const ART = svg(
  `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b5fa8"/><stop offset=".55" stop-color="#d98a5b"/><stop offset="1" stop-color="#3d7a52"/></linearGradient></defs><rect width="200" height="200" fill="url(#g)"/><circle cx="140" cy="70" r="34" fill="#f4e3c0"/><rect x="20" y="100" width="50" height="120" fill="#14304f"/>`,
  200,
  200,
);
const THUMB = svg(
  `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b5fa8"/><stop offset=".5" stop-color="#9a6fb0"/><stop offset="1" stop-color="#d98a5b"/></linearGradient></defs><rect width="104" height="72" fill="url(#g)"/><circle cx="76" cy="22" r="11" fill="#f4e3c0"/><rect x="10" y="38" width="34" height="40" fill="#14304f"/><rect x="50" y="46" width="44" height="6" rx="3" fill="#ffffffaa"/>`,
  104,
  72,
);
const WALL = svg(
  `<defs><filter id="b"><feGaussianBlur stdDeviation="14"/></filter><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b5fa8"/><stop offset=".5" stop-color="#9a6fb0"/><stop offset="1" stop-color="#d98a5b"/></linearGradient></defs><rect width="400" height="260" fill="url(#g)"/><g filter="url(#b)"><circle cx="300" cy="70" r="50" fill="#f4e3c0"/><rect x="40" y="120" width="120" height="160" fill="#14304f"/></g>`,
  400,
  260,
);

const ENV: CardEnv = {
  preview: true,
  cmd: previewCmd({
    mediaTimeline: { positionMs: 74000, durationMs: 200000, playing: true },
    audioSessions: [
      { id: "a", pid: 1, name: "Spotify", icon: null, volume: 80, muted: false, active: true },
      { id: "b", pid: 2, name: "Firefox", icon: null, volume: 45, muted: false, active: false },
    ],
  }),
  media: {
    title: "Blinding Lights",
    artist: "The Weeknd",
    album: "After Hours",
    artwork: ART,
    playing: true,
    canPrev: true,
    canNext: true,
    sourceApp: "Spotify.exe",
    shuffle: true,
    repeat: "off",
  },
  audio: { volume: 48, muted: false, device: "Speaker", outputs: [], mic: null },
};

/**
 * Ada kipi önizlemesi: ekrandaki hapın aynısı (boşta hap → karta genişler). Pencere /
 * bölge işleri yok; yalnızca hapın çizimi.
 */
function IslandPreview({
  data,
  f,
  st,
  config,
  fill,
  expanded,
}: {
  data: FlyoutShow;
  f: FlyoutsConfig;
  st: FlyoutStyle;
  config: Config;
  fill: ReturnType<typeof fillOf>;
  expanded: boolean;
}) {
  const isl = f.island;
  const ist = islandStyle(st);
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<Size>({ w: 0, h: 0 });
  const onMeasure = useCallback(
    (w: number, h: number) => setTarget((p) => (p.w === w && p.h === h ? p : { w, h })),
    [],
  );
  // Açılış: önce boşta hap görünür, kısa süre sonra genişler.
  useEffect(() => {
    const id = window.setTimeout(() => setOpen(expanded), expanded ? 500 : 0);
    return () => window.clearTimeout(id);
  }, [expanded]);
  const hiddenIdle = isl.idle === "hidden";
  // Boşta hapta görünenler: ayardaki etkinliklerin örnekleri (en çok ikisi).
  const [t0] = useState(() => Date.now());
  const compact = useMemo(() => {
    if (hiddenIdle) return [];
    const all: Activity[] = [];
    if (isl.liveTimer) all.push(timerActivity(sampleTimer(t0)));
    if (isl.liveClaude) all.push(claudeActivity(undefined, null));
    if (isl.idleMedia && ENV.media?.playing) {
      all.push(musicActivity(ENV.media.artwork ?? null, null));
    }
    return compactOf(rankActivities(all));
  }, [hiddenIdle, t0, isl.liveTimer, isl.liveClaude, isl.idleMedia]);
  const { enterMs, exitMs } = timingOf(f);
  const width = widthOf(data, f, isLevelKind(data.kind) ? ist.preset : "apple");
  const style = {
    ...motionVars(f, ist, "topCenter", enterMs, exitMs),
    zoom: st.scale,
  } as CSSProperties;
  return (
    <div style={style}>
      <IslandPill
        open={open}
        target={target}
        idle={idleSize(compact)}
        hiddenIdle={hiddenIdle}
        radius={ist.radius}
        attached={isl.position === "top"}
        contentKey={data.kind}
        contentWidth={width}
        content={
          <FlyoutCard
            data={data}
            f={f}
            st={ist}
            theme={config.theme}
            frosted={null}
            fill={fill}
            seq={0}
            onClose={() => undefined}
            scope=".fly-preview"
            island
          />
        }
        idleNode={<IslandIdleLive compact={compact} />}
        onMeasure={onMeasure}
      />
    </div>
  );
}

/**
 * Canlı önizleme: ekrandaki kartın aynı bileşenleri örnek veriyle çizilir; ayar
 * değişince anında yenilenir. Komutlar etkisizdir (gerçek ses / parlaklık / müzik
 * değişmez). Özel CSS de uygulanır, ama yalnızca bu kutunun içinde.
 */
export function FlyoutPreview({ config }: { config: Config }) {
  const f = config.flyouts;
  const st = normStyle(f.style);
  const [tab, setTab] = useState<Tab>("volume");
  const [sys, setSys] = useState<FlyoutSysKind>("mic");
  const [play, setPlay] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [pillOpen, setPillOpen] = useState(true);
  const systemAccent = useAccentSource(config.theme);
  const scheme = useScheme(config.theme);

  const data = tab === "status" ? statusSample(sys) : SAMPLES[tab];
  const preset = tab === "media" || tab === "status" ? "apple" : st.preset;
  const width = widthOf(data, f, preset);
  const { enterMs, exitMs } = timingOf(f);
  const fill = useMemo(
    () => fillOf(normStyle(f.style), config.theme, systemAccent, null),
    [f.style, config.theme, systemAccent],
  );
  const frosted =
    f.glass && config.theme.glass !== "flat" && preset !== "minimal"
      ? { image: WALL, luma: 0.42 }
      : null;
  const frameStyle = {
    ...motionVars(f, st, anchorOf(f, data.kind, st.preset), enterMs, exitMs),
    padding: PAD / 2,
    width: width === null ? "max-content" : width + PAD,
    zoom: st.scale,
  } as CSSProperties;

  const tryOnScreen = () => {
    setNote(null);
    commands
      .flyoutTest(tab === "status" ? `status/${sys}` : tab)
      .then((shown) => !shown && setNote(t("Bu kart kapalı ya da şu an gösterilemiyor.")))
      .catch(() => setNote(t("Kart gösterilemedi.")));
  };

  return (
    <>
      <h3 className={styles.subTitle}>{t("Önizleme")}</h3>
      <div className={styles.card}>
        <div className={styles.previewBar}>
          <Segmented<Tab>
            label={t("Önizlenecek kart")}
            value={tab}
            options={[
              { value: "volume", label: t("Ses") },
              { value: "brightness", label: t("Parlaklık") },
              { value: "lockKey", label: t("Kilit") },
              { value: "status", label: t("Durum") },
              { value: "media", label: t("Medya") },
            ]}
            onChange={(v) => {
              setTab(v);
              setPlay((n) => n + 1);
            }}
          />
          <button type="button" className={styles.button} onClick={() => setPlay((n) => n + 1)}>
            {t("Animasyonu oynat")}
          </button>
          <button type="button" className={styles.button} onClick={tryOnScreen}>
            {t("Ekranda dene")}
          </button>
        </div>
        {tab === "status" && (
          <div className={styles.previewBar}>
            <Segmented<FlyoutSysKind>
              label={t("Önizlenecek durum kartı")}
              value={sys}
              options={SYS_TABS.map((o) => ({ value: o.value, label: o.label() }))}
              onChange={(v) => {
                setSys(v);
                setPlay((n) => n + 1);
              }}
            />
          </div>
        )}
        {f.island.enabled && (
          <div className={styles.previewBar}>
            <Segmented<"idle" | "open">
              label={t("Hapın durumu")}
              value={pillOpen ? "open" : "idle"}
              options={[
                { value: "idle", label: t("Boşta") },
                { value: "open", label: t("Genişlemiş") },
              ]}
              onChange={(v) => {
                setPillOpen(v === "open");
                setPlay((n) => n + 1);
              }}
            />
          </div>
        )}
        <div
          className={`${styles.previewStage} fly-preview`}
          // Açık takımda kart değişkenleri bu kutuya kapsamlanır (tokens.css).
          {...(scheme === "light" && { "data-dock-scope": "", "data-scheme": "light" })}
          style={{
            backgroundImage: `url("${WALL}")`,
            ...(f.island.enabled && {
              alignItems: f.island.position === "aboveDock" ? "flex-end" : "flex-start",
              boxSizing: "border-box",
              padding: 12,
            }),
          }}
        >
          <CardEnvCtx.Provider value={ENV}>
            {f.island.enabled ? (
              <IslandPreview
                key={`${tab}-${sys}-${play}`}
                data={data}
                f={f}
                st={st}
                config={config}
                fill={fill}
                expanded={pillOpen}
              />
            ) : (
              <div key={`${tab}-${sys}-${play}`} className={flyStyles.frame} style={frameStyle}>
                <FlyoutCard
                  data={data}
                  f={f}
                  st={st}
                  theme={config.theme}
                  frosted={frosted}
                  fill={fill}
                  seq={play}
                  onClose={() => undefined}
                  scope=".fly-preview"
                />
              </div>
            )}
          </CardEnvCtx.Provider>
        </div>
        <p className={styles.previewNote} aria-live="polite">
          {note ??
            t(
              "Örnek veriyle çizilir; buradaki düğmeler gerçek ses, parlaklık ya da müziği değiştirmez.",
            )}
        </p>
      </div>
    </>
  );
}
