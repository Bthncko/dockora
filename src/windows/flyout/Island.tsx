import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { listen } from "@tauri-apps/api/event";
import {
  commands,
  events,
  report,
  type Config,
  type FlyoutShow,
  type FlyoutStyle,
  type FlyoutsConfig,
  type MediaState,
} from "../../lib/ipc";
import { t } from "../../lib/i18n";
import { FlyoutCard } from "./FlyoutCard";
import { DormantCtx } from "./env";
import { useActivities } from "./activities";
import { NoticeDrop } from "./activityNotify";
import { useShelf } from "./activityShelf";
import { useClipboard } from "./useClipboard";
import { IslandIdleLive } from "./activityParts";
import {
  HOVER_CLOSE_MS,
  HOVER_OPEN_MS,
  MIN_CARD,
  compactOf,
  coverSize,
  dotGutter,
  frameSize,
  frameStyle,
  growCard,
  idleSize,
  islandStyle,
  openRadius,
  pillRadius,
  stepIsland,
  type IslandPhase,
  type Size,
} from "./islandState";
import { DROP_W, DROP_W_OPEN, useDropExpiry, useNoticeDrop } from "./noticeDrop";
import { isLevelKind, motionVars, widthOf } from "./style";
import styles from "./Flyout.module.css";

export type Shown = { data: FlyoutShow; seq: number };

const MEDIA_CARD: FlyoutShow = { kind: "media", trigger: "mediaKey" };

/** Yalnız Claude etkinliği açıkken panelin genişliği (CSS px). */
const PANEL_W = 340;

/**
 * Üzerine gelme niyeti: imleç `raw` olarak girince `HOVER_OPEN_MS` sonra açılır (üstünden
 * geçerken titremez), çıkınca `HOVER_CLOSE_MS` sonra kapanır. `hoverOpens`: gelince açılsın
 * mı; `canStay`: açıkken içerik var mı (yoksa kapanır). `force`: tıklama, beklemeden açar.
 */
function useHoverIntent(
  raw: boolean,
  hoverOpens: boolean,
  canStay: boolean,
): [boolean, () => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const want = on ? raw && canStay : raw && hoverOpens;
    if (want === on) return;
    const id = window.setTimeout(() => setOn(want), want ? HOVER_OPEN_MS : HOVER_CLOSE_MS);
    return () => window.clearTimeout(id);
  }, [raw, hoverOpens, canStay, on]);
  const force = useCallback(() => setOn(true), []);
  return [on, force];
}

/** Rust'ın imleç yoklaması (`win/island.rs`): imleç hapın üstünde mi. */
function useCursorOver(): boolean {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const un = listen<boolean>(events.islandHover, (e) => setOver(!!e.payload));
    return () => {
      un.then((off) => off());
    };
  }, []);
  return over;
}

type PillProps = {
  open: boolean;
  /** Açık hapın hedef boyu (içerik ölçümü: `onMeasure`); 0 = henüz ölçülmedi. */
  target: Size;
  idle: Size;
  /** Boşta görünmez ayarı: kapalıyken tamamen saydam. */
  hiddenIdle: boolean;
  radius: number;
  /** Üst kenara yapışık (çentik): üst köşeler düz. */
  attached?: boolean;
  content: ReactNode;
  /** İçeriğin türü: değişince içerik yumuşakça yenilenir (hap kapanıp açılmaz). */
  contentKey: string;
  contentWidth: number | null;
  /** Hapın zemin tonu (örn. pomodoro molası). */
  tone?: string;
  /** Sayaç bitti: hap kısa süre titrer. */
  alert?: boolean;
  idleNode: ReactNode;
  /** İçerik üste yaslanır (büyürken üstten taşıp kırpılmaz): bildirim damlası. */
  topAnchored?: boolean;
  clickable?: boolean;
  onIdleClick?: () => void;
  onMeasure: (w: number, h: number) => void;
  onHover?: (hover: boolean) => void;
};

/**
 * Hapın kendisi: genişlik / yükseklik / köşe CSS geçişiyle (yay eğrisi `--fly-ease`)
 * boşta boydan kartın boyuna geçer. Ekranda da ayarlardaki önizlemede de bu çizilir.
 */
export function IslandPill({
  open,
  target,
  idle,
  hiddenIdle,
  radius,
  attached = false,
  content,
  contentKey,
  contentWidth,
  tone,
  alert,
  idleNode,
  topAnchored,
  clickable,
  onIdleClick,
  onMeasure,
  onHover,
}: PillProps) {
  const inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const send = () => onMeasure(el.offsetWidth, el.offsetHeight);
    send();
    const ro = new ResizeObserver(send);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onMeasure]);
  const shown = open && target.w > 0;
  const size = shown ? target : idle;
  const style = {
    width: size.w,
    height: size.h,
    borderRadius: pillRadius(shown ? openRadius(size.h, radius) : size.h / 2, attached),
  } as CSSProperties;
  return (
    <div
      className={styles.island}
      style={style}
      data-open={shown || undefined}
      data-attached={attached || undefined}
      data-hidden={(hiddenIdle && !shown) || undefined}
      data-tone={tone}
      data-alert={alert || undefined}
      onPointerEnter={() => onHover?.(true)}
      onPointerLeave={() => onHover?.(false)}
    >
      <div
        className={styles.islandIdle}
        data-gone={shown || undefined}
        data-clickable={(clickable && !shown) || undefined}
        onClick={shown ? undefined : onIdleClick}
        role={clickable ? "button" : undefined}
        aria-label={clickable ? t("Canlı etkinlikleri aç") : undefined}
      >
        {idleNode}
      </div>
      <div
        ref={inner}
        className={styles.islandInner}
        data-gone={!shown || undefined}
        data-top={topAnchored || undefined}
      >
        <div
          key={contentKey}
          className={styles.islandSwap}
          style={{ width: contentWidth ?? "max-content" }}
        >
          {content}
        </div>
      </div>
    </div>
  );
}

type Props = {
  shown: Shown | null;
  leaving: boolean;
  f: FlyoutsConfig;
  st: FlyoutStyle;
  theme: Config["theme"];
  fill: { fill: string; solid: string; on: string } | null;
  zoom: number;
  enterMs: number;
  exitMs: number;
  media: MediaState | undefined;
  onHover: (hover: boolean) => void;
  onClose: () => void;
};

/**
 * Ada kipinde kart penceresinin içeriği. Pencere bir kez en büyük karta göre
 * boyutlanır (yalnızca büyür); hap CSS ile genişleyip küçülür, tıklanır alanı Rust
 * `SetWindowRgn` ile hapa kırpar. Sıra: genişlemeden önce bölge açılır, küçülme
 * bitince daraltılır; art arda olaylarda içerik yerinde değişir.
 */
export function IslandWindow({
  shown,
  leaving,
  f,
  st,
  theme,
  fill,
  zoom,
  enterMs,
  exitMs,
  media,
  onHover,
  onClose,
}: Props) {
  const isl = f.island;
  const bottom = isl.position === "aboveDock";
  const hiddenIdle = isl.idle === "hidden";
  const attached = !bottom;
  const ist = useMemo(() => islandStyle(st), [st]);
  const [open, setOpen] = useState(false);
  // Canlı etkinlikler (kayıt: activities.tsx; her biri ayarlardan kapatılabilir). Müzik kartı
  // girdileri değişmedikçe aynı düğüm kalır (etkinlik listesi her çizimde yeniden kurulmasın).
  const musicSection = useMemo(
    () => (
      <FlyoutCard
        data={MEDIA_CARD}
        f={f}
        st={ist}
        theme={theme}
        frosted={null}
        fill={fill}
        seq={0}
        onClose={onClose}
        island
      />
    ),
    [f, ist, theme, fill, onClose],
  );
  // "Görünmez" boştayken hap saklı: bırakma hedefi de olamaz.
  const shelf = useShelf(isl.liveShelf && !hiddenIdle);
  const clipboard = useClipboard(isl.liveClipboard && !hiddenIdle);
  const { list, starters, alerting, hasMusic } = useActivities({
    isl,
    media,
    musicSection,
    shelf,
    clipboard,
  });
  // "Görünmez" boştayken etkinlikler hapta görünmez (bitiş haberi yine açar).
  const live = list.length > 0 && !hiddenIdle;
  const compact = live ? compactOf(list) : [];
  // Gizlilik noktaları (mikrofon / kamera / ekran yakalama) kompakt yuvalardan bağımsız, kenarda.
  const dots = live ? list.flatMap((a) => a.dots ?? []) : [];
  const gutter = dotGutter(dots.length);
  const idle = idleSize(compact, gutter);
  const canPanel = live || (!hiddenIdle && !!starters);
  const shelfDrag = shelf.dragging;

  // Üzerine gelmek = tıklamak: etkinlikler varsa hap, kısa niyet gecikmesiyle etkinlik
  // paneline açılır; imleç çıkınca kısa bekleyip kapanır. Hiç etkinlik yokken yalnız tıklama
  // (başlatma satırı) açar. Sayaç bitince hap kendiliğinden büyür ve titrer.
  const over = useCursorOver();
  // Bildirim damlası: üzerine gelince tam metin açılır (etkinlik paneli açılmaz); süresi
  // imleç üstündeyken ya da panel açıkken işlemez.
  const { drop, dismiss: dismissDrop } = useNoticeDrop();
  // Dosya sürüklenirken panel beklemeden, bırakma hedefi olarak açılır ve (bırakma sonrası
  // kısa süre de) imleç hapta görünmese bile açık kalır.
  // Pano kısayolu da paneli (imleç hapta olmasa bile) kısa süre açık tutar.
  const clipFocus = clipboard.focus;
  const [panelOn, openPanel] = useHoverIntent(
    over || shelf.hold || clipFocus,
    (live && !drop) || shelfDrag || clipFocus,
    canPanel,
  );
  useEffect(() => {
    if (shelfDrag || clipFocus) openPanel();
  }, [shelfDrag, clipFocus, openPanel]);
  // Panele bakıldı: yengecin "bitti" işareti, panel kapanınca kalkar.
  useEffect(() => {
    if (!panelOn) return;
    return () => {
      commands.claudeLiveSeen().catch(report("claude_live_seen"));
    };
  }, [panelOn]);
  const panelWant = (panelOn && canPanel) || (alerting && list.length > 0);

  // Küçülürken de son kart görünsün: içerik, yeni olay gelene dek tutulur.
  const [content, setContent] = useState(shown);
  if (shown && shown !== content) setContent(shown);
  const showCard = shown !== null && !leaving;
  const dropOn = drop !== null && !showCard && !panelOn;
  const [lastDrop, setLastDrop] = useState(drop);
  if (drop && drop !== lastDrop) setLastDrop(drop);
  useDropExpiry(drop, over || !dropOn, dismissDrop);
  const want = showCard || dropOn || panelWant;
  // İçerik: olay kartı > etkinlik paneli; kapanırken son içerik kalır, tamamen kapanınca
  // (ölçüm için) panel hazır beklerken kart içeriği boşa düşer.
  const [mode, setMode] = useState<"card" | "panel" | "drop">("card");
  const nextMode = showCard
    ? "card"
    : dropOn
      ? "drop"
      : panelWant
        ? "panel"
        : !open && (live || canPanel)
          ? "panel"
          : mode;
  if (nextMode !== mode) setMode(nextMode);

  const [target, setTarget] = useState<Size>({ w: 0, h: 0 });
  const [card, setCard] = useState<Size>(MIN_CARD);
  const cardRef = useRef<Size>(MIN_CARD);
  const phase = useRef<IslandPhase>("idle");
  /** Rust'taki bölgenin kapladığı hap boyu (küçülürken büyük olanı korumak için). */
  const covered = useRef<Size>({ w: 0, h: 0 });
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  /** Rust'a en son gönderilen pencere boyu (aynısı yeniden gönderilmez: söz satırı her değişince IPC yok). */
  const sentLayout = useRef("");
  const sendLayout = useCallback(async (w: number, h: number, z: number) => {
    const key = `${w}x${h}@${z}`;
    if (sentLayout.current === key) return;
    await commands.flyoutIslandLayout(w, h, z);
    sentLayout.current = key;
  }, []);
  // Boşta boy ref'te: açıkken söz satırı boyu değiştirince genişle / küçül etkisi yeniden kurulmaz.
  const idleRef = useRef<Size>({ w: 0, h: 0 });
  // IPC çağrıları sırayla: bölge açma → CSS genişleme sırası bozulmasın.
  const queue = useCallback((fn: () => Promise<void>) => {
    chain.current = chain.current.then(fn).catch(report("flyout_island"));
  }, []);
  const onMeasure = useCallback(
    (w: number, h: number) => setTarget((p) => (p.w === w && p.h === h ? p : { w, h })),
    [],
  );

  // Pencere yeri / boyu ve boşta evre (ilk açılış, zoom / konum / boşta boy değişimi).
  const { w: idleW, h: idleH } = idle;
  useEffect(() => {
    idleRef.current = { w: idleW, h: idleH };
  }, [idleW, idleH]);
  useEffect(() => {
    queue(async () => {
      // Uzun söz satırı gibi geniş bir boşta hap pencereye sığsın: pencere yalnız büyür.
      const grown = growCard(cardRef.current, { w: idleW, h: idleH });
      if (grown !== cardRef.current) {
        cardRef.current = grown;
        setCard(grown);
      }
      const fs = frameSize(cardRef.current, bottom);
      await sendLayout(fs.w, fs.h, zoom);
      if (phase.current === "idle") {
        await commands.flyoutIslandPhase(hiddenIdle ? "hidden" : "idle", idleW, idleH, zoom);
      }
    });
  }, [queue, sendLayout, zoom, bottom, hiddenIdle, idleW, idleH]);

  // Genişle / küçül. Genişlemeden ÖNCE bölge açılır; küçülme bitince daraltılır.
  const { w: tw, h: th } = target;
  useEffect(() => {
    const settleMs = enterMs + 100;
    if (want) {
      if (tw === 0) return;
      phase.current = stepIsland(phase.current, "show");
      const need = coverSize(covered.current, { w: tw, h: th });
      queue(async () => {
        const grown = growCard(cardRef.current, { w: tw, h: th });
        if (grown !== cardRef.current) {
          cardRef.current = grown;
          setCard(grown);
          const fs = frameSize(grown, bottom);
          await sendLayout(fs.w, fs.h, zoom);
        }
        await commands.flyoutIslandPhase("expanded", need.w, need.h, zoom);
        covered.current = need;
        phase.current = stepIsland(phase.current, "ready");
        setOpen(true);
      });
      // Daha küçük karta geçildiyse bölge, geçiş oturunca hedefe daralır.
      const id = window.setTimeout(
        () =>
          queue(async () => {
            if (covered.current.w === tw && covered.current.h === th) return;
            await commands.flyoutIslandPhase("expanded", tw, th, zoom);
            covered.current = { w: tw, h: th };
          }),
        settleMs,
      );
      return () => window.clearTimeout(id);
    }
    if (phase.current === "idle") return;
    phase.current = stepIsland(phase.current, "expire");
    queue(async () => setOpen(false));
    const id = window.setTimeout(
      () =>
        queue(async () => {
          covered.current = { w: 0, h: 0 };
          const { w, h } = idleRef.current;
          await commands.flyoutIslandPhase(hiddenIdle ? "hidden" : "idle", w, h, zoom);
          phase.current = stepIsland(phase.current, "settled");
        }),
      settleMs,
    );
    return () => window.clearTimeout(id);
  }, [want, tw, th, zoom, bottom, enterMs, hiddenIdle, queue, sendLayout]);

  // Oyun modu: tam ekranda gizli ada, damla için görünür (Rust); damla bitince yeniden gizlenir.
  const peekWant = dropOn && !!drop?.game;
  const peeked = useRef(false);
  useEffect(() => {
    if (peekWant) {
      peeked.current = true;
      queue(() => commands.islandPeek(true));
      return;
    }
    if (!peeked.current) return;
    const id = window.setTimeout(() => {
      peeked.current = false;
      queue(() => commands.islandPeek(false));
    }, enterMs + 150);
    return () => window.clearTimeout(id);
  }, [peekWant, enterMs, queue]);

  // Hap kapalı ve içerik beklemedeyse (saydam panel) sayaçlar / yoklamalar durur.
  const dormant = !open && !want;
  const data = content?.data;
  const panel = mode === "panel";
  const isDrop = mode === "drop";
  const preset = data && !panel && !isDrop ? ist.preset : "apple";
  const width = isDrop
    ? over
      ? DROP_W_OPEN
      : DROP_W
    : panel
      ? hasMusic
        ? Math.max(PANEL_W, widthOf(MEDIA_CARD, f, "apple") ?? PANEL_W)
        : PANEL_W
      : data
        ? widthOf(data, f, isLevelKind(data.kind) ? preset : "apple")
        : null;
  const vars = {
    ...motionVars(
      f,
      ist,
      isl.position === "aboveDock" ? "bottomCenter" : "topCenter",
      enterMs,
      exitMs,
    ),
    ...frameStyle(card, bottom),
    zoom,
  } as CSSProperties;
  return (
    <div className={styles.islandFrame} style={vars}>
      <IslandPill
        open={open}
        target={target}
        idle={idle}
        hiddenIdle={hiddenIdle}
        radius={ist.radius}
        attached={attached}
        contentKey={isDrop ? "drop" : panel ? "activity" : (data?.kind ?? "")}
        contentWidth={width}
        content={
          isDrop ? (
            lastDrop && <NoticeDrop drop={lastDrop} expanded={over} onDone={dismissDrop} />
          ) : panel ? (
            <DormantCtx.Provider value={dormant}>
              <div className={styles.islandPanel}>
                {list.map((a) => (
                  <Fragment key={a.id}>{a.expanded}</Fragment>
                ))}
                {starters}
              </div>
            </DormantCtx.Provider>
          ) : (
            content && (
              <FlyoutCard
                data={content.data}
                f={f}
                st={ist}
                theme={theme}
                frosted={null}
                fill={fill}
                seq={content.seq}
                onClose={onClose}
                island
              />
            )
          )
        }
        topAnchored={isDrop}
        tone={list[0]?.tone}
        alert={alerting}
        idleNode={<IslandIdleLive compact={compact} dots={dots} gutter={gutter} />}
        clickable={canPanel}
        onIdleClick={openPanel}
        onMeasure={onMeasure}
        onHover={onHover}
      />
    </div>
  );
}
