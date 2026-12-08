//! Kendi tepsimize gelmemiş simgeleri Windows'tan bulur.
//!
//! Bazı uygulamalar (Spotify, NVIDIA, Java, Wallpaper Engine) "TaskbarCreated"
//! yayınına simgesini yeniden ekleyerek yanıt vermiyor; dock'tan önce açıldılarsa
//! `tray_host` onları hiç görmez. Simge Explorer'da kayıtlıdır:
//! - `HKCU\Control Panel\NotifyIconSettings`: şimdiye dek görülmüş her simgenin exe
//!   yolu, uID / GUID'i, ilk ipucu ve resmi (PNG).
//! - `Shell_NotifyIconGetRect`: simge şu an gerçekten kayıtlıysa başarılı döner
//!   (Windows tepsisi hiç açılmamış olsa da).
//!
//! Geri çağırma iletisi bilinmediği için bu simgelere tıklama Windows'un
//! tepsisindeki öğe üzerinden yapılır (`tray::click_icon`).

use std::collections::HashMap;

use base64::Engine;
use windows::Win32::Foundation::{CloseHandle, HWND};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS,
};
use windows::Win32::System::Threading::GetCurrentProcessId;
use windows::Win32::UI::Shell::{NOTIFYICONIDENTIFIER, Shell_NotifyIconGetRect};
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowExW, GetWindowThreadProcessId, HWND_MESSAGE,
};
use windows::core::{GUID, PCWSTR};
use windows_registry::{CURRENT_USER, Key};

const SETTINGS: &str = r"Control Panel\NotifyIconSettings";

pub struct Found {
    /// GUID'li simgede sahibi bilinmez: 0.
    pub hwnd: u32,
    pub uid: u32,
    pub guid: GUID,
    pub tip: String,
    pub icon: Option<String>,
}

/// Explorer'da şu an kayıtlı simgeler (Explorer'ın kendi simgeleri ve dock hariç).
/// `None`: kayıt defteri okunamadı.
pub fn registered() -> Option<Vec<Found>> {
    let settings = CURRENT_USER.open(SETTINGS).ok()?;
    let windows = windows_by_exe();
    let mut out: Vec<Found> = Vec::new();
    for name in settings.keys().ok()? {
        let Ok(key) = settings.open(&name) else {
            continue;
        };
        let exe = leaf(&key.get_string("ExecutablePath").unwrap_or_default());
        let Some(owners) = windows.get(&exe) else {
            continue;
        };
        let guid = key
            .get_string("IconGuid")
            .ok()
            .and_then(|g| GUID::try_from(g.trim_matches(['{', '}'])).ok())
            .filter(|g| *g != GUID::zeroed());
        let hit = match (guid, key.get_u32("UID")) {
            (Some(g), _) => exists(HWND::default(), 0, g).then_some((0, 0, g)),
            (None, Ok(uid)) => owners
                .iter()
                .find(|h| exists(**h, uid, GUID::zeroed()))
                .map(|h| (h.0 as usize as u32, uid, GUID::zeroed())),
            _ => None,
        };
        let Some((hwnd, uid, guid)) = hit else {
            continue;
        };
        // Aynı exe'nin eski sürümlerinin kayıtları aynı simgeyi yeniden bulabilir.
        if out
            .iter()
            .any(|f| f.hwnd == hwnd && f.uid == uid && f.guid == guid)
        {
            continue;
        }
        out.push(Found {
            hwnd,
            uid,
            guid,
            tip: key
                .get_string("InitialTooltip")
                .ok()
                .filter(|t| !t.trim().is_empty())
                .unwrap_or_else(|| exe.trim_end_matches(".exe").to_string()),
            icon: snapshot(&key),
        });
    }
    Some(out)
}

fn exists(hwnd: HWND, uid: u32, guid: GUID) -> bool {
    let id = NOTIFYICONIDENTIFIER {
        cbSize: size_of::<NOTIFYICONIDENTIFIER>() as u32,
        hWnd: hwnd,
        uID: uid,
        guidItem: guid,
    };
    unsafe { Shell_NotifyIconGetRect(&id) }.is_ok()
}

fn snapshot(key: &Key) -> Option<String> {
    let value = key.get_value("IconSnapshot").ok()?;
    let png: &[u8] = &value;
    png.starts_with(b"\x89PNG").then(|| {
        format!(
            "data:image/png;base64,{}",
            base64::engine::general_purpose::STANDARD.encode(png)
        )
    })
}

fn leaf(path: &str) -> String {
    path.rsplit(['\\', '/'])
        .next()
        .unwrap_or_default()
        .to_lowercase()
}

/// Exe adı → pencereleri (üst düzey + yalnızca ileti). Ad, süreç listesinden:
/// yükseltilmiş / SYSTEM süreçlerin (NVIDIA) tam yolu okunamıyor.
fn windows_by_exe() -> HashMap<String, Vec<HWND>> {
    let names = process_names();
    let own = unsafe { GetCurrentProcessId() };
    let mut all = super::broadcast::top_level();
    let mut after = None;
    while let Ok(h) =
        unsafe { FindWindowExW(Some(HWND_MESSAGE), after, PCWSTR::null(), PCWSTR::null()) }
    {
        all.push(h);
        after = Some(h);
    }
    let mut out: HashMap<String, Vec<HWND>> = HashMap::new();
    for h in all {
        let mut pid = 0;
        unsafe { GetWindowThreadProcessId(h, Some(&mut pid)) };
        if pid == own {
            continue;
        }
        if let Some(name) = names.get(&pid)
            && name != "explorer.exe"
        {
            out.entry(name.clone()).or_default().push(h);
        }
    }
    out
}

fn process_names() -> HashMap<u32, String> {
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
            out.insert(
                entry.th32ProcessID,
                String::from_utf16_lossy(&name[..end]).to_lowercase(),
            );
            more = Process32NextW(snap, &mut entry).is_ok();
        }
        let _ = CloseHandle(snap);
    }
    out
}
