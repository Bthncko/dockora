//! Klasör ağacında yazma olup olmadığını dosyalara tek tek bakmadan söyler
//! (`FindFirstChangeNotificationW`). İş parçacığı beklemez: çağıran kendi
//! yoklamasında `changed()` sorar, değişiklik yoksa tarama yapmaz.

use std::path::Path;

use windows::Win32::Foundation::{HANDLE, WAIT_OBJECT_0};
use windows::Win32::Storage::FileSystem::{
    FILE_NOTIFY_CHANGE_FILE_NAME, FILE_NOTIFY_CHANGE_LAST_WRITE, FindCloseChangeNotification,
    FindFirstChangeNotificationW, FindNextChangeNotification,
};
use windows::Win32::System::Threading::WaitForSingleObject;
use windows::core::PCWSTR;

pub struct DirWatch(HANDLE);

impl DirWatch {
    /// `dir` ve altındaki her şey. Klasör yoksa / izlenemiyorsa `None`.
    pub fn new(dir: &Path) -> Option<Self> {
        let wide = super::wide(&dir.to_string_lossy());
        unsafe {
            FindFirstChangeNotificationW(
                PCWSTR(wide.as_ptr()),
                true,
                FILE_NOTIFY_CHANGE_LAST_WRITE | FILE_NOTIFY_CHANGE_FILE_NAME,
            )
        }
        .ok()
        .map(Self)
    }

    /// Son çağrıdan beri bir şey yazıldı / eklendi mi (hemen döner). İzleme
    /// bozulduysa `None`: çağıran yeniden kursun.
    pub fn changed(&self) -> Option<bool> {
        unsafe {
            if WaitForSingleObject(self.0, 0) != WAIT_OBJECT_0 {
                return Some(false);
            }
            FindNextChangeNotification(self.0).ok()?;
        }
        Some(true)
    }
}

impl Drop for DirWatch {
    fn drop(&mut self) {
        unsafe {
            let _ = FindCloseChangeNotification(self.0);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::{self, OpenOptions};
    use std::io::Write;
    use std::time::Duration;

    #[test]
    fn sees_appends_in_subfolders() {
        let dir = std::env::temp_dir().join(format!("dockora-watch-{}", std::process::id()));
        let sub = dir.join("a");
        fs::create_dir_all(&sub).unwrap();
        let file = sub.join("x.jsonl");
        fs::write(&file, "1\n").unwrap();
        let settle = || std::thread::sleep(Duration::from_millis(150));
        settle();
        let watch = DirWatch::new(&dir).unwrap();
        assert_eq!(watch.changed(), Some(false));
        let mut f = OpenOptions::new().append(true).open(&file).unwrap();
        f.write_all(b"2\n").unwrap();
        drop(f);
        settle();
        assert_eq!(watch.changed(), Some(true));
        while watch.changed() == Some(true) {
            settle();
        }
        assert_eq!(watch.changed(), Some(false));
        drop(watch);
        fs::remove_dir_all(&dir).unwrap();
        assert!(DirWatch::new(&dir).is_none());
    }
}
