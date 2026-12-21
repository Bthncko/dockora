//! Ada (A6): sürükle-bırak rafı. Adaya bırakılan dosyaların yolları geçici rafta durur;
//! dosyalar kopyalanmaz, taşınmaz, değiştirilmez (yalnızca yol saklanır).
//!
//! - Raf bellekte (`STATE`); ayar açıksa (`shelfKeep`, varsayılan kapalı) yollar uygulama
//!   ayar klasöründeki `shelf.json`'a yazılır ve açılışta geri okunur (yalnızca hâlâ var olanlar).
//! - Raftan sürükleme: gerçek OLE sürükleme kaynağı. `SHCreateDataObject` kabuk veri nesnesini
//!   (CF_HDROP + kabuk öğe listesi) üretir, `DoDragDrop` Gezgin'e / başka uygulamaya bırakır.
//!   İzin verilen etki yalnızca kopyalama / kısayol: raftan bırakmak kullanıcının dosyasını
//!   asla taşımaz (aynı sürücüde Gezgin'in varsayılanı taşıma olurdu).
//! - "Kopyala": panoya CF_HDROP (yol listesi) konur; yapıştırınca dosyayı Gezgin kopyalar.
//! - Arayüz yalnızca rafta olan yollar üzerinde işlem yapabilir.
//!
//! "Telefona gönder" eklenmedi: Phone Link (Microsoft.YourPhone) kurulu olsa da belgelenmiş
//! bir komut satırı / paylaşım yolu yok; KDE Connect bu makinede kurulu değil.

use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use windows::Win32::Foundation::{
    DRAGDROP_S_CANCEL, DRAGDROP_S_DROP, DRAGDROP_S_USEDEFAULTCURSORS, E_FAIL, GlobalFree, HANDLE,
    HWND, S_OK,
};
use windows::Win32::System::Com::IDataObject;
use windows::Win32::System::DataExchange::{
    CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData,
};
use windows::Win32::System::Memory::{GMEM_MOVEABLE, GlobalAlloc, GlobalLock, GlobalUnlock};
use windows::Win32::System::Ole::{
    DROPEFFECT, DROPEFFECT_COPY, DROPEFFECT_LINK, DROPEFFECT_NONE, DoDragDrop, IDropSource,
    IDropSource_Impl, OleInitialize,
};
use windows::Win32::System::SystemServices::MK_LBUTTON;
use windows::Win32::UI::Shell::Common::ITEMIDLIST;
use windows::Win32::UI::Shell::{
    BHID_DataObject, ILCreateFromPathW, ILFree, SHCreateShellItemArrayFromIDLists,
};
use windows::core::{BOOL, PCWSTR, implement};

use super::{icons, launcher};
use crate::win::wide;

pub const SHELF_CHANGED: &str = "shelf://changed";
/// Rafın alabileceği en çok öğe.
const MAX_ITEMS: usize = 40;
/// Raf dosyası (ayar klasöründe; kullanıcının `config.json`'una dokunulmaz).
const FILE_NAME: &str = "shelf.json";
/// Küçük resim kenarı (fiziksel piksel).
const THUMB_PX: i32 = 96;
/// CF_HDROP pano biçimi numarası.
const CF_HDROP: u32 = 15;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ShelfItem {
    pub path: String,
    pub name: String,
    pub dir: bool,
}

#[derive(Debug, Clone, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ShelfState {
    pub items: Vec<ShelfItem>,
}

struct State {
    paths: Vec<String>,
    /// Kalıcı kayıt açık mı (`shelfKeep`).
    keep: bool,
    file: Option<PathBuf>,
}

static STATE: Mutex<State> = Mutex::new(State {
    paths: Vec::new(),
    keep: false,
    file: None,
});

fn state() -> MutexGuard<'static, State> {
    STATE.lock().unwrap_or_else(|e| e.into_inner())
}

// --- saf mantık ---------------------------------------------------------------------

/// Windows yolları büyük / küçük harf duyarsız; aynı dosya iki kez eklenmez.
fn same(a: &str, b: &str) -> bool {
    a.eq_ignore_ascii_case(b)
}

/// `new` içindeki geçerli yolları sona ekler (var olan, mutlak, tekrar etmeyen); en çok
/// `MAX_ITEMS`. Değişiklik olduysa `true`.
fn add_paths(items: &mut Vec<String>, new: &[String], exists: impl Fn(&str) -> bool) -> bool {
    let before = items.len();
    for p in new {
        let p = p.trim();
        if items.len() >= MAX_ITEMS {
            break;
        }
        if p.is_empty() || !Path::new(p).is_absolute() || !exists(p) {
            continue;
        }
        if !items.iter().any(|x| same(x, p)) {
            items.push(p.to_string());
        }
    }
    items.len() != before
}

/// Raftan kalkan (silinmiş / taşınmış) yolları atar.
fn prune(items: &mut Vec<String>, exists: impl Fn(&str) -> bool) -> bool {
    let before = items.len();
    items.retain(|p| exists(p));
    items.len() != before
}

/// `want` içinden rafta olanlar (arayüz rafta olmayan yolla işlem yapamasın).
fn owned(items: &[String], want: &[String]) -> Vec<String> {
    want.iter()
        .filter_map(|w| items.iter().find(|x| same(x, w)).cloned())
        .collect()
}

fn item_of(path: &str) -> ShelfItem {
    let p = Path::new(path);
    ShelfItem {
        path: path.to_string(),
        name: p
            .file_name()
            .map_or_else(|| path.to_string(), |n| n.to_string_lossy().into_owned()),
        dir: p.is_dir(),
    }
}

fn snapshot(items: &[String]) -> ShelfState {
    ShelfState {
        items: items.iter().map(|p| item_of(p)).collect(),
    }
}

fn exists(p: &str) -> bool {
    Path::new(p).exists()
}

fn save(file: &Path, items: &[String]) {
    if let Ok(json) = serde_json::to_string(items) {
        let _ = std::fs::write(file, json);
    }
}

fn load(file: &Path) -> Vec<String> {
    let mut items: Vec<String> = std::fs::read_to_string(file)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    items.truncate(MAX_ITEMS);
    prune(&mut items, exists);
    items
}

fn persist(st: &State) {
    if let (true, Some(file)) = (st.keep, &st.file) {
        save(file, &st.paths);
    }
}

/// CF_HDROP bellek düzeni: `DROPFILES` başlığı (20 bayt) + çift sıfırla biten UTF-16 yol listesi.
pub(super) fn drop_files(paths: &[String]) -> Vec<u8> {
    let mut out = Vec::new();
    out.extend_from_slice(&20u32.to_le_bytes()); // pFiles: listenin başlangıcı
    out.extend_from_slice(&[0u8; 8]); // pt
    out.extend_from_slice(&0u32.to_le_bytes()); // fNC
    out.extend_from_slice(&1u32.to_le_bytes()); // fWide
    for p in paths {
        for u in p.encode_utf16() {
            out.extend_from_slice(&u.to_le_bytes());
        }
        out.extend_from_slice(&[0, 0]);
    }
    out.extend_from_slice(&[0, 0]);
    out
}

// --- servis -------------------------------------------------------------------------

/// Açılışta: raf dosyasının yeri ve kalıcılık ayarı; ayar açıksa önceki raf geri gelir.
pub fn init(config_dir: PathBuf, keep: bool) {
    let file = config_dir.join(FILE_NAME);
    let mut st = state();
    st.keep = keep;
    if keep {
        st.paths = load(&file);
    }
    st.file = Some(file);
}

/// Kalıcılık ayarı değişti: açılınca mevcut raf yazılır, kapanınca dosya silinir.
pub fn set_keep(keep: bool) {
    let mut st = state();
    if st.keep == keep {
        return;
    }
    st.keep = keep;
    if keep {
        persist(&st);
    } else if let Some(file) = &st.file {
        let _ = std::fs::remove_file(file);
    }
}

fn emit(app: &AppHandle, snap: &ShelfState) {
    let _ = app.emit(SHELF_CHANGED, snap);
}

/// Değişikliği kaydet ve arayüze bildir. Kilit, dosya sistemine bakan `snapshot`tan önce
/// bırakılır (erişilemeyen bir ağ yolu diğer raf çağrılarını durdurmasın).
fn commit(app: &AppHandle, st: MutexGuard<'static, State>) -> ShelfState {
    persist(&st);
    let paths = st.paths.clone();
    drop(st);
    let snap = snapshot(&paths);
    emit(app, &snap);
    snap
}

/// Kilit dışında: `paths` içinden artık var olmayanlar.
fn missing(paths: &[String]) -> Vec<String> {
    paths.iter().filter(|p| !exists(p)).cloned().collect()
}

/// Kilit altında: `gone` listesindekileri raftan atar (kilit dışında bulunmuş olanlar).
fn drop_gone(items: &mut Vec<String>, gone: &[String]) -> bool {
    prune(items, |p| !gone.iter().any(|g| same(g, p)))
}

/// Raftaki yolların kopyası (kilit kısa tutulur; dosya sistemi kilit dışında yoklanır).
fn paths_now() -> Vec<String> {
    state().paths.clone()
}

/// Rafın şu anki hali (kaybolan dosyalar atılır).
#[tauri::command]
pub fn shelf_get() -> ShelfState {
    let gone = missing(&paths_now());
    let paths = {
        let mut st = state();
        drop_gone(&mut st.paths, &gone);
        st.paths.clone()
    };
    snapshot(&paths)
}

/// Adaya bırakılan dosyaları rafa ekler.
#[tauri::command]
pub fn shelf_add(app: AppHandle, paths: Vec<String>) -> ShelfState {
    let gone = missing(&paths_now());
    // Yeni yolların varlığı da kilit dışında denetlenir; kilit altında yalnızca birleştirilir.
    let fresh: Vec<String> = paths.into_iter().filter(|p| exists(p.trim())).collect();
    let mut st = state();
    drop_gone(&mut st.paths, &gone);
    add_paths(&mut st.paths, &fresh, |_| true);
    commit(&app, st)
}

#[tauri::command]
pub fn shelf_remove(app: AppHandle, path: String) {
    let mut st = state();
    st.paths.retain(|p| !same(p, &path));
    commit(&app, st);
}

#[tauri::command]
pub fn shelf_clear(app: AppHandle) {
    let mut st = state();
    st.paths.clear();
    commit(&app, st);
}

/// Dosyayı Gezgin'de seçili gösterir (yalnızca raftaki yollar).
#[tauri::command]
pub fn shelf_reveal(path: String) -> Result<(), String> {
    let owned_path = owned(&paths_now(), &[path]).pop();
    let p = owned_path
        .filter(|p| exists(p))
        .ok_or_else(|| "dosya rafta değil".to_string())?;
    launcher::shell_open("explorer.exe", &format!("/select,\"{p}\""), "").map_err(Into::into)
}

/// Küçük resim (varsa kabuk küçük resmi, yoksa dosya simgesi) → PNG data URL.
#[tauri::command(async)]
pub fn shelf_thumb(path: String) -> Option<String> {
    let p = owned(&paths_now(), &[path]).pop()?;
    icons::file_thumb(&p, THUMB_PX)
}

/// Rafın dosyalarını (verilmezse hepsini) panoya CF_HDROP olarak koyar.
#[tauri::command]
pub fn shelf_copy(app: AppHandle, paths: Option<Vec<String>>) -> Result<(), String> {
    let list = {
        let st = state();
        match paths {
            Some(p) => owned(&st.paths, &p),
            None => st.paths.clone(),
        }
    };
    let list: Vec<String> = list.into_iter().filter(|p| exists(p)).collect();
    if list.is_empty() {
        return Err("kopyalanacak dosya yok".into());
    }
    let hwnd = app
        .get_webview_window("flyout")
        .ok_or_else(|| "kart penceresi yok".to_string())?
        .hwnd()
        .map_err(|e| e.to_string())?;
    set_clipboard_files(hwnd, &list).map_err(|e| e.message())
}

fn set_clipboard_files(owner: HWND, paths: &[String]) -> windows::core::Result<()> {
    let bytes = drop_files(paths);
    unsafe {
        let mem = GlobalAlloc(GMEM_MOVEABLE, bytes.len())?;
        let dst = GlobalLock(mem);
        if dst.is_null() {
            let _ = GlobalFree(Some(mem));
            return Err(E_FAIL.into());
        }
        std::ptr::copy_nonoverlapping(bytes.as_ptr(), dst.cast::<u8>(), bytes.len());
        let _ = GlobalUnlock(mem);
        if let Err(e) = OpenClipboard(Some(owner)) {
            let _ = GlobalFree(Some(mem));
            return Err(e);
        }
        let result = EmptyClipboard()
            .and_then(|()| SetClipboardData(CF_HDROP, Some(HANDLE(mem.0))).map(|_| ()));
        let _ = CloseClipboard();
        if result.is_err() {
            // Başarıda bellek panonundur; başarısızsa biz bırakırız.
            let _ = GlobalFree(Some(mem));
        }
        result
    }
}

/// Sürükleme kaynağı: sol tuş bırakılınca bırak, Esc'de vazgeç.
#[implement(IDropSource)]
struct DragSource;

impl IDropSource_Impl for DragSource_Impl {
    fn QueryContinueDrag(
        &self,
        escape_pressed: BOOL,
        key_state: windows::Win32::System::SystemServices::MODIFIERKEYS_FLAGS,
    ) -> windows::core::HRESULT {
        if escape_pressed.as_bool() {
            DRAGDROP_S_CANCEL
        } else if (key_state.0 & MK_LBUTTON.0) == 0 {
            DRAGDROP_S_DROP
        } else {
            S_OK
        }
    }

    fn GiveFeedback(&self, _effect: DROPEFFECT) -> windows::core::HRESULT {
        DRAGDROP_S_USEDEFAULTCURSORS
    }
}

/// Raftaki dosyaları (yalnızca rafta olanlar) başka pencereye sürükler: OLE `DoDragDrop`,
/// fare bırakılana dek döner. Dönüş: "copy" | "link" | "cancel". Ana iş parçacığında
/// çalışır (senkron komut): modal döngü ileti pompalar, pencereler donmaz.
#[tauri::command]
pub fn shelf_drag(paths: Vec<String>) -> Result<String, String> {
    let list: Vec<String> = owned(&paths_now(), &paths)
        .into_iter()
        .filter(|p| exists(p))
        .collect();
    if list.is_empty() {
        return Err("sürüklenecek dosya yok".into());
    }
    let (data, _pidls) = make_data_object(&list).map_err(|e| e.message())?;
    unsafe {
        let _ = OleInitialize(None);
        let source: IDropSource = DragSource.into();
        let mut effect = DROPEFFECT_NONE;
        let hr = DoDragDrop(
            &data,
            &source,
            DROPEFFECT_COPY | DROPEFFECT_LINK,
            &mut effect,
        );
        if hr == DRAGDROP_S_DROP {
            Ok(if effect == DROPEFFECT_LINK {
                "link"
            } else if effect == DROPEFFECT_COPY {
                "copy"
            } else {
                "cancel"
            }
            .to_string())
        } else if hr == DRAGDROP_S_CANCEL {
            Ok("cancel".to_string())
        } else {
            hr.ok()
                .map(|()| "cancel".to_string())
                .map_err(|e| e.message())
        }
    }
}

/// Mutlak PIDL'ler; bırakılınca serbest kalır.
struct Pidls(Vec<*mut ITEMIDLIST>);

impl Drop for Pidls {
    fn drop(&mut self) {
        for p in self.0.drain(..) {
            // SAFETY: `ILCreateFromPathW`'nin döndürdüğü, yalnızca burada serbest bırakılan işaretçi.
            unsafe { ILFree(Some(p as *const _)) };
        }
    }
}

/// Kabuk veri nesnesi (CF_HDROP + kabuk öğe listesi). Veri nesnesi PIDL'lerin kopyasını
/// tutmaz: dönen `Pidls` nesnenin kullanımı bitene dek yaşamalı.
fn make_data_object(paths: &[String]) -> windows::core::Result<(IDataObject, Pidls)> {
    unsafe {
        let pidls = Pidls(
            paths
                .iter()
                .map(|p| ILCreateFromPathW(PCWSTR(wide(p).as_ptr())))
                .filter(|p| !p.is_null())
                .collect(),
        );
        if pidls.0.is_empty() {
            return Err(E_FAIL.into());
        }
        let consts: Vec<*const ITEMIDLIST> = pidls.0.iter().map(|p| *p as *const _).collect();
        let items = SHCreateShellItemArrayFromIDLists(&consts)?;
        let data: IDataObject = items.BindToHandler(None, &BHID_DataObject)?;
        Ok((data, pidls))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn all(_: &str) -> bool {
        true
    }

    #[test]
    fn add_dedupes_ignoring_case_and_skips_bad_paths() {
        let mut v = Vec::new();
        let new = vec![
            r"C:\a\x.txt".to_string(),
            r"c:\A\X.TXT".to_string(),
            "relative.txt".to_string(),
            "  ".to_string(),
            r"C:\b\y.png".to_string(),
        ];
        assert!(add_paths(&mut v, &new, all));
        assert_eq!(v, vec![r"C:\a\x.txt", r"C:\b\y.png"]);
        // Aynısını yeniden eklemek değişiklik sayılmaz.
        assert!(!add_paths(&mut v, &new, all));
        // Var olmayan yol eklenmez.
        assert!(!add_paths(&mut v, &[r"C:\z\no.txt".to_string()], |_| false));
    }

    #[test]
    fn add_caps_the_shelf() {
        let mut v = Vec::new();
        let many: Vec<String> = (0..MAX_ITEMS + 10)
            .map(|i| format!(r"C:\f\{i}.txt"))
            .collect();
        add_paths(&mut v, &many, all);
        assert_eq!(v.len(), MAX_ITEMS);
    }

    #[test]
    fn prune_drops_missing() {
        let mut v = vec![r"C:\a".to_string(), r"C:\b".to_string()];
        assert!(prune(&mut v, |p| p.ends_with('a')));
        assert_eq!(v, vec![r"C:\a"]);
        assert!(!prune(&mut v, all));
    }

    #[test]
    fn drop_gone_removes_only_listed_paths_ignoring_case() {
        let mut items = vec![r"C:\a.txt".to_string(), r"C:\b.txt".to_string()];
        assert!(drop_gone(&mut items, &[r"c:\A.TXT".to_string()]));
        assert_eq!(items, vec![r"C:\b.txt".to_string()]);
        assert!(!drop_gone(&mut items, &[]));
    }

    #[test]
    fn owned_only_returns_shelf_paths() {
        let shelf = vec![r"C:\a\x.txt".to_string()];
        let got = owned(
            &shelf,
            &[r"c:\a\X.txt".to_string(), r"C:\evil.txt".to_string()],
        );
        assert_eq!(got, vec![r"C:\a\x.txt"]);
    }

    #[test]
    fn hdrop_layout() {
        let b = drop_files(&[r"C:\a.txt".to_string(), r"C:\b.txt".to_string()]);
        assert_eq!(u32::from_le_bytes(b[0..4].try_into().unwrap()), 20);
        assert_eq!(u32::from_le_bytes(b[16..20].try_into().unwrap()), 1);
        let units: Vec<u16> = b[20..]
            .chunks(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        // İki yol, her biri sıfırla biter; liste ayrıca bir sıfırla kapanır.
        assert_eq!(units.iter().filter(|u| **u == 0).count(), 3);
        assert_eq!(*units.last().unwrap(), 0);
        assert_eq!(units[units.len() - 2], 0);
    }

    #[test]
    fn save_and_load_roundtrip_filters_missing() {
        let dir = std::env::temp_dir().join(format!("dockora-shelf-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let real = dir.join("real.txt");
        std::fs::write(&real, b"x").unwrap();
        let file = dir.join(FILE_NAME);
        let real_s = real.to_string_lossy().into_owned();
        save(
            &file,
            &[
                real_s.clone(),
                dir.join("gone.txt").to_string_lossy().into_owned(),
            ],
        );
        assert_eq!(load(&file), vec![real_s]);
        assert!(load(&dir.join("nope.json")).is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Kabuk veri nesnesi gerçekten CF_HDROP veriyor ve PIDL'ler bırakıldıktan sonra da geçerli
    /// (gerçek sürükleme fare gerektirir; "Canlı denenecekler"de).
    #[test]
    fn data_object_offers_hdrop() {
        use windows::Win32::System::Com::{DVASPECT_CONTENT, FORMATETC, TYMED_HGLOBAL};
        use windows::Win32::System::Ole::ReleaseStgMedium;
        use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};
        crate::win::com_sta();
        let dir = std::env::temp_dir().join(format!("dockora-shelf-ole-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let files: Vec<String> = ["a.txt", "b b.txt"]
            .iter()
            .map(|n| {
                let p = dir.join(n);
                std::fs::write(&p, b"x").unwrap();
                p.to_string_lossy().into_owned()
            })
            .collect();
        let (data, _pidls) = make_data_object(&files).unwrap();
        let fmt = FORMATETC {
            cfFormat: CF_HDROP as u16,
            ptd: std::ptr::null_mut(),
            dwAspect: DVASPECT_CONTENT.0,
            lindex: -1,
            tymed: TYMED_HGLOBAL.0 as u32,
        };
        unsafe {
            assert!(data.QueryGetData(&fmt).is_ok());
            let mut medium = data.GetData(&fmt).unwrap();
            let hdrop = HDROP(medium.u.hGlobal.0);
            assert_eq!(DragQueryFileW(hdrop, u32::MAX, None), 2);
            let mut buf = [0u16; 512];
            let n = DragQueryFileW(hdrop, 1, Some(&mut buf)) as usize;
            assert_eq!(String::from_utf16_lossy(&buf[..n]), files[1]);
            ReleaseStgMedium(&mut medium);
        }
        drop(data);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn thumbnails_for_image_and_plain_file() {
        let dir = std::env::temp_dir().join(format!("dockora-shelf-th-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let png = dir.join("a.png");
        image::RgbaImage::from_pixel(300, 200, image::Rgba([200, 40, 40, 255]))
            .save(&png)
            .unwrap();
        let txt = dir.join("b.txt");
        std::fs::write(&txt, b"x").unwrap();
        for p in [&png, &txt] {
            let url = icons::file_thumb(&p.to_string_lossy(), THUMB_PX).unwrap();
            assert!(url.starts_with("data:image/png;base64,"));
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn item_name_and_kind() {
        let it = item_of(r"C:\Windows");
        assert_eq!((it.name.as_str(), it.dir), ("Windows", true));
    }
}
