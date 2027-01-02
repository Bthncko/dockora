//! Açık Claude Code oturumları: biri izin ya da cevap bekliyor mu, biten iş görüldü mü.
//!
//! Doğrulananlar (2027-01-01, Claude Code 2.1.358; terminal ve VS Code eklentisi):
//! - Her açık oturum `~/.claude/sessions/<pid>.json` yazar: `status` ("busy" | "waiting" |
//!   "idle"), `waitingFor` ("permission prompt", "input needed"...), `statusUpdatedAt`, `cwd`,
//!   `sessionId` (kayıt dosyasının adı). Değerler `claude agents --json` belgesindekilerle aynı;
//!   dosyanın kendisi belgelenmemiş: biçim değişirse yalnız "bekliyor" hâli görünmez olur.
//! - Zorla kapatılan oturumun dosyası geride kalır → işlemin yaşadığına da bakılır.
//! - Aynı klasördeki `.key` dosyaları hiç açılmaz.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::Value;
use windows::Win32::Foundation::CloseHandle;
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS,
};

use crate::win::dir_watch::DirWatch;
use crate::win::focus;

use super::windows_list::process_image;

/// Klasörde değişiklik bildirilmese de bu sıklıkla yeniden okunur.
const RESCAN: Duration = Duration::from_secs(30);
/// Bundan uzun süren bekleme ve görülmemiş "bitti" işareti artık gösterilmez.
const STALE_MS: i64 = 2 * 3_600_000;
/// Claude en az bu kadar çalıştıysa bitince işaret kalır (TS `CHEER_AFTER_MS` ile aynı).
const MARK_AFTER_MS: i64 = 8_000;

#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum WaitKind {
    /// Bir aracı çalıştırmak için izin.
    Permission,
    /// Soru ya da başka bir pencere: kullanıcının cevabı.
    Answer,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Waiting {
    pub kind: WaitKind,
    /// Beklemenin başladığı an (epoch ms).
    pub since: i64,
    /// Claude'un penceresi önde değil: kullanıcı soruyu görmüyor.
    pub away: bool,
}

#[derive(Debug, Clone, PartialEq)]
struct Session {
    pid: u32,
    id: String,
    project: Option<String>,
    /// `status` "waiting" ise türü ve başladığı an.
    waiting: Option<(WaitKind, i64)>,
}

fn parse(v: &Value) -> Option<Session> {
    let waiting = (v["status"].as_str() == Some("waiting")).then(|| {
        let kind = match v["waitingFor"].as_str() {
            Some("input needed" | "dialog open") => WaitKind::Answer,
            _ => WaitKind::Permission,
        };
        (kind, v["statusUpdatedAt"].as_i64().unwrap_or_default())
    });
    Some(Session {
        pid: u32::try_from(v["pid"].as_u64()?).ok()?,
        id: v["sessionId"].as_str().unwrap_or_default().to_owned(),
        project: v["cwd"].as_str().and_then(folder_name),
        waiting,
    })
}

/// Yolun son klasörü.
pub fn folder_name(path: &str) -> Option<String> {
    let name = path.rsplit(['\\', '/']).find(|s| !s.is_empty())?;
    Some(name.to_owned())
}

/// Oturum dosyaları; yalnızca klasör değişince yeniden okunur.
#[derive(Default)]
pub struct Sessions {
    watch: Option<DirWatch>,
    read_at: Option<Instant>,
    list: Vec<Session>,
    /// Pencere sahibi olabilecek işlemler (pid → kendisi ve üstleri).
    owners: HashMap<u32, HashSet<u32>>,
}

impl Sessions {
    pub fn refresh(&mut self, dir: &Path) {
        // İzleme okumadan önce sıfırlanır: arada yazılan kaçmasın.
        let changed = self.watch.as_ref().and_then(DirWatch::changed);
        if changed.is_none() {
            self.watch = DirWatch::new(dir);
        }
        let due = self.read_at.is_none_or(|t| t.elapsed() >= RESCAN);
        if !due && changed == Some(false) {
            return;
        }
        let (list, complete) = read_all(dir);
        self.list = list;
        // Yazılırken okunan dosya: bir sonraki turda yeniden.
        self.read_at = complete.then(Instant::now);
        let list = &self.list;
        self.owners
            .retain(|pid, _| list.iter().any(|s| s.pid == *pid));
    }

    /// Kullanıcıyı bekleyen oturum (birden çoksa en yenisi) ve klasörünün adı.
    pub fn waiting(&mut self, now: i64) -> Option<(Waiting, Option<String>)> {
        let (pid, kind, since, project) = self
            .list
            .iter()
            .filter_map(|s| {
                let (kind, since) = s.waiting?;
                let live = now - since <= STALE_MS && is_claude(s.pid);
                live.then(|| (s.pid, kind, since, s.project.clone()))
            })
            .max_by_key(|(_, _, since, _)| *since)?;
        let away = !self.in_front(pid);
        Some((Waiting { kind, since, away }, project))
    }

    /// Kaydın oturumu (`projects/<klasör>/<oturum>.jsonl`) öndeki pencerede mi.
    pub fn log_in_front(&mut self, log: &Path) -> bool {
        let id = log.file_stem().and_then(|s| s.to_str());
        let pid = self.list.iter().find(|s| Some(s.id.as_str()) == id);
        pid.map(|s| s.pid).is_some_and(|pid| self.in_front(pid))
    }

    /// Claude bir terminalin ya da düzenleyicinin altında çalışır: pencere üst işlemlerindendir.
    fn in_front(&mut self, pid: u32) -> bool {
        let front = focus::window_pid(focus::foreground());
        self.owners
            .entry(pid)
            .or_insert_with(|| ancestors(pid, &process_table()))
            .contains(&front)
    }
}

/// Klasördeki oturumlar; `false`: en az biri okunamadı.
fn read_all(dir: &Path) -> (Vec<Session>, bool) {
    let mut out = Vec::new();
    let mut complete = true;
    for path in fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
    {
        if path.extension().is_none_or(|e| e != "json") {
            continue;
        }
        let json = fs::read(&path)
            .ok()
            .and_then(|b| serde_json::from_slice::<Value>(&b).ok());
        match json {
            Some(v) => out.extend(parse(&v)),
            None => complete = false,
        }
    }
    (out, complete)
}

/// İşlem yaşıyor ve kimliği başka bir programa geçmemiş.
fn is_claude(pid: u32) -> bool {
    process_image(pid).is_some_and(|exe| {
        let exe = exe.rsplit('\\').next().unwrap_or_default().to_lowercase();
        ["claude", "node", "bun"].iter().any(|n| exe.starts_with(n))
    })
}

/// pid → (üst işlem, exe adı küçük harf)
type ProcessTable = HashMap<u32, (u32, String)>;

fn process_table() -> ProcessTable {
    let mut out = HashMap::new();
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return out;
        };
        let mut entry = PROCESSENTRY32W {
            dwSize: size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        let mut more = Process32FirstW(snap, &mut entry).is_ok();
        while more {
            let name = &entry.szExeFile;
            let end = name.iter().position(|&c| c == 0).unwrap_or(name.len());
            let name = String::from_utf16_lossy(&name[..end]).to_lowercase();
            out.insert(entry.th32ProcessID, (entry.th32ParentProcessID, name));
            more = Process32NextW(snap, &mut entry).is_ok();
        }
        let _ = CloseHandle(snap);
    }
    out
}

/// İşlemin kendisi ve üstleri; Gezgin'de ve dock'un kendisinde durur (ikisi de program
/// başlatır: pencereleri Claude'un penceresi sayılmaz).
fn ancestors(pid: u32, table: &ProcessTable) -> HashSet<u32> {
    let mut out = HashSet::new();
    let mut at = pid;
    while let Some((parent, name)) = table.get(&at) {
        if name == "explorer.exe" || at == std::process::id() || !out.insert(at) {
            break;
        }
        at = *parent;
    }
    out
}

/// Biten işin "görülmedi" işareti.
#[derive(Default)]
pub struct DoneMark {
    /// Çalışmaya başladığı an.
    since: Option<i64>,
    /// Bitti ve henüz görülmedi.
    at: Option<i64>,
}

impl DoneMark {
    /// Claude çalışıyor ya da bekliyor: eski işaret düşer (kullanıcı oturuma dönmüş).
    pub fn busy(&mut self, now: i64) {
        self.since.get_or_insert(now);
        self.at = None;
    }

    /// Cevap tamamlandı; aynı bitiş için birkaç kez çağrılabilir.
    pub fn done(&mut self, now: i64) {
        if let Some(since) = self.since.take()
            && now - since >= MARK_AFTER_MS
        {
            self.at = Some(now);
        }
    }

    /// Kullanıcı durdurdu: haber verilecek bir şey yok.
    pub fn stopped(&mut self) {
        *self = Self::default();
    }

    pub fn seen(&mut self) {
        self.at = None;
    }

    pub fn unseen(&self, now: i64) -> bool {
        self.at.is_some_and(|at| now - at <= STALE_MS)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn session_status() {
        let s = |status: &str, what: Option<&str>| {
            parse(
                &json!({"pid": 7, "sessionId": "a", "cwd": "C:\\dev\\task-bar",
                "status": status, "waitingFor": what, "statusUpdatedAt": 5}),
            )
            .unwrap()
        };
        let p = s("waiting", Some("permission prompt"));
        assert_eq!(p.waiting, Some((WaitKind::Permission, 5)));
        assert_eq!(p.project.as_deref(), Some("task-bar"));
        let q = s("waiting", Some("input needed"));
        assert_eq!(q.waiting, Some((WaitKind::Answer, 5)));
        assert_eq!(s("busy", None).waiting, None);
        assert_eq!(s("idle", None).waiting, None);
        // Eski sürüm: durum alanı yok. Tanınmayan içerik: yok sayılır.
        assert_eq!(parse(&json!({"pid": 7})).unwrap().waiting, None);
        assert_eq!(parse(&json!({"x": 1})), None);
    }

    #[test]
    fn reads_only_session_files_and_skips_dead_ones() {
        let dir = std::env::temp_dir().join(format!("dockora-oturum-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let body = |pid: u32| {
            json!({"pid": pid, "status": "waiting", "waitingFor": "permission prompt",
                "statusUpdatedAt": 1_000})
            .to_string()
        };
        fs::write(dir.join("1.json"), body(u32::MAX - 1)).unwrap();
        fs::write(dir.join("1.gizli.key"), "okunmaz").unwrap();
        let mut s = Sessions::default();
        s.refresh(&dir);
        assert_eq!(s.list.len(), 1);
        // İşlem yok: geride kalan dosya "bekliyor" saydırmaz.
        assert_eq!(s.waiting(2_000), None);
        fs::write(dir.join("2.json"), "{yarım").unwrap();
        assert!(!read_all(&dir).1);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn window_owner_chain_stops_at_explorer() {
        let t: ProcessTable = [
            (10, (9, "claude.exe".to_owned())),
            (9, (8, "pwsh.exe".to_owned())),
            (8, (4, "windowsterminal.exe".to_owned())),
            (4, (1, "explorer.exe".to_owned())),
            // Kimliği yeniden kullanılmış üst işlem: döngü.
            (20, (21, "a.exe".to_owned())),
            (21, (20, "b.exe".to_owned())),
            // Dock'tan açılan düzenleyici.
            (30, (std::process::id(), "code.exe".to_owned())),
            (std::process::id(), (4, "akilli-dock.exe".to_owned())),
        ]
        .into();
        assert_eq!(ancestors(10, &t), HashSet::from([10, 9, 8]));
        assert_eq!(ancestors(20, &t), HashSet::from([20, 21]));
        assert_eq!(ancestors(30, &t), HashSet::from([30]));
        assert!(ancestors(99, &t).is_empty());
    }

    #[test]
    fn done_mark_stays_until_seen() {
        let mut m = DoneMark::default();
        // Kısa cevap işaret bırakmaz.
        m.busy(0);
        m.done(3_000);
        assert!(!m.unseen(3_000));
        m.busy(10_000);
        m.done(30_000);
        m.done(32_000);
        assert!(m.unseen(600_000));
        m.seen();
        m.done(34_000);
        assert!(!m.unseen(34_000));
        // Yeni iş işareti düşürür; eskiyen de gösterilmez.
        m.busy(40_000);
        m.done(60_000);
        assert!(!m.unseen(60_000 + STALE_MS + 1));
        m.busy(70_000);
        assert!(!m.unseen(70_000));
        m.stopped();
        m.done(90_000);
        assert!(!m.unseen(90_000));
    }

    /// Bu makinede (yerel deneme): açık oturumlar ve bekleyen var mı, 20 sn izler.
    #[test]
    #[ignore]
    fn watches_real_sessions() {
        let home = std::env::var("USERPROFILE").unwrap();
        let dir = Path::new(&home).join(".claude").join("sessions");
        let mut s = Sessions::default();
        let mut last = None;
        for _ in 0..40 {
            s.refresh(&dir);
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_millis() as i64;
            let w = s.waiting(now);
            if last.as_ref() != Some(&w) {
                println!(
                    "{} oturum, bekleyen: {w:?}, üstleri: {:?}",
                    s.list.len(),
                    s.owners
                );
                last = Some(w);
            }
            std::thread::sleep(Duration::from_millis(500));
        }
    }
}
