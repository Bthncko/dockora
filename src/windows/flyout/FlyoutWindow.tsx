import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { listen } from "@tauri-apps/api/event";
import {
  commands,
  events,
  report,
  type Backdrop,
  type FlyoutShow,
  type FlyoutProfileState,
  type FlyoutsConfig,
  type MediaState,
} from "../../lib/ipc";
import type { Rgb } from "../../lib/color";
import { setDockVisible } from "../../lib/dockVisible";
import { startConfigSync, useConfig } from "../../lib/store";
import { applyTheme, uiScale } from "../../lib/theme";
import { useAccentSource, useScheme } from "../../lib/themeEnv";
import { useService } from "../../lib/useService";
import { FlyoutCard } from "./FlyoutCard";
import { IslandWindow, type Shown } from "./Island";
import { islandStyle } from "./islandState";
import { artAccent } from "./accent";
import {
  PAD,
  anchorOf,
  fillOf,
  isLevelKind,
  motionVars,
  normStyle,
  timingOf,
  widthOf,
} from "./style";
import styles from "./Flyout.module.css";

startConfigSync();

/** Kartın görünme süresi; null: kapat düğmesine kadar. */
function lifeOf(data: FlyoutShow, f: FlyoutsConfig): number | null {
  switch (data.kind) {
    case "media":
      return f.media.alwaysShow ? null : f.media.durationMs;
    case "nextUp":
      return f.nextUp.durationMs;
    case "lockKey":
      return f.lockKeys.durationMs;
    case "volume":
      return f.volume.durationMs;
    case "brightness":
      return f.brightness.durationMs;
    case "status":
      return f.system.durationMs;
  }
}

/**
 * Ekran üstü kartlar (medya, sıradaki, kilit tuşları, ses, parlaklık). Rust
 * `flyout:show` gönderir; kart burada çizilir, süresi dolunca solar ve
 * `flyout_hide` ile pencere gizlenir. Boyut değişince `flyout_layout`.
 */
export function FlyoutWindow() {
  const config = useConfig();
  const systemAccent = useAccentSource(config?.theme);
  const scheme = useScheme(config?.theme);
  const [shown, setShown] = useState<Shown | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [hover, setHover] = useState(false);
  const [glass, setGlass] = useState<Backdrop>(null);
  const frame = useRef<HTMLDivElement>(null);
  const seq = useRef(0);
  // Etkin profille birleşmiş ayar (Rust hesaplar); gelene dek düz ayar.
  const profile = useService<FlyoutProfileState>(commands.flyoutProfileState, events.flyoutProfile);
  const f = profile?.flyouts ?? config?.flyouts;
  const fStyle = f?.style;
  const st = useMemo(() => normStyle(fStyle ?? ({} as FlyoutsConfig["style"])), [fStyle]);
  const zoom = (config ? uiScale(config.theme) : 1) * st.scale;
  // Ada kipi: kartlar tek bir hapta (win/island.rs); kapalıyken her şey eskisi gibi.
  const island = !!f?.enabled && !!f.island?.enabled;
  // Dolgu "albüm" ise çalan parçanın kapak rengi (ses / parlaklık / kilit çubukları için).
  const media = useService<MediaState>(commands.getMedia, events.media);
  const [album, setAlbum] = useState<Rgb | null>(null);
  const artSrc = st.fill === "album" ? (media?.artwork ?? null) : null;
  useEffect(() => {
    let alive = true;
    artAccent(artSrc).then((c) => alive && setAlbum(c));
    return () => {
      alive = false;
    };
  }, [artSrc]);
  // Fare üstündeyken kapanma ayarı kapalıysa üstüne gelmek süreyi durdurmaz.
  const hold = hover && st.holdOnHover;

  useEffect(() => {
    if (config) applyTheme(config.theme, { systemAccent, scheme });
  }, [config?.theme, systemAccent, scheme]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tam ekranda hap gizlidir: sürekli hareketler (lib/frames) durur. Kart animasyonları sürer.
  useEffect(() => {
    const un = listen<boolean>(events.fullscreen, (e) => setDockVisible(!e.payload));
    return () => {
      un.then((off) => off());
    };
  }, []);

  useEffect(() => {
    const un = listen<FlyoutShow>(events.flyoutShow, (e) => {
      setShown({ data: e.payload, seq: ++seq.current });
      setLeaving(false);
    });
    // Dinleyici kayıtlıyken haber ver: açılışta erken gelen kart kaybolmasın.
    un.then(() => commands.flyoutReady()).catch(report("flyout_ready"));
    return () => {
      un.then((off) => off());
    };
  }, []);

  const { enterMs, exitMs } = timingOf(f);

  // Süre: yeni olay yeniden başlatır, üstündeyken durur.
  const life = shown && f ? lifeOf(shown.data, f) : null;
  const shownSeq = shown?.seq;
  useEffect(() => {
    if (shownSeq === undefined || life === null || hold) return;
    const id = window.setTimeout(() => setLeaving(true), life);
    return () => window.clearTimeout(id);
  }, [shownSeq, life, hold]);

  // Solma bitince pencere gizlenir.
  useEffect(() => {
    if (!leaving) return;
    const id = window.setTimeout(() => {
      setShown(null);
      setLeaving(false);
      setHover(false);
      setGlass(null);
      commands.flyoutHold(false).catch(report("flyout_hold"));
      // Ada kipinde pencere gizlenmez: hap kendiliğinden boşa küçülür.
      if (!island) commands.flyoutHide().catch(report("flyout_hide"));
    }, exitMs + 20);
    return () => window.clearTimeout(id);
  }, [leaving, exitMs, island]);

  // Ada kipi kapanınca (ya da pencere kapanırken) hap bölgesi kalkar, pencere gizlenir.
  useEffect(() => {
    if (!island) return;
    return () => {
      commands.flyoutIslandOff().catch(report("flyout_island_off"));
    };
  }, [island]);

  // Ayar flyout'ları kapatırsa açık kart gider.
  const enabled = f?.enabled;
  useEffect(() => {
    if (enabled !== false || shownSeq === undefined) return;
    const id = window.setTimeout(() => setLeaving(true));
    return () => window.clearTimeout(id);
  }, [enabled, shownSeq]);

  useEffect(() => {
    if (shownSeq === undefined) return;
    commands.flyoutHold(hold).catch(report("flyout_hold"));
  }, [hold]); // eslint-disable-line react-hooks/exhaustive-deps

  // İçerik boyu → pencere boyu (tam kutu, CSS px).
  const visible = shown !== null;
  const kind = shown?.data.kind;
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el || island) return;
    const send = () =>
      commands
        .flyoutLayout(el.offsetWidth * zoom, el.offsetHeight * zoom, kind!)
        // Yalnızca kart yeni belirirken gelir; sonraki boyutlarda öncekisi kalır.
        .then((g) => g && setGlass(g))
        .catch(report("flyout_layout"));
    send();
    const ro = new ResizeObserver(send);
    ro.observe(el);
    return () => ro.disconnect();
  }, [visible, kind, zoom, island]);

  const closeCard = useCallback(() => setLeaving(true), []);
  const islandFill = useMemo(
    () => (config ? fillOf(islandStyle(st), config.theme, systemAccent, album) : null),
    [st, config?.theme, systemAccent, album], // eslint-disable-line react-hooks/exhaustive-deps
  );
  if (f && config && island) {
    return (
      <IslandWindow
        shown={shown}
        leaving={leaving}
        f={f}
        st={st}
        theme={config.theme}
        fill={islandFill}
        zoom={zoom}
        enterMs={enterMs}
        exitMs={exitMs}
        media={media}
        onHover={setHover}
        onClose={closeCard}
      />
    );
  }
  if (!shown || !f || !config) return null;
  const { data } = shown;
  const level = isLevelKind(data.kind);
  // Medya ve sıradaki kartlar hep "apple" şekliyle çizilir (yalnızca köşe, opaklık, dolgu).
  const preset = level ? st.preset : "apple";
  const anchor = anchorOf(f, data.kind, st.preset);
  const width = widthOf(data, f, preset);
  const frosted = f.glass && config.theme.glass !== "flat" && preset !== "minimal" ? glass : null;
  const fill = fillOf(st, config.theme, systemAccent, album);
  const vars = {
    ...motionVars(f, st, anchor, enterMs, exitMs),
    padding: PAD,
    width: width === null ? "max-content" : width + PAD * 2,
    zoom,
  } as CSSProperties;
  return (
    <div
      ref={frame}
      className={styles.frame}
      style={vars}
      data-leaving={leaving || undefined}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
    >
      <FlyoutCard
        data={data}
        f={f}
        st={st}
        theme={config.theme}
        frosted={frosted}
        fill={fill}
        seq={shown.seq}
        onClose={() => setLeaving(true)}
      />
    </div>
  );
}
