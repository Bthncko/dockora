//! Sistem olayı algılayıcısı: internet koptu / geri geldi.
//!
//! Kendi iş parçacığı + `NetworkInformation::NetworkStatusChanged` (radios servisi
//! widget yoksa çalışmaz). Kopma 4 sn boyunca sürerse onaylanır (Wi-Fi gezinmesi,
//! yeniden bağlanma titremesi); "geri geldi" kartı yalnızca "koptu" gösterildiyse
//! çıkar. Giriş sayfalı (captive portal) ağ `ConstrainedInternetAccess` olduğu için
//! kopuk sayılmaz; yalnızca bağlantı profillerinin seviyesine bakılır (VPN / sanal
//! bağdaştırıcı ayrı profil olsa da internet profilini değiştirmez).

use std::sync::Mutex;
use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::time::{Duration, Instant};

use tauri::AppHandle;
use windows::Networking::Connectivity::{
    NetworkConnectivityLevel, NetworkInformation, NetworkStatusChangedEventHandler,
};

use super::{Card, Kind};

/// Kopmanın onaylanması için gereken süre.
const CONFIRM: Duration = Duration::from_secs(4);
/// Bildirim kaçarsa yedek okuma.
const BACKUP: Duration = Duration::from_secs(30);

enum Msg {
    Wake,
    Stop,
}

static HANDLE: Mutex<Option<Sender<Msg>>> = Mutex::new(None);

/// `flyouts.system.network` açılınca çağrılır.
pub fn start(app: &AppHandle) {
    let mut slot = HANDLE.lock().unwrap_or_else(|e| e.into_inner());
    if slot.is_some() {
        return;
    }
    let (tx, rx) = mpsc::channel();
    *slot = Some(tx.clone());
    let app = app.clone();
    let spawned = std::thread::Builder::new()
        .name("sys-network".into())
        .spawn(move || run(&app, tx, rx));
    if let Err(err) = spawned {
        eprintln!("[sys_events/network] iş parçacığı açılamadı: {err}");
        *slot = None;
    }
}

/// Ayar kapanınca: abonelik silinir, iş parçacığı çıkar.
pub fn stop() {
    if let Some(tx) = HANDLE.lock().unwrap_or_else(|e| e.into_inner()).take() {
        let _ = tx.send(Msg::Stop);
    }
}

/// Bir bağlantı profilinin seviyesi (WinRT'den bağımsız, sınanabilir).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Level {
    None,
    Local,
    Constrained,
    Internet,
}

impl Level {
    fn of(level: NetworkConnectivityLevel) -> Self {
        if level == NetworkConnectivityLevel::InternetAccess {
            Level::Internet
        } else if level == NetworkConnectivityLevel::ConstrainedInternetAccess {
            Level::Constrained
        } else if level == NetworkConnectivityLevel::LocalAccess {
            Level::Local
        } else {
            Level::None
        }
    }

    fn reaches_internet(self) -> bool {
        matches!(self, Level::Internet | Level::Constrained)
    }
}

/// İnternet var mı: internet profili ya da herhangi bir profil internete (veya giriş
/// sayfasına) ulaşıyorsa evet. Profil hiç yoksa hayır.
fn is_up(internet_profile: Option<Level>, all: &[Level]) -> bool {
    internet_profile.is_some_and(Level::reaches_internet)
        || all.iter().any(|l| l.reaches_internet())
}

/// Anlık durum ve (varsa) ağ adı; okunamazsa `None` (durum bilinmiyor, değişmez sayılır).
fn read() -> Option<(bool, String)> {
    let profile = NetworkInformation::GetInternetConnectionProfile().ok();
    let level = profile
        .as_ref()
        .and_then(|p| p.GetNetworkConnectivityLevel().ok())
        .map(Level::of);
    let all: Vec<Level> = NetworkInformation::GetConnectionProfiles()
        .ok()?
        .into_iter()
        .filter_map(|p| p.GetNetworkConnectivityLevel().ok())
        .map(Level::of)
        .collect();
    let name = profile
        .and_then(|p| p.ProfileName().ok())
        .map(|n| n.to_string())
        .unwrap_or_default();
    Some((is_up(level, &all), name))
}

/// Kopma onay makinesi.
struct Tracker {
    /// Onaylanmış durum (kopuk değilse `true`).
    up: bool,
    /// "Koptu" kartı gösterildi (geri geldi kartının koşulu).
    shown_down: bool,
    /// Kopukluğun ilk görüldüğü an (onay bekleniyor).
    down_since: Option<Instant>,
}

#[derive(Debug, PartialEq, Eq)]
enum Event {
    Down,
    Back,
}

impl Tracker {
    fn new(up: bool) -> Self {
        Self {
            up,
            shown_down: false,
            down_since: None,
        }
    }

    fn update(&mut self, up_now: bool, now: Instant) -> Option<Event> {
        if up_now {
            self.down_since = None;
            if !self.up {
                self.up = true;
                if std::mem::take(&mut self.shown_down) {
                    return Some(Event::Back);
                }
            }
            return None;
        }
        if !self.up {
            return None;
        }
        let since = *self.down_since.get_or_insert(now);
        if now.duration_since(since) >= CONFIRM {
            self.up = false;
            self.shown_down = true;
            self.down_since = None;
            return Some(Event::Down);
        }
        None
    }

    /// Bir sonraki okumaya kadar bekleme: onay bekliyorsa kalan süre, yoksa yedek aralık.
    fn wait(&self, now: Instant) -> Duration {
        match self.down_since {
            Some(since) => (since + CONFIRM)
                .saturating_duration_since(now)
                .max(Duration::from_millis(50)),
            None => BACKUP,
        }
    }
}

fn run(app: &AppHandle, tx: Sender<Msg>, rx: mpsc::Receiver<Msg>) {
    let token: Option<i64> = NetworkInformation::NetworkStatusChanged(
        &NetworkStatusChangedEventHandler::new(move |_| {
            let _ = tx.send(Msg::Wake);
            Ok(())
        }),
    )
    .map_err(|e| eprintln!("[sys_events/network] ağ bildirimi kaydedilemedi: {e}"))
    .ok();
    let mut tracker = read().map(|(up, _)| Tracker::new(up));
    loop {
        let wait = tracker.as_ref().map_or(BACKUP, |t| t.wait(Instant::now()));
        match rx.recv_timeout(wait) {
            Ok(Msg::Stop) | Err(RecvTimeoutError::Disconnected) => break,
            Ok(Msg::Wake) | Err(RecvTimeoutError::Timeout) => {}
        }
        let Some((up, name)) = read() else { continue };
        let t = tracker.get_or_insert_with(|| Tracker::new(up));
        match t.update(up, Instant::now()) {
            Some(Event::Down) => {
                Card::new(Kind::Network, false).show(app);
            }
            Some(Event::Back) => {
                Card::new(Kind::Network, true).detail(name).show(app);
            }
            None => {}
        }
    }
    if let Some(token) = token {
        let _ = NetworkInformation::RemoveNetworkStatusChanged(token);
    }
}

#[cfg(test)]
mod tests {
    use super::{CONFIRM, Event, Level, Tracker, is_up};
    use std::time::{Duration, Instant};

    #[test]
    fn captive_portal_and_vpn_are_not_down() {
        assert!(is_up(Some(Level::Internet), &[Level::Internet]));
        assert!(is_up(Some(Level::Constrained), &[Level::Constrained]));
        assert!(
            is_up(None, &[Level::Local, Level::Constrained]),
            "giriş sayfası"
        );
        assert!(!is_up(None, &[]));
        assert!(!is_up(Some(Level::Local), &[Level::Local, Level::None]));
    }

    #[test]
    fn drop_needs_confirmation_and_back_needs_shown_down() {
        let t0 = Instant::now();
        let s = Duration::from_secs;
        let mut t = Tracker::new(true);
        assert_eq!(t.update(false, t0), None);
        assert!(t.wait(t0 + s(1)) <= CONFIRM);
        assert_eq!(t.update(false, t0 + s(2)), None);
        // Titreme: 2 sn sonra geri geldi, kart yok.
        assert_eq!(t.update(true, t0 + s(3)), None);
        // Gerçek kopma.
        assert_eq!(t.update(false, t0 + s(10)), None);
        assert_eq!(t.update(false, t0 + s(14)), Some(Event::Down));
        assert_eq!(t.update(false, t0 + s(20)), None, "tekrar etmez");
        assert_eq!(t.update(true, t0 + s(21)), Some(Event::Back));
        assert_eq!(t.update(true, t0 + s(22)), None);
    }

    #[test]
    fn starting_offline_shows_no_back_card() {
        let t0 = Instant::now();
        let mut t = Tracker::new(false);
        assert_eq!(t.update(false, t0), None);
        assert_eq!(t.update(true, t0 + Duration::from_secs(5)), None);
    }
}
