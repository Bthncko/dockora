//! Ada (A3): İndirilenler klasöründeki sürmekte olan indirmeler ve biten dosyalar.
//!
//! Tarayıcılar indirirken geçici bir dosyaya yazar: Firefox `ad.uzantı.part`, Chrome / Edge
//! `ad.uzantı.crdownload` (ad henüz belli değilse `Unconfirmed 123.crdownload`). Başka
//! uygulamalar da `.tmp` dosyası büyütebilir. Klasör saniyede bir taranır (yalnızca geçici
//! uzantılı dosyaların boyutuna bakılır; bildirim aboneliği yok, hafif yoklama). Hız, son
//! birkaç saniyenin boyut farkından çıkar. Toplam boyut dosya sisteminden okunamaz (tarayıcı
//! önceden ayırmaz), bu yüzden ilerleme belirsizdir; `total` ileride bilinirse kullanılır.
//!
//! Geçici dosya kaybolunca: Firefox için `.part`'sız ad, diğerleri için yakın zamanda
//! yaratılmış, boyutu son görülene uyan dosya "indirildi" sayılır; bulunamazsa iptal edilmiş
//! demektir ve sessizce bırakılır. Biten dosyaların yolu burada tutulur; arayüz yalnızca bu
//! listedeki bir dosyayı açabilir / klasörde gösterebilir (`downloads_open`, `downloads_reveal`).
//!
//! Servis kapalı başlar (`services::sync_active`): ada ve indirme etkinliği açıkken çalışır.

use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::State;
use windows::Win32::UI::Shell::{FOLDERID_Downloads, KF_FLAG_DEFAULT, SHGetKnownFolderPath};

use super::runner;

pub const DOWNLOADS_CHANGED: &str = "downloads://changed";
const POLL: Duration = Duration::from_secs(1);
/// Hız bu pencerede (ms) ölçülür.
const SPEED_WINDOW_MS: u64 = 4_000;
/// `.part` / `.crdownload` dosyası bundan eskiyse (ve daha önce görülmediyse) artık yetim sayılır.
const STALE_MS: u64 = 120_000;
/// Bu kadar süre büyümeyen indirme "duraklatıldı" görünür.
const STALL_MS: u64 = 5_000;
/// Büyümesi kesilen `.tmp` dosyası bu süre sonra bırakılır.
const TMP_IDLE_MS: u64 = 6_000;
/// Gürültüyü önlemek için `.tmp` ancak bu boyuttan sonra gösterilir.
const TMP_MIN_BYTES: u64 = 1 << 20;
/// Biten dosyanın listede (ve açılabilir) kalma süresi.
const FINISHED_KEEP_MS: u64 = 5 * 60_000;
const FINISHED_MAX: usize = 3;
/// Biten dosyanın yaratılma / değişme zamanı için pay.
const CREATED_SLACK_MS: u64 = 5_000;
const RECENT_MS: u64 = 30_000;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Active {
    /// Gösterilecek ad; ad henüz bilinmiyorsa boş (arayüz "İndirme" yazar).
    pub name: String,
    pub bytes: u64,
    /// Bayt / saniye; duraklamışsa 0.
    pub speed: u64,
    /// Toplam boyut biliniyorsa; dosya sisteminden okunamadığı için çoğu zaman `None`.
    pub total: Option<u64>,
    pub paused: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Finished {
    pub name: String,
    pub path: String,
    pub size: u64,
    /// Bittiği an (Unix ms).
    pub at: u64,
}

#[derive(Debug, Clone, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DownloadsLive {
    pub active: Vec<Active>,
    /// Yeni biten önce.
    pub finished: Vec<Finished>,
    /// Her bitişte artar; arayüz kısa "İndirildi" haberini bundan tetikler.
    pub seq: u64,
}

pub type DownloadsService = runner::ServiceHandle<DownloadsLive, ()>;

// --- dosya sistemi ---------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Kind {
    Part,
    Crdownload,
    Tmp,
}

impl Kind {
    fn ext(self) -> &'static str {
        match self {
            Kind::Part => ".part",
            Kind::Crdownload => ".crdownload",
            Kind::Tmp => ".tmp",
        }
    }
}

fn kind_of(name: &str) -> Option<Kind> {
    let lower = name.to_lowercase();
    [Kind::Part, Kind::Crdownload, Kind::Tmp]
        .into_iter()
        .find(|k| lower.ends_with(k.ext()))
}

/// Klasördeki bir dosya (zamanlar Unix ms).
#[derive(Debug, Clone, PartialEq, Eq)]
struct Entry {
    name: String,
    size: u64,
    created: u64,
    modified: u64,
}

fn unix_ms(t: std::io::Result<SystemTime>) -> u64 {
    t.ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_millis() as u64)
}

fn entry_of(e: &std::fs::DirEntry) -> Option<Entry> {
    let meta = e.metadata().ok()?;
    meta.is_file().then(|| Entry {
        name: e.file_name().to_string_lossy().into_owned(),
        size: meta.len(),
        created: unix_ms(meta.created()),
        modified: unix_ms(meta.modified()),
    })
}

/// Geçici uzantılı dosyalar (yalnızca bunların meta verisi okunur).
fn scan_temps(dir: &Path) -> Vec<Entry> {
    let Ok(rd) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    rd.flatten()
        .filter(|e| kind_of(&e.file_name().to_string_lossy()).is_some())
        .filter_map(|e| entry_of(&e))
        .collect()
}

/// Geçici olmayan dosyalar; yalnızca bir indirme bitince, aday aramak için.
fn scan_finals(dir: &Path) -> Vec<Entry> {
    let Ok(rd) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    rd.flatten()
        .filter(|e| kind_of(&e.file_name().to_string_lossy()).is_none())
        .filter_map(|e| entry_of(&e))
        .collect()
}

fn downloads_dir() -> Option<PathBuf> {
    unsafe {
        let p = SHGetKnownFolderPath(&FOLDERID_Downloads, KF_FLAG_DEFAULT, None).ok()?;
        Some(PathBuf::from(crate::win::take_pwstr(p)))
    }
}

// --- izleyici --------------------------------------------------------------------------

struct Track {
    kind: Kind,
    first_seen: u64,
    last_size: u64,
    /// Boyutun en son arttığı an.
    last_growth: u64,
    /// Son birkaç saniyenin (an, boyut) örnekleri.
    samples: VecDeque<(u64, u64)>,
    /// `.tmp` için: büyüdüğü görüldü mü (görülmeden gösterilmez).
    grew: bool,
}

#[derive(Default)]
struct Tracker {
    tracked: HashMap<String, Track>,
    finished: Vec<Finished>,
    seq: u64,
}

/// "Unconfirmed 123.crdownload" gibi henüz adı belli olmayan dosya.
fn display_name(name: &str, kind: Kind) -> String {
    let stem = &name[..name.len() - kind.ext().len()];
    let unconfirmed = stem
        .strip_prefix("Unconfirmed ")
        .is_some_and(|r| !r.is_empty() && r.chars().all(|c| c.is_ascii_digit()));
    if kind == Kind::Crdownload && unconfirmed {
        String::new()
    } else {
        stem.to_string()
    }
}

fn speed_of(samples: &VecDeque<(u64, u64)>) -> u64 {
    let (Some(&(t0, s0)), Some(&(t1, s1))) = (samples.front(), samples.back()) else {
        return 0;
    };
    if t1 <= t0 {
        return 0;
    }
    s1.saturating_sub(s0) * 1000 / (t1 - t0)
}

impl Tracker {
    /// Bir yoklama: geçici dosyalar listesi; bir indirme bitmişse `finals` adaylar için çağrılır.
    fn update(
        &mut self,
        now: u64,
        dir: &Path,
        temps: &[Entry],
        finals: impl FnOnce() -> Vec<Entry>,
    ) -> DownloadsLive {
        // Mevcut dosyaları işle.
        for e in temps {
            let Some(kind) = kind_of(&e.name) else {
                continue;
            };
            match self.tracked.get_mut(&e.name) {
                Some(t) => {
                    if e.size > t.last_size {
                        t.last_growth = now;
                        t.grew = true;
                    }
                    t.last_size = e.size;
                    t.samples.push_back((now, e.size));
                    while t
                        .samples
                        .front()
                        .is_some_and(|s| now.saturating_sub(s.0) > SPEED_WINDOW_MS)
                    {
                        t.samples.pop_front();
                    }
                }
                None => {
                    // Yetim (eski) `.part` / `.crdownload` izlenmez; `.tmp` büyüyünce izlenir.
                    let fresh = now.saturating_sub(e.modified) <= STALE_MS;
                    if kind != Kind::Tmp && !fresh {
                        continue;
                    }
                    self.tracked.insert(
                        e.name.clone(),
                        Track {
                            kind,
                            first_seen: now,
                            last_size: e.size,
                            last_growth: now,
                            samples: VecDeque::from([(now, e.size)]),
                            grew: kind != Kind::Tmp,
                        },
                    );
                }
            }
        }

        // Kaybolanlar: bitti ya da iptal. Büyüyüp bırakılan `.tmp` de burada elenir.
        let gone: Vec<String> = self
            .tracked
            .iter()
            .filter(|(name, t)| {
                let present = temps.iter().any(|e| &e.name == *name);
                !present
                    || (t.kind == Kind::Tmp
                        && now.saturating_sub(t.last_growth) > TMP_IDLE_MS
                        && t.grew)
            })
            .map(|(n, _)| n.clone())
            .collect();
        if !gone.is_empty() {
            let finals = finals();
            for name in gone {
                let Some(t) = self.tracked.remove(&name) else {
                    continue;
                };
                // Hâlâ yerinde duran bırakılmış `.tmp` bitmiş sayılmaz.
                if temps.iter().any(|e| e.name == name) {
                    continue;
                }
                if let Some(f) = find_final(&name, &t, &finals, now) {
                    self.seq += 1;
                    self.finished.insert(
                        0,
                        Finished {
                            path: dir.join(&f.name).to_string_lossy().into_owned(),
                            name: f.name.clone(),
                            size: f.size,
                            at: now,
                        },
                    );
                }
            }
        }
        self.finished
            .retain(|f| now.saturating_sub(f.at) <= FINISHED_KEEP_MS);
        self.finished.truncate(FINISHED_MAX);

        // Önizlenecek etkin indirmeler (yaratılış sırasıyla).
        let mut active: Vec<(u64, Active)> = self
            .tracked
            .iter()
            .filter(|(_, t)| t.grew && (t.kind != Kind::Tmp || t.last_size >= TMP_MIN_BYTES))
            .map(|(name, t)| {
                let stalled = now.saturating_sub(t.last_growth) > STALL_MS;
                let speed = if stalled { 0 } else { speed_of(&t.samples) };
                (
                    t.first_seen,
                    Active {
                        name: display_name(name, t.kind),
                        bytes: t.last_size,
                        speed,
                        total: None,
                        paused: stalled,
                    },
                )
            })
            .collect();
        active.sort_by_key(|(first, a)| (*first, a.name.clone()));
        DownloadsLive {
            active: active.into_iter().map(|(_, a)| a).collect(),
            finished: self.finished.clone(),
            seq: self.seq,
        }
    }
}

/// Kaybolan geçici dosyanın biten halini bulur.
fn find_final(temp_name: &str, t: &Track, finals: &[Entry], now: u64) -> Option<Entry> {
    // Firefox: `ad.part` -> `ad`.
    if t.kind == Kind::Part {
        let target = &temp_name[..temp_name.len() - Kind::Part.ext().len()];
        if let Some(f) = finals.iter().find(|f| f.name == target) {
            return Some(f.clone());
        }
    }
    // Chrome / Edge ve `.tmp`: adı değişir; yaratılma zamanı ve boyutu uyan dosya.
    let slack = (t.last_size / 20).max(1 << 20);
    finals
        .iter()
        .filter(|f| {
            f.created + CREATED_SLACK_MS >= t.first_seen
                && now.saturating_sub(f.modified) <= RECENT_MS
                && f.size >= t.last_size
                && f.size <= t.last_size + slack
        })
        .min_by_key(|f| f.size - t.last_size)
        .cloned()
}

// --- servis ----------------------------------------------------------------------------

/// Servis kapalı başlar; `services::sync_active` açar / kapatır.
pub fn spawn(app: &tauri::AppHandle) {
    runner::spawn(
        app,
        "downloads",
        DOWNLOADS_CHANGED,
        POLL,
        DownloadsLive::default(),
        |_| {
            let dir = downloads_dir();
            let mut tracker = Tracker::default();
            move |_cmd: Option<()>| match &dir {
                Some(dir) => {
                    let temps = scan_temps(dir);
                    tracker.update(unix_ms(Ok(SystemTime::now())), dir, &temps, || {
                        scan_finals(dir)
                    })
                }
                None => DownloadsLive::default(),
            }
        },
    );
}

/// Yalnızca servisin "yeni indi" dediği dosyalar açılabilir.
fn finished_path(svc: &DownloadsService, path: &str) -> Result<PathBuf, String> {
    svc.get()
        .finished
        .iter()
        .find(|f| f.path == path)
        .map(|f| PathBuf::from(&f.path))
        .filter(|p| p.is_file())
        .ok_or_else(|| "dosya artık yok".to_string())
}

/// Ada: indirme durumu (`downloads://changed`).
#[tauri::command]
pub fn downloads_get(svc: State<DownloadsService>) -> DownloadsLive {
    svc.get()
}

/// Biten dosyayı varsayılan uygulamasıyla açar.
#[tauri::command]
pub fn downloads_open(svc: State<DownloadsService>, path: String) -> Result<(), String> {
    let p = finished_path(&svc, &path)?;
    super::launcher::open_uri(&p.to_string_lossy()).map_err(Into::into)
}

/// Biten dosyayı Gezgin'de seçili gösterir.
#[tauri::command]
pub fn downloads_reveal(svc: State<DownloadsService>, path: String) -> Result<(), String> {
    let p = finished_path(&svc, &path)?;
    super::launcher::shell_open(
        "explorer.exe",
        &format!("/select,\"{}\"", p.to_string_lossy()),
        "",
    )
    .map_err(Into::into)
}

#[cfg(test)]
mod tests {
    use super::*;

    const DIR: &str = "C:\\Dl";

    fn ent(name: &str, size: u64, created: u64, modified: u64) -> Entry {
        Entry {
            name: name.into(),
            size,
            created,
            modified,
        }
    }

    fn tick(tr: &mut Tracker, now: u64, temps: &[Entry], finals: Vec<Entry>) -> DownloadsLive {
        tr.update(now, Path::new(DIR), temps, move || finals)
    }

    #[test]
    fn kinds_and_names() {
        assert_eq!(kind_of("a.zip.PART"), Some(Kind::Part));
        assert_eq!(kind_of("a.crdownload"), Some(Kind::Crdownload));
        assert_eq!(kind_of("a.zip"), None);
        assert_eq!(
            display_name("Unconfirmed 123.crdownload", Kind::Crdownload),
            ""
        );
        assert_eq!(
            display_name("setup.exe.crdownload", Kind::Crdownload),
            "setup.exe"
        );
        assert_eq!(display_name("big.iso.part", Kind::Part), "big.iso");
    }

    #[test]
    fn clock_going_backwards_does_not_panic() {
        let mut tr = Tracker::default();
        let t0 = 1_000_000;
        tick(&mut tr, t0, &[ent("a.iso.part", 10, t0, t0)], vec![]);
        // Saat geri alındı (NTP / elle): çıkarma taşmaz.
        let s = tick(&mut tr, t0 - 5000, &[ent("a.iso.part", 20, t0, t0)], vec![]);
        assert_eq!(s.active.len(), 1);
        assert!(!s.active[0].paused);
    }

    #[test]
    fn speed_and_completion_firefox() {
        let mut tr = Tracker::default();
        let t0 = 1_000_000;
        let s = tick(&mut tr, t0, &[ent("big.iso.part", 1000, t0, t0)], vec![]);
        assert_eq!(s.active.len(), 1);
        // Henüz büyümedi: ilk örnekte hız 0.
        assert_eq!(s.active[0].speed, 0);
        let s = tick(
            &mut tr,
            t0 + 1000,
            &[ent("big.iso.part", 3_000_000, t0, t0 + 1000)],
            vec![],
        );
        assert_eq!(s.active[0].name, "big.iso");
        assert!(s.active[0].speed > 2_000_000);
        assert!(!s.active[0].paused);
        assert_eq!(s.active[0].total, None);
        // Dosya `.part`sız adla belirdi.
        let s = tick(
            &mut tr,
            t0 + 2000,
            &[],
            vec![ent("big.iso", 3_500_000, t0, t0 + 1900)],
        );
        assert!(s.active.is_empty());
        assert_eq!(s.seq, 1);
        assert_eq!(s.finished[0].name, "big.iso");
        assert_eq!(s.finished[0].path, "C:\\Dl\\big.iso");
    }

    #[test]
    fn chrome_rename_matches_by_size_and_creation() {
        let mut tr = Tracker::default();
        let t0 = 500_000_000;
        tick(
            &mut tr,
            t0,
            &[ent("Unconfirmed 7.crdownload", 500, t0, t0)],
            vec![],
        );
        tick(
            &mut tr,
            t0 + 1000,
            &[ent("Unconfirmed 7.crdownload", 800_000, t0, t0 + 1000)],
            vec![],
        );
        let finals = vec![
            // Eski, ilgisiz dosya.
            ent("old.zip", 800_000, t0 - 90_000_000, t0 - 90_000_000),
            ent("setup.exe", 810_000, t0, t0 + 1500),
        ];
        let s = tick(&mut tr, t0 + 2000, &[], finals);
        assert_eq!(s.finished.len(), 1);
        assert_eq!(s.finished[0].name, "setup.exe");
    }

    #[test]
    fn cancelled_download_leaves_no_trace() {
        let mut tr = Tracker::default();
        let t0 = 9_000_000;
        tick(&mut tr, t0, &[ent("x.crdownload", 100, t0, t0)], vec![]);
        let s = tick(
            &mut tr,
            t0 + 1000,
            &[],
            vec![ent("unrelated.txt", 5, t0 - 999_999, t0 - 999_999)],
        );
        assert!(s.finished.is_empty());
        assert_eq!(s.seq, 0);
    }

    #[test]
    fn stale_leftover_and_stalled() {
        let mut tr = Tracker::default();
        let now = 100_000_000;
        // Aylar önceki yetim dosya gösterilmez.
        let s = tick(
            &mut tr,
            now,
            &[ent("old.part", 10, 0, now - 50_000_000)],
            vec![],
        );
        assert!(s.active.is_empty());
        // Yeni dosya görülür; büyümeyince duraklatıldı.
        tick(&mut tr, now, &[ent("a.part", 10, now, now)], vec![]);
        let s = tick(&mut tr, now + 8_000, &[ent("a.part", 10, now, now)], vec![]);
        assert!(s.active[0].paused);
        assert_eq!(s.active[0].speed, 0);
    }

    #[test]
    fn tmp_needs_growth_and_size() {
        let mut tr = Tracker::default();
        let t0 = 2_000_000;
        let s = tick(&mut tr, t0, &[ent("a.tmp", 2 << 20, t0, t0)], vec![]);
        assert!(s.active.is_empty(), "büyümesi görülmeden gösterilmez");
        let s = tick(
            &mut tr,
            t0 + 1000,
            &[ent("a.tmp", 4 << 20, t0, t0 + 1000)],
            vec![],
        );
        assert_eq!(s.active.len(), 1);
        let s = tick(&mut tr, t0 + 2000, &[ent("small.tmp", 10, t0, t0)], vec![]);
        assert!(s.active.is_empty() || s.active.iter().all(|a| a.bytes >= TMP_MIN_BYTES));
    }

    #[test]
    fn finished_expire_and_cap() {
        let mut tr = Tracker::default();
        let t0 = 7_000_000;
        for i in 0..5u64 {
            let n = format!("f{i}.bin.part");
            let at = t0 + i * 2000;
            tick(&mut tr, at, &[ent(&n, 100, at, at)], vec![]);
            tick(
                &mut tr,
                at + 1000,
                &[],
                vec![ent(&format!("f{i}.bin"), 100, at, at)],
            );
        }
        let s = tick(&mut tr, t0 + 11_000, &[], vec![]);
        assert_eq!(s.finished.len(), FINISHED_MAX);
        assert_eq!(s.finished[0].name, "f4.bin");
        let s = tick(&mut tr, t0 + FINISHED_KEEP_MS + 20_000, &[], vec![]);
        assert!(s.finished.is_empty());
    }

    #[test]
    fn scan_reads_real_folder() {
        let dir = std::env::temp_dir().join(format!("akilli-dock-dl-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("a.zip.part"), vec![0u8; 1234]).unwrap();
        std::fs::write(dir.join("b.crdownload"), b"x").unwrap();
        std::fs::write(dir.join("c.pdf"), b"yy").unwrap();
        std::fs::create_dir_all(dir.join("klasor.tmp")).unwrap();
        let mut temps = scan_temps(&dir);
        temps.sort_by(|a, b| a.name.cmp(&b.name));
        assert_eq!(
            temps.iter().map(|e| e.name.as_str()).collect::<Vec<_>>(),
            ["a.zip.part", "b.crdownload"]
        );
        assert_eq!(temps[0].size, 1234);
        let finals = scan_finals(&dir);
        assert_eq!(finals.len(), 1);
        assert_eq!(finals[0].name, "c.pdf");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn state_serializes_camel_case() {
        let v = serde_json::to_value(DownloadsLive {
            active: vec![Active {
                name: "a".into(),
                bytes: 1,
                speed: 2,
                total: None,
                paused: false,
            }],
            ..Default::default()
        })
        .unwrap();
        assert_eq!(v["active"][0]["speed"], 2);
        assert!(v["active"][0]["total"].is_null());
        assert_eq!(v["seq"], 0);
    }
}
