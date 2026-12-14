//! Zamanlayıcı / pomodoro (8.8, A1). Durum Rust'ta: dock sayfası yenilense de sürer.
//!
//! Sayfa her saniye olay beklemez: çalışırken bitiş anı (`endsAt`, Unix ms)
//! gönderilir, geri sayım sayfada hesaplanır. Bitişte kendi bildirim kartımız
//! ve Windows'un bildirim sesi.
//!
//! Pomodoro aynı sayaçtır (`mode`): odak bitince mola, mola bitince yeni tur kendiliğinden
//! başlar; her geçişte `alert_seq` artar (ada titreyip büyüsün diye).

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::{AppHandle, Emitter};

pub const TIMER_CHANGED: &str = "timer://changed";

/// Sayacın türü: tek seferlik zamanlayıcı ya da pomodoro döngüsü.
#[derive(Debug, Clone, Copy, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    #[default]
    Timer,
    Pomodoro,
}

/// Pomodoro evresi.
#[derive(Debug, Clone, Copy, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Phase {
    #[default]
    Focus,
    Break,
}

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TimerState {
    /// Kurulan süre (sn); 0 = kurulmadı.
    pub total: u32,
    /// Duraklatılmışken kalan (ms).
    pub remaining_ms: u64,
    /// Çalışırken bitiş anı (Unix ms).
    pub ends_at: Option<u64>,
    /// Süre doldu (sıfırlanana / yeniden başlatılana dek).
    pub finished: bool,
    pub mode: Mode,
    /// Pomodoro: şu anki evre ve kaçıncı tur (1'den).
    pub phase: Phase,
    pub round: u32,
    /// Pomodoro odak / mola süreleri (sn).
    pub focus_secs: u32,
    pub break_secs: u32,
    /// Her bitiş / evre geçişinde artar: ada "bitti" haberini bundan anlar.
    pub alert_seq: u64,
}

static STATE: Mutex<TimerState> = Mutex::new(TimerState {
    total: 0,
    remaining_ms: 0,
    ends_at: None,
    finished: false,
    mode: Mode::Timer,
    phase: Phase::Focus,
    round: 0,
    focus_secs: 0,
    break_secs: 0,
    alert_seq: 0,
});
/// Her başlat / duraklat / sıfırla artırır: eski bekleme iş parçacıkları bitişi
/// bildirmesin.
static GENERATION: AtomicU64 = AtomicU64::new(0);
static APP: OnceLock<AppHandle> = OnceLock::new();

pub fn init(app: &AppHandle) {
    let _ = APP.set(app.clone());
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

fn update(f: impl FnOnce(&mut TimerState)) -> TimerState {
    let next = {
        let mut s = STATE.lock().unwrap_or_else(|e| e.into_inner());
        f(&mut s);
        s.clone()
    };
    if let Some(app) = APP.get() {
        let _ = app.emit(TIMER_CHANGED, &next);
    }
    next
}

pub fn get() -> TimerState {
    STATE.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

pub fn start(seconds: u32) {
    let seconds = seconds.clamp(1, 24 * 3600);
    GENERATION.fetch_add(1, Ordering::SeqCst);
    update(|s| {
        s.mode = Mode::Timer;
        s.phase = Phase::Focus;
        s.round = 0;
        s.total = seconds;
        s.remaining_ms = u64::from(seconds) * 1000;
        s.ends_at = None;
        s.finished = false;
    });
    resume();
}

/// Pomodoro'yu başlatır: `focus_min` dakika odak, `break_min` dakika mola, sonsuz tur.
pub fn start_pomodoro(focus_min: u32, break_min: u32) {
    let focus = focus_min.clamp(1, 180) * 60;
    let brk = break_min.clamp(1, 60) * 60;
    GENERATION.fetch_add(1, Ordering::SeqCst);
    update(|s| {
        s.mode = Mode::Pomodoro;
        s.phase = Phase::Focus;
        s.round = 1;
        s.focus_secs = focus;
        s.break_secs = brk;
        s.total = focus;
        s.remaining_ms = u64::from(focus) * 1000;
        s.ends_at = None;
        s.finished = false;
    });
    resume();
}

/// Pomodoro'da sıradaki evreye geçer (odak → mola → yeni tur); duraklatılmış / bekleyen hâlde
/// bırakır, çağıran başlatır.
fn advance(s: &mut TimerState) {
    match s.phase {
        Phase::Focus => {
            s.phase = Phase::Break;
            s.total = s.break_secs;
        }
        Phase::Break => {
            s.phase = Phase::Focus;
            s.round += 1;
            s.total = s.focus_secs;
        }
    }
    s.remaining_ms = u64::from(s.total) * 1000;
    s.ends_at = None;
    s.finished = false;
    s.alert_seq += 1;
}

/// Pomodoro'da evreyi atlar (molaya geç / molayı bitir). Pomodoro değilse hiçbir şey yapmaz.
pub fn skip() {
    if get().mode != Mode::Pomodoro {
        return;
    }
    GENERATION.fetch_add(1, Ordering::SeqCst);
    update(advance);
    resume();
}

/// Kalan süreye `seconds` ekler (çalışıyorsa bitiş ertelenir). Bitmişse o kadarlık yeni
/// süre başlatır; hiç kurulmadıysa bir şey yapmaz.
pub fn add(seconds: u32) {
    let seconds = seconds.clamp(1, 3600);
    let before = get();
    if before.finished && before.mode == Mode::Timer {
        start(seconds);
        return;
    }
    if idle(&before) || before.finished {
        return;
    }
    let extra = u64::from(seconds) * 1000;
    let state = update(|s| {
        s.total = (s.total + seconds).min(24 * 3600);
        match s.ends_at {
            Some(end) => s.ends_at = Some(end + extra),
            None => s.remaining_ms += extra,
        }
    });
    if let Some(end) = state.ends_at {
        schedule(end);
    }
}

/// Hiç kurulmadı ya da sıfırlandı (çalışmıyor, bitmedi, hiç ilerlemedi).
fn idle(s: &TimerState) -> bool {
    s.total == 0
        || (s.ends_at.is_none() && !s.finished && s.remaining_ms >= u64::from(s.total) * 1000)
}

pub fn resume() {
    let state = update(|s| {
        if s.ends_at.is_none() && s.remaining_ms > 0 {
            s.ends_at = Some(now_ms() + s.remaining_ms);
            s.finished = false;
        }
    });
    if let Some(end) = state.ends_at {
        schedule(end);
    }
}

pub fn pause() {
    GENERATION.fetch_add(1, Ordering::SeqCst);
    update(|s| {
        if let Some(end) = s.ends_at.take() {
            s.remaining_ms = end.saturating_sub(now_ms());
        }
    });
}

pub fn reset() {
    GENERATION.fetch_add(1, Ordering::SeqCst);
    update(|s| {
        if s.mode == Mode::Pomodoro {
            // Pomodoro bırakılır: sayaç boşta, dock karosu eski hâline döner.
            s.mode = Mode::Timer;
            s.phase = Phase::Focus;
            s.round = 0;
            s.total = 0;
            s.remaining_ms = 0;
        } else {
            s.remaining_ms = u64::from(s.total) * 1000;
        }
        s.ends_at = None;
        s.finished = false;
    });
}

fn schedule(end: u64) {
    let generation = GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    std::thread::spawn(move || {
        // Parçalı bekle, saate bak: bilgisayar uykudayken geçen süre tek uzun
        // `sleep` içinde sayılmayabilir (uyanınca bitiş gecikirdi); iptal de
        // en geç bir parça sonra fark edilir.
        loop {
            if GENERATION.load(Ordering::SeqCst) != generation {
                return;
            }
            let left = end.saturating_sub(now_ms());
            if left == 0 {
                break;
            }
            std::thread::sleep(Duration::from_millis(left.min(2000)));
        }
        if GENERATION.load(Ordering::SeqCst) != generation {
            return;
        }
        let mut ended = Phase::Focus;
        let state = update(|s| {
            ended = s.phase;
            if s.mode == Mode::Pomodoro {
                advance(s);
            } else {
                s.ends_at = None;
                s.remaining_ms = 0;
                s.finished = true;
                s.alert_seq += 1;
            }
        });
        if let Some(app) = APP.get() {
            let (app_name, title, body) = if state.mode == Mode::Pomodoro {
                let (title, body) = pomodoro_message(ended, &state);
                ("Pomodoro".to_string(), title, body)
            } else {
                (
                    crate::i18n::t("Zamanlayıcı").to_string(),
                    crate::i18n::t("Süre doldu").to_string(),
                    if crate::i18n::english() {
                        format!("{} finished.", minutes(state.total))
                    } else {
                        format!("{} tamamlandı.", minutes(state.total))
                    },
                )
            };
            super::notifications::show_local(app, &app_name, &title, &body);
        }
        if state.mode == Mode::Pomodoro {
            // Sıradaki evre kendiliğinden başlar.
            resume();
        }
    });
}

/// Pomodoro evre geçişinin bildirim metni: (başlık, gövde).
fn pomodoro_message(ended: Phase, next: &TimerState) -> (String, String) {
    let en = crate::i18n::english();
    let len = minutes(next.total);
    let body = match (ended, en) {
        (Phase::Focus, false) => format!("Odak bitti. {len} mola başladı."),
        (Phase::Focus, true) => format!("Focus is over. {len} break started."),
        (Phase::Break, false) => format!("Mola bitti. {}. tur, {len} odak başladı.", next.round),
        (Phase::Break, true) => {
            format!("Break is over. Round {}, {len} focus started.", next.round)
        }
    };
    let title = match (ended, en) {
        (Phase::Focus, false) => "Mola zamanı",
        (Phase::Focus, true) => "Break time",
        (Phase::Break, false) => "Odak zamanı",
        (Phase::Break, true) => "Focus time",
    };
    (title.to_string(), body)
}

fn minutes(seconds: u32) -> String {
    let en = crate::i18n::english();
    match (seconds / 60, seconds % 60) {
        (0, s) if en => format!("{s} sec"),
        (m, 0) if en => format!("{m} min"),
        (m, s) if en => format!("{m} min {s} sec"),
        (0, s) => format!("{s} sn"),
        (m, 0) => format!("{m} dakika"),
        (m, s) => format!("{m} dk {s} sn"),
    }
}

#[cfg(test)]
mod tests {
    use super::{Mode, Phase, TimerState, advance, idle, minutes};

    fn pomodoro() -> TimerState {
        TimerState {
            mode: Mode::Pomodoro,
            round: 1,
            total: 1500,
            remaining_ms: 1_500_000,
            focus_secs: 1500,
            break_secs: 300,
            ..TimerState::default()
        }
    }

    #[test]
    fn pomodoro_cycles_focus_break_focus() {
        let mut s = pomodoro();
        advance(&mut s);
        assert_eq!((s.phase, s.round, s.total), (Phase::Break, 1, 300));
        assert_eq!(s.remaining_ms, 300_000);
        assert_eq!(s.alert_seq, 1);
        advance(&mut s);
        assert_eq!((s.phase, s.round, s.total), (Phase::Focus, 2, 1500));
        assert_eq!(s.alert_seq, 2);
        assert!(s.ends_at.is_none() && !s.finished);
    }

    #[test]
    fn idle_detection() {
        assert!(idle(&TimerState::default()));
        assert!(idle(&pomodoro()));
        let mut s = pomodoro();
        s.remaining_ms -= 1000;
        assert!(!idle(&s));
    }

    #[test]
    fn minute_labels() {
        assert_eq!(minutes(25 * 60), "25 dakika");
        assert_eq!(minutes(45), "45 sn");
        assert_eq!(minutes(90), "1 dk 30 sn");
    }
}
