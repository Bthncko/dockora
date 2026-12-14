//! Kronometre (A1). Durum Rust'ta: sayfa yenilense de sürer; sayfa her saniye olay
//! beklemez, çalışırken başlangıç anından (`startedAt`, Unix ms) kendi hesaplar.

use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::{AppHandle, Emitter};

pub const STOPWATCH_CHANGED: &str = "stopwatch://changed";

#[derive(Debug, Clone, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StopwatchState {
    /// Durdurulmuşken (ve çalışmadan önce) biriken süre (ms).
    pub elapsed_ms: u64,
    /// Çalışırken başlangıç anı (Unix ms; devam edilmişse duraklamalar düşülmüş).
    pub started_at: Option<u64>,
}

static STATE: Mutex<StopwatchState> = Mutex::new(StopwatchState {
    elapsed_ms: 0,
    started_at: None,
});
static APP: OnceLock<AppHandle> = OnceLock::new();

pub fn init(app: &AppHandle) {
    let _ = APP.set(app.clone());
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

fn update(f: impl FnOnce(&mut StopwatchState)) {
    let next = {
        let mut s = STATE.lock().unwrap_or_else(|e| e.into_inner());
        f(&mut s);
        s.clone()
    };
    if let Some(app) = APP.get() {
        let _ = app.emit(STOPWATCH_CHANGED, &next);
    }
}

pub fn get() -> StopwatchState {
    STATE.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

/// Başlatır ya da kaldığı yerden sürdürür.
pub fn start() {
    update(|s| resume_at(s, now_ms()));
}

pub fn pause() {
    update(|s| pause_at(s, now_ms()));
}

pub fn reset() {
    update(|s| *s = StopwatchState::default());
}

fn resume_at(s: &mut StopwatchState, now: u64) {
    if s.started_at.is_none() {
        s.started_at = Some(now.saturating_sub(s.elapsed_ms));
    }
}

fn pause_at(s: &mut StopwatchState, now: u64) {
    if let Some(start) = s.started_at.take() {
        s.elapsed_ms = now.saturating_sub(start);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pause_and_resume_keep_elapsed() {
        let mut s = StopwatchState::default();
        resume_at(&mut s, 10_000);
        assert_eq!(s.started_at, Some(10_000));
        pause_at(&mut s, 15_000);
        assert_eq!((s.elapsed_ms, s.started_at), (5_000, None));
        // Duraklamadan sonra devam: duraklama süresi sayılmaz.
        resume_at(&mut s, 100_000);
        assert_eq!(s.started_at, Some(95_000));
        pause_at(&mut s, 101_000);
        assert_eq!(s.elapsed_ms, 6_000);
        // Çalışırken tekrar başlatmak bir şey değiştirmez.
        resume_at(&mut s, 200_000);
        resume_at(&mut s, 300_000);
        assert_eq!(s.started_at, Some(194_000));
    }
}
