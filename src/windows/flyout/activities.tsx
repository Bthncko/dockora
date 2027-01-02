import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  commands,
  events,
  type AiUsage,
  type ClaudeLive,
  type DownloadsLive,
  type FlyoutIsland,
  type IslandLive,
  type MediaState,
  type StopwatchState,
  type TimerState,
} from "../../lib/ipc";
import { useConfig } from "../../lib/store";
import { useService } from "../../lib/useService";
import type { Mood } from "../../widgets/aiUsage/mood";
import { useCheer, useCrabMood } from "../../widgets/aiUsage/useCrabMood";
import { eventsBetween, useIcsSources, type CalEvent } from "../../widgets/calendar/ics";
import { idle } from "../../widgets/timer/clock";
import { useTick } from "./env";
import { CalendarLeft, CalendarRight, CalendarSection } from "./activityCalendar";
import {
  DoneLeft,
  DoneRight,
  DownloadsLeft,
  DownloadsRight,
  DownloadsSection,
} from "./activityDownloads";
import {
  CaptureSection,
  ChargingLeft,
  ChargingRight,
  ChargingSection,
  PrivacySection,
  type Dot,
} from "./activityLive";
import {
  ClaudeLeft,
  ClaudeRight,
  ClaudeSection,
  MusicLeft,
  MusicRight,
  Starters,
  StopwatchGlyph,
  StopwatchRight,
  StopwatchSection,
  TimerLeft,
  TimerRight,
  TimerSection,
} from "./activityParts";
import { COLOR, act, timerColor } from "./activityUtil";
import { ClipboardSection } from "./activityClipboard";
import type { ClipboardView } from "./useClipboard";
import { ShelfLeft, ShelfRight, ShelfSection, type ShelfView } from "./activityShelf";
import { RainLeft, RainRight, RainSection } from "./activityRain";
import { useRain } from "./useRain";
import { useLyrics } from "./useLyrics";
import { LyricsRight, LyricsSection } from "./activityLyrics";
import { lyricSlotWidth } from "./lyricsWidth";
import type { LyricView } from "./lyricsLogic";
import type { RainEvent } from "./rainLogic";
import { calendarPriority, pickCountdown } from "./calendarLogic";
import { rankActivities, type CompactWidth } from "./islandState";

/**
 * Canlı etkinlik kaydı (Ada): her etkinlik kimliği, önceliği, boşta hapta görünen sol / sağ
 * içeriği (kompakt), geniş görünümdeki bölümü ve bitiş anıyla tanımlanır. Hapta en çok iki
 * etkinlik yan yana görünür (`islandState.compactOf`), hepsi geniş görünümde alt alta.
 */
export type ActivityId =
  | "timer"
  | "stopwatch"
  | "claude"
  | "music"
  | "privacy"
  | "capture"
  | "charging"
  | "downloads"
  | "calendar"
  | "shelf"
  | "clipboard"
  | "rain"
  /** Yalnız ayarda: müzik etkinliğinin söz satırı (ayrı bir etkinlik kaydı yok). */
  | "lyrics";

export type Activity = CompactWidth & {
  id: ActivityId;
  /** Büyük olan önce (hapta ve geniş görünümde). */
  priority: number;
  /** Biteceği an (Unix ms); yoksa süresiz. Eşit önceliklerde yakın olan önce. */
  endsAt: number | null;
  /** Hapın zemin tonu (örn. pomodoro molası); yoksa siyah. */
  tone?: "break";
  left: ReactNode;
  right: ReactNode;
  expanded: ReactNode;
  /** Hapta yer tutmaz, yalnız geniş görünümde (ve varsa kenar noktasıyla) görünür. */
  expandedOnly?: boolean;
  /** Hapın kenarında, kompakt iki yuvadan bağımsız duran noktalar. */
  dots?: Dot[];
};

/** Etkinlik ayarları tek listede: ayardaki anahtar ve kimlik. */
export const ACTIVITY_TOGGLES: { id: ActivityId; key: keyof FlyoutIsland }[] = [
  { id: "timer", key: "liveTimer" },
  { id: "stopwatch", key: "liveStopwatch" },
  { id: "claude", key: "liveClaude" },
  { id: "music", key: "idleMedia" },
  { id: "privacy", key: "livePrivacy" },
  { id: "capture", key: "liveCapture" },
  { id: "charging", key: "liveCharging" },
  { id: "downloads", key: "liveDownloads" },
  { id: "calendar", key: "liveCalendar" },
  { id: "shelf", key: "liveShelf" },
  { id: "clipboard", key: "liveClipboard" },
  { id: "rain", key: "liveRain" },
  { id: "lyrics", key: "liveLyrics" },
];

/** "Bitti" haberinden sonra hapın büyük kalma süresi ve bitmiş sayacın hapta durma süresi (ms). */
const ALERT_MS = 5000;
const FINISHED_LINGER_MS = 90_000;
/** Şarj takılınca hapta yeşil dolum animasyonunun görünme süresi (ms). */
const CHARGE_FLASH_MS = 8000;
/** Bir indirme bitince hapta "İndirildi" haberinin görünme süresi (ms). */
const DOWNLOAD_FLASH_MS = 6000;

// --- kayıt --------------------------------------------------------------------------

/** Sayaç etkinliklerinin hapta nasıl görüneceği (ayarlardaki önizleme de bunu kullanır). */
export function timerActivity(timer: TimerState): Activity {
  const color = timerColor(timer);
  return {
    id: "timer",
    priority: 100,
    endsAt: timer.endsAt,
    tone: timer.mode === "pomodoro" && timer.phase === "break" ? "break" : undefined,
    leftW: 22,
    rightW: timer.total >= 3600 ? 52 : 38,
    left: (
      <span style={act(color)}>
        <TimerLeft timer={timer} />
      </span>
    ),
    right: (
      <span style={act(color)}>
        <TimerRight timer={timer} />
      </span>
    ),
    expanded: <TimerSection timer={timer} />,
  };
}

export function stopwatchActivity(sw: StopwatchState): Activity {
  return {
    id: "stopwatch",
    priority: 90,
    endsAt: null,
    leftW: 20,
    rightW: 38,
    left: (
      <span style={act(COLOR.stopwatch)}>
        <StopwatchGlyph />
      </span>
    ),
    right: (
      <span style={act(COLOR.stopwatch)}>
        <StopwatchRight sw={sw} />
      </span>
    ),
    expanded: <StopwatchSection sw={sw} />,
  };
}

export function claudeActivity(
  live: ClaudeLive | undefined,
  session: number | null,
  mood: Mood | null = null,
): Activity {
  return {
    id: "claude",
    // Seni bekliyorsa sayaçların da önünde.
    priority: live?.waiting ? 110 : 60,
    endsAt: null,
    leftW: 28,
    rightW: 18,
    left: <ClaudeLeft mood={mood} />,
    right: <ClaudeRight live={live} />,
    expanded: <ClaudeSection live={live} session={session} mood={mood} />,
  };
}

/**
 * Müzik. Sözler (A9) varsa hapın sağ yuvasında geçerli satır akar (sabit genişlik, uzunsa "…"),
 * geniş görünümde müzik kartının altında önceki / geçerli / sonraki satır görünür; yoksa
 * eskisi gibi dalga ve yalnız kart.
 */
export function musicActivity(
  art: string | null,
  expanded: ReactNode,
  lyrics?: { view: LyricView; idx: number } | null,
): Activity {
  return {
    id: "music",
    priority: 40,
    endsAt: null,
    leftW: 20,
    rightW: lyrics ? lyricSlotWidth(lyrics.view.cur) : 16,
    left: <MusicLeft art={art} />,
    right: lyrics ? <LyricsRight view={lyrics.view} idx={lyrics.idx} /> : <MusicRight />,
    expanded: lyrics ? (
      <>
        {expanded}
        <LyricsSection view={lyrics.view} idx={lyrics.idx} />
      </>
    ) : (
      expanded
    ),
  };
}

/** Mikrofon / kamera kullanımda: hapın kenarında nokta, geniş görünümde hangi uygulama. */
export function privacyActivity(live: IslandLive): Activity {
  const dots: Dot[] = [];
  if (live.mic) dots.push({ key: "mic", color: COLOR.mic });
  if (live.camera) dots.push({ key: "camera", color: COLOR.camera });
  return {
    id: "privacy",
    priority: 200,
    endsAt: null,
    leftW: 0,
    rightW: 0,
    left: null,
    right: null,
    expandedOnly: true,
    dots,
    expanded: <PrivacySection live={live} />,
  };
}

/** Ekran yakalanıyor (Graphics Capture kaydı): kırmızı nokta, geniş görünümde uygulama ve süre. */
export function captureActivity(source: NonNullable<IslandLive["capture"]>): Activity {
  return {
    id: "capture",
    priority: 190,
    endsAt: null,
    leftW: 0,
    rightW: 0,
    left: null,
    right: null,
    expandedOnly: true,
    dots: [{ key: "capture", color: COLOR.capture }],
    expanded: <CaptureSection source={source} />,
  };
}

/**
 * Şarj: takıldıktan sonra kısa süre hapta (`flash`) yeşil dolum animasyonu ve yüzde;
 * sonra yalnızca şarj olurken geniş görünümde bir satır.
 */
export function chargingActivity(
  battery: NonNullable<IslandLive["battery"]>,
  flash: boolean,
): Activity {
  const color = act(COLOR.charge);
  return {
    id: "charging",
    priority: flash ? 70 : 20,
    endsAt: null,
    leftW: flash ? 26 : 0,
    rightW: flash ? 32 : 0,
    expandedOnly: !flash,
    left: flash ? (
      <span style={color}>
        <ChargingLeft percent={battery.percent} />
      </span>
    ) : null,
    right: flash ? (
      <span style={color}>
        <ChargingRight percent={battery.percent} />
      </span>
    ) : null,
    expanded: <ChargingSection percent={battery.percent} charging={battery.charging} />,
  };
}

/**
 * İndirmeler: sürerken hapta halka ve hız; bitince kısa süre "İndirildi" + dosya adı;
 * sonra yalnızca geniş görünümde ("Aç" / "Klasörde göster").
 */
export function downloadsActivity(dl: DownloadsLive, flash: boolean): Activity {
  const done = flash ? dl.finished[0] : undefined;
  const busy = dl.active.length > 0;
  const compact = !!done || busy;
  const color = act(done ? COLOR.downloaded : COLOR.download);
  return {
    id: "downloads",
    priority: compact ? 80 : 20,
    endsAt: null,
    leftW: compact ? 22 : 0,
    rightW: done ? 104 : busy ? 62 : 0,
    expandedOnly: !compact,
    left: done ? (
      <span style={color}>
        <DoneLeft />
      </span>
    ) : busy ? (
      <span style={color}>
        <DownloadsLeft active={dl.active} />
      </span>
    ) : null,
    right: done ? (
      <span style={color}>
        <DoneRight file={done} />
      </span>
    ) : busy ? (
      <span style={color}>
        <DownloadsRight active={dl.active} />
      </span>
    ) : null,
    expanded: <DownloadsSection active={dl.active} finished={dl.finished} />,
  };
}

/**
 * Yaklaşan toplantı: başlamasına `calendarLeadMin` dakika kala hapta geri sayım, başlayınca
 * kısa süre "Şimdi"; geniş görünümde varsa "Katıl". Son dakikalarda zamanlayıcıyı geçer.
 */
export function calendarActivity(ev: CalEvent, priority: number, leadMin: number): Activity {
  const color = act(COLOR.calendar);
  return {
    id: "calendar",
    priority,
    endsAt: ev.start.getTime(),
    leftW: 22,
    rightW: 38,
    left: (
      <span style={color}>
        <CalendarLeft ev={ev} leadMin={leadMin} />
      </span>
    ),
    right: (
      <span style={color}>
        <CalendarRight ev={ev} />
      </span>
    ),
    expanded: <CalendarSection ev={ev} leadMin={leadMin} />,
  };
}

/**
 * Sürükle-bırak rafı: doluyken hapta öğe sayısı (en düşük öncelik; yer yoksa yalnız geniş
 * görünümde); boşken yalnızca dosya sürüklenirken geniş görünümde bırakma alanı olarak.
 */
export function shelfActivity(view: ShelfView): Activity {
  const n = view.items.length;
  const color = act(COLOR.shelf);
  return {
    id: "shelf",
    priority: view.dragging ? 150 : 30,
    endsAt: null,
    leftW: n > 0 ? 18 : 0,
    rightW: n > 0 ? 18 : 0,
    expandedOnly: n === 0,
    left:
      n > 0 ? (
        <span style={color}>
          <ShelfLeft />
        </span>
      ) : null,
    right:
      n > 0 ? (
        <span style={color}>
          <ShelfRight count={n} />
        </span>
      ) : null,
    expanded: <ShelfSection items={view.items} dragging={view.dragging} dragOut={view.dragOut} />,
  };
}

/**
 * Pano geçmişi: hapta yer tutmaz, yalnız geniş görünümde liste; kısayolla açılınca
 * (`focus`) listenin en üstüne çıkar.
 */
export function clipboardActivity(view: ClipboardView): Activity {
  return {
    id: "clipboard",
    priority: view.focus ? 160 : 10,
    endsAt: null,
    leftW: 0,
    rightW: 0,
    left: null,
    right: null,
    expandedOnly: true,
    expanded: <ClipboardSection items={view.items} release={view.release} />,
  };
}

/**
 * Yağmur uyarısı: yağış 15–60 dk içinde başlayacaksa hapta bulut + "15 dk sonra yağmur";
 * başlayınca kalkar. Önceliği 65: şarj animasyonunun (70) altında, Claude'un (60) üstünde.
 */
export function rainActivity(ev: RainEvent): Activity {
  const color = act(COLOR.rain);
  return {
    id: "rain",
    priority: 65,
    endsAt: ev.start,
    leftW: 18,
    rightW: 108,
    left: (
      <span style={color}>
        <RainLeft />
      </span>
    ),
    right: (
      <span style={color}>
        <RainRight ev={ev} />
      </span>
    ),
    expanded: <RainSection ev={ev} />,
  };
}

/** Ayarlardaki önizleme için örnek sayaç (pomodoro, 2. tur odak). */
export const sampleTimer = (now: number): TimerState => ({
  total: 1500,
  remainingMs: 1_500_000,
  endsAt: now + 12 * 60_000 + 34_000,
  finished: false,
  mode: "pomodoro",
  phase: "focus",
  round: 2,
  focusSecs: 1500,
  breakSecs: 300,
  alertSeq: 0,
});

const NO_URLS: string[] = [];
/** Yaklaşan toplantı adayları bu aralıkla yeniden hesaplanır (tekrarlı etkinlikleri açmak pahalı). */
const CAL_TICK_MS = 20_000;

type Inputs = {
  isl: FlyoutIsland;
  media: MediaState | undefined;
  /** Geniş görünümdeki müzik bölümü (medya kartı; pencere ayarlarına bağlı). */
  musicSection: ReactNode;
  /** Sürükle-bırak rafı (`useShelf`). */
  shelf: ShelfView;
  /** Pano geçmişi (`useClipboard`). */
  clipboard: ClipboardView;
};

/**
 * Ekrandaki ada için canlı etkinlik listesi (öncelik sırasıyla), başlatma satırı ve
 * "bitti" haberi (`alerting`: sayaç yeni bitti / evre değişti; hap kısa süre büyür ve titrer).
 */
export function useActivities({ isl, media, musicSection, shelf, clipboard }: Inputs) {
  const timer = useService<TimerState>(commands.timerGet, events.timer);
  const sw = useService<StopwatchState>(commands.stopwatchGet, events.stopwatch);
  const claudeLive = useService<ClaudeLive>(commands.getClaudeLive, events.claudeLive);
  const usage = useService<AiUsage>(commands.getAiUsage, events.aiUsage);
  const sys = useService<IslandLive>(commands.islandLiveGet, events.islandLive);
  const dl = useService<DownloadsLive>(commands.downloadsGet, events.downloads);

  // Bir indirme bitti: `seq` artınca kısa haber (açılıştaki ilk değer sayılmaz).
  const dlSeq = dl?.seq;
  const prevSeq = useRef<number | undefined>(undefined);
  const [dlFlash, setDlFlash] = useState(false);
  useEffect(() => {
    const was = prevSeq.current;
    prevSeq.current = dlSeq;
    if (was === undefined || dlSeq === undefined || dlSeq <= was) return;
    setDlFlash(true);
    const id = window.setTimeout(() => setDlFlash(false), DOWNLOAD_FLASH_MS);
    return () => window.clearTimeout(id);
  }, [dlSeq]);

  // Şarj takıldı: yalnızca "prizde değil -> prizde" geçişi (açılıştaki ilk değer sayılmaz).
  const bat = sys?.battery ?? null;
  const plugged = bat ? bat.plugged : undefined;
  const prevPlugged = useRef<boolean | undefined>(undefined);
  const [chargeFlash, setChargeFlash] = useState(false);
  useEffect(() => {
    const was = prevPlugged.current;
    prevPlugged.current = plugged;
    if (was !== false || plugged !== true) return;
    setChargeFlash(true);
    const id = window.setTimeout(() => setChargeFlash(false), CHARGE_FLASH_MS);
    return () => window.clearTimeout(id);
  }, [plugged]);

  // Takvim (ICS): takvim araç çubuğuyla aynı okuyucu; yalnızca ada + anahtar açıkken indirilir.
  const config = useConfig();
  const calOn = isl.liveCalendar;
  const calUrls = (calOn && config?.widgets.calendar?.icsUrls) || NO_URLS;
  const { sources: icsSources } = useIcsSources(calUrls);
  const [calTick, setCalTick] = useState(() => Date.now());
  useEffect(() => {
    if (calUrls.length === 0) return;
    const tick = () => setCalTick(Date.now());
    const first = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, CAL_TICK_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [calUrls.length]);
  const leadMin = Math.max(1, isl.calendarLeadMin);
  const calCandidates = useMemo(() => {
    if (calUrls.length === 0) return [];
    const from = new Date(calTick - 2 * 60_000);
    const to = new Date(calTick + (leadMin + 2) * 60_000);
    return eventsBetween(icsSources, from, to).filter((e) => !e.allDay);
  }, [icsSources, calTick, leadMin, calUrls.length]);
  // Saniyede bir yeterli: eşikler dakika düzeyinde (hapın tamamını dörtte bir çizdirmez).
  const calNow = useTick(calCandidates.length > 0, 1000);
  const calEvent = pickCountdown(calCandidates, Math.max(calNow, calTick), leadMin);
  const calPrio = calendarPriority((calEvent?.start.getTime() ?? 0) - Math.max(calNow, calTick));

  // Yağmur uyarısı: tahmini kendisi çeker; ada görünmezken ya da anahtar kapalıyken istek yok.
  const rain = useRain(isl.liveRain && isl.idle !== "hidden");

  // Bitiş haberi: ilk değer yalnızca not edilir (sayfa açılışında eski bitiş haber vermesin).
  const seq = timer?.alertSeq;
  const finished = !!timer?.finished;
  const seen = useRef<number | undefined>(undefined);
  const finishedRef = useRef(false);
  const [alerting, setAlerting] = useState(false);
  const [dismissed, setDismissed] = useState<number | null>(null);
  useEffect(() => {
    finishedRef.current = finished;
  }, [finished]);
  useEffect(() => {
    if (seq === undefined) return;
    if (seen.current === undefined || seen.current === seq) {
      seen.current = seq;
      return;
    }
    seen.current = seq;
    setAlerting(true);
    const stop = window.setTimeout(() => setAlerting(false), ALERT_MS);
    // Bitmiş sayaç hapta sonsuza dek kalmasın.
    const hide = window.setTimeout(() => {
      if (finishedRef.current) setDismissed(seq);
    }, FINISHED_LINGER_MS);
    return () => {
      window.clearTimeout(stop);
      window.clearTimeout(hide);
    };
  }, [seq]);

  const timerOn =
    isl.liveTimer && !!timer && !idle(timer) && !(timer.finished && dismissed === timer.alertSeq);
  const swOn = isl.liveStopwatch && !!sw && (sw.startedAt !== null || sw.elapsedMs > 0);
  // Bitince birkaç saniye daha durur: yengeç sevinir.
  const cheer = useCheer(claudeLive);
  const claudeOn =
    isl.liveClaude &&
    (!!claudeLive?.working || cheer || !!claudeLive?.waiting || !!claudeLive?.unseen);
  // Claude seni bekliyor ve penceresi önde değil: her soru için bir kez haber.
  const askSince = claudeLive?.waiting?.away ? claudeLive.waiting.since : null;
  const asked = useRef<number | null>(null);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!isl.liveClaude || askSince === null || asked.current === askSince) return;
    asked.current = askSince;
    setAsking(true);
    const id = window.setTimeout(() => setAsking(false), ALERT_MS);
    return () => {
      window.clearTimeout(id);
      setAsking(false);
    };
  }, [isl.liveClaude, askSince]);
  const musicOn = isl.idleMedia && !!media?.playing;
  // Şarkı sözleri: yalnız ayar açık, ada görünür ve müzik çalarken (ağ isteği yalnız o zaman).
  const lyrics = useLyrics(isl.liveLyrics && musicOn && isl.idle !== "hidden", media);
  const privacyOn = isl.livePrivacy && !!(sys?.mic || sys?.camera);
  const captureOn = isl.liveCapture && !!sys?.capture;
  const chargingOn = isl.liveCharging && !!bat && bat.plugged && (chargeFlash || bat.charging);
  const downloadsOn = isl.liveDownloads && !!dl && (dl.active.length > 0 || dl.finished.length > 0);
  const shelfOn = isl.liveShelf && (shelf.items.length > 0 || shelf.dragging);
  const clipboardOn = isl.liveClipboard && (clipboard.items.length > 0 || clipboard.focus);
  const limit = usage?.limits?.session ?? null;
  const session = limit?.percent ?? null;
  const mood = useCrabMood({
    config,
    live: claudeLive,
    cheer,
    playing: !!media?.playing,
    session: limit,
  });
  const art = media?.artwork ?? null;

  const list = useMemo(() => {
    const all: Activity[] = [];
    if (timerOn && timer) all.push(timerActivity(timer));
    if (swOn && sw) all.push(stopwatchActivity(sw));
    if (claudeOn) all.push(claudeActivity(claudeLive, session, mood));
    if (musicOn) all.push(musicActivity(art, musicSection, lyrics));
    if (privacyOn && sys) all.push(privacyActivity(sys));
    if (captureOn && sys?.capture) all.push(captureActivity(sys.capture));
    if (chargingOn && bat) all.push(chargingActivity(bat, chargeFlash));
    if (downloadsOn && dl) all.push(downloadsActivity(dl, dlFlash));
    if (calEvent) all.push(calendarActivity(calEvent, calPrio, leadMin));
    if (shelfOn) all.push(shelfActivity(shelf));
    if (clipboardOn) all.push(clipboardActivity(clipboard));
    if (rain) all.push(rainActivity(rain));
    return rankActivities(all);
  }, [
    timerOn,
    timer,
    swOn,
    sw,
    claudeOn,
    claudeLive,
    session,
    mood,
    musicOn,
    art,
    musicSection,
    lyrics,
    privacyOn,
    captureOn,
    chargingOn,
    sys,
    bat,
    chargeFlash,
    downloadsOn,
    dl,
    dlFlash,
    calEvent,
    calPrio,
    leadMin,
    shelfOn,
    shelf,
    clipboardOn,
    clipboard,
    rain,
  ]);

  const startTimer = isl.liveTimer && !timerOn;
  const startSw = isl.liveStopwatch && !swOn;
  const starters =
    (startTimer || startSw) && !shelf.dragging ? (
      <Starters timer={startTimer} stopwatch={startSw} isl={isl} />
    ) : null;
  return { list, starters, alerting: alerting || asking, hasMusic: musicOn };
}
