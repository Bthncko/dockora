//! Kamerayı şu an kimin kullandığı: Media Foundation `IMFSensorActivityMonitor`.
//!
//! Windows'un `CapabilityAccessManager\ConsentStore` kaydı bazı sürümlerde (ör. 26300)
//! ve bazı uygulamalarda (WhatsApp masaüstü) hiç yazılmıyor; ada o zaman kamerayı
//! göremiyordu. Frame Server üstünden akan her kamera akışı ise bu izleyiciye düşer:
//! hangi süreç, hangi aygıttan, akıyor mu. İzleyici ilk istekte bir kez açılır ve
//! süreç boyunca açık kalır (olay tabanlı; yoklama yok). Geri çağrı her raporda son
//! durumu saklar, `camera_user` onu okur.

use std::collections::HashMap;
use std::sync::{Mutex, Once};

use windows::Win32::Media::MediaFoundation::{
    IMFSensorActivitiesReport, IMFSensorActivitiesReportCallback,
    IMFSensorActivitiesReportCallback_Impl, IMFSensorActivityMonitor, MF_VERSION,
    MFCreateSensorActivityMonitor, MFSTARTUP_LITE, MFStartup,
};
use windows::core::{Result, implement};

use super::sys_events::camera;
use super::windows_list;

/// Akış yapan süreçler: pid -> ilk görüldüğü an (Unix ms).
static STREAMING: Mutex<Option<HashMap<u32, u64>>> = Mutex::new(None);
static START: Once = Once::new();
/// İzleyici ve geri çağrı süreç boyunca yaşar (bırakılırsa raporlar durur).
static MONITOR: Mutex<Option<SendMonitor>> = Mutex::new(None);

struct SendMonitor(#[allow(dead_code)] IMFSensorActivityMonitor);
// SAFETY: izleyici MTA'da oluşturulur; yalnızca tutulur, başka iş parçacığından çağrılmaz.
unsafe impl Send for SendMonitor {}

#[implement(IMFSensorActivitiesReportCallback)]
struct Callback;

impl IMFSensorActivitiesReportCallback_Impl for Callback_Impl {
    fn OnActivitiesReport(
        &self,
        report: windows::core::Ref<IMFSensorActivitiesReport>,
    ) -> Result<()> {
        let Some(report) = report.as_ref() else {
            return Ok(());
        };
        let pids = unsafe { streaming_pids(report) }.unwrap_or_default();
        let now = camera::now_ms();
        let mut g = STREAMING.lock().unwrap_or_else(|e| e.into_inner());
        let old = g.take().unwrap_or_default();
        let next = pids
            .into_iter()
            .map(|pid| (pid, old.get(&pid).copied().unwrap_or(now)))
            .collect();
        *g = Some(next);
        Ok(())
    }
}

unsafe fn streaming_pids(report: &IMFSensorActivitiesReport) -> Result<Vec<u32>> {
    let mut out = Vec::new();
    unsafe {
        for i in 0..report.GetCount()? {
            let dev = report.GetActivityReport(i)?;
            for j in 0..dev.GetProcessCount()? {
                let p = dev.GetProcessActivity(j)?;
                if p.GetStreamingState()?.as_bool() {
                    out.push(p.GetProcessId()?);
                }
            }
        }
    }
    Ok(out)
}

/// İzleyiciyi bir kez, kendi MTA iş parçacığında başlatır.
fn ensure_started() {
    START.call_once(|| {
        let _ = std::thread::Builder::new()
            .name("sensor-activity".into())
            .spawn(|| unsafe {
                use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx};
                let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
                if MFStartup(MF_VERSION, MFSTARTUP_LITE).is_err() {
                    return;
                }
                let cb: IMFSensorActivitiesReportCallback = Callback.into();
                let started = match MFCreateSensorActivityMonitor(&cb) {
                    Ok(m) if m.Start().is_ok() => {
                        *MONITOR.lock().unwrap_or_else(|e| e.into_inner()) = Some(SendMonitor(m));
                        true
                    }
                    _ => false,
                };
                std::mem::forget(cb);
                if started {
                    // İş parçacığı COM'u (MTA) tutar: çıkarsa süreçte başka MTA iş parçacığı
                    // kalmadığında MTA yıkılır ve izleyici raporları durur. Uyuyan iş
                    // parçacığı işlemci harcamaz.
                    loop {
                        std::thread::park();
                    }
                }
            });
    });
}

/// `WhatsApp.Root.exe` -> `WhatsApp`, `Zoom.exe` -> `Zoom`.
fn exe_name(path: &str) -> String {
    let file = path.rsplit(['\\', '/']).next().unwrap_or(path);
    file.split('.').next().unwrap_or(file).to_string()
}

/// Kamerayı şu an kullanan (en eski başlayan) uygulama: (ad, başlangıç Unix ms).
pub fn camera_user() -> Option<(String, u64)> {
    ensure_started();
    let g = STREAMING.lock().unwrap_or_else(|e| e.into_inner());
    let (&pid, &since) = g.as_ref()?.iter().min_by_key(|(_, s)| **s)?;
    drop(g);
    let name =
        windows_list::process_image(pid).map_or_else(|| format!("PID {pid}"), |p| exe_name(&p));
    Some((name, since))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exe_names() {
        assert_eq!(
            exe_name(r"C:\Program Files\WindowsApps\WA_x64\WhatsApp.Root.exe"),
            "WhatsApp"
        );
        assert_eq!(exe_name(r"C:\Zoom\bin\Zoom.exe"), "Zoom");
    }
}
