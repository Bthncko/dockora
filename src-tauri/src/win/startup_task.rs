//! Store (MSIX) sürümünde açılışta başlatma.
//!
//! Paketli uygulamada `HKCU\...\Run` anahtarı işe yaramaz (exe yolu `WindowsApps`
//! altında, sürüm başına değişir). Bunun yerine manifestteki `windows.startupTask`
//! uzantısı (`TaskId` = `DockoraStartup`, `src-tauri/msix/AppxManifest.xml`) ve
//! `Windows.ApplicationModel.StartupTask` kullanılır.
//!
//! - Kullanıcı Windows Ayarları → Uygulamalar → Başlangıç'tan kapatırsa durum
//!   `DisabledByUser` olur; uygulama onu yeniden açamaz (Windows izin vermez).
//! - Paket kimliği yoksa (derleme paketlenmeden çalıştırıldı) görev bulunamaz:
//!   `enabled()` false, `set()` açıklayıcı hata döner.

use windows::ApplicationModel::{StartupTask, StartupTaskState};
use windows::core::HSTRING;

/// `AppxManifest.xml` içindeki `uap5:StartupTask TaskId` ile aynı olmalı.
const TASK_ID: &str = "DockoraStartup";

fn task() -> windows::core::Result<StartupTask> {
    super::com_mta();
    StartupTask::GetAsync(&HSTRING::from(TASK_ID))?.join()
}

pub fn enabled() -> bool {
    task()
        .and_then(|t| t.State())
        .map(|s| {
            matches!(
                s,
                StartupTaskState::Enabled | StartupTaskState::EnabledByPolicy
            )
        })
        .unwrap_or(false)
}

pub fn set(enable: bool) -> Result<(), String> {
    let task = task()
        .map_err(|e| format!("başlangıç görevi bulunamadı (paketsiz çalışıyor olabilir): {e}"))?;
    if !enable {
        return task.Disable().map_err(|e| e.to_string());
    }
    let state = task
        .RequestEnableAsync()
        .and_then(|op| op.join())
        .map_err(|e| e.to_string())?;
    match state {
        StartupTaskState::Enabled | StartupTaskState::EnabledByPolicy => Ok(()),
        StartupTaskState::DisabledByUser => Err(
            "Windows Ayarları → Uygulamalar → Başlangıç bölümünden Dockora'yı açman gerekiyor"
                .into(),
        ),
        StartupTaskState::DisabledByPolicy => {
            Err("yönetici ilkesi açılışta başlatmayı engelliyor".into())
        }
        _ => Err("açılışta başlatma açılamadı".into()),
    }
}
