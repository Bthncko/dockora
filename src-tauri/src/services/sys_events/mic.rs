//! Sistem olayı algılayıcısı: mikrofon sessize alındı / açıldı (varsayılan kayıt aygıtı).
//!
//! Kendi iş parçacığı: varsayılan `eCapture` uç noktasına `IAudioEndpointVolumeCallback`,
//! aygıt değişimine `IMMNotificationClient`. `audio` servisi widget yoksa çalışmadığı
//! için ondan bağımsız. Başlangıç durumu okunur; kart yalnızca aynı aygıtta sessiz
//! bilgisi değişince çıkar (aygıt değişimi kart sayılmaz). Ses seviyesi değişimi de
//! bildirim getirir ama `muted` aynı kaldığı için karta dönüşmez.

use std::sync::Mutex;
use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::time::Duration;

use tauri::AppHandle;
use windows::Win32::Foundation::PROPERTYKEY;
use windows::Win32::Media::Audio::Endpoints::{
    IAudioEndpointVolume, IAudioEndpointVolumeCallback, IAudioEndpointVolumeCallback_Impl,
};
use windows::Win32::Media::Audio::{
    AUDIO_VOLUME_NOTIFICATION_DATA, DEVICE_STATE, EDataFlow, ERole, IMMDevice, IMMDeviceEnumerator,
    IMMNotificationClient, IMMNotificationClient_Impl, eCapture, eMultimedia,
};
use windows::Win32::System::Com::{
    CLSCTX_ALL, COINIT_MULTITHREADED, CoInitializeEx, CoUninitialize,
};
use windows::core::{PCWSTR, implement};

use super::{Card, Kind};
use crate::services::audio_devices::{self, device_id, friendly_name};

/// Bildirim kaçarsa (ör. donanım sessiz tuşu uç noktayı haberdar etmezse) yedek okuma.
const BACKUP: Duration = Duration::from_secs(15);
/// Art arda bildirimleri tek okumada birleştirme.
const COALESCE: Duration = Duration::from_millis(60);

enum Msg {
    Wake,
    Stop,
}

static HANDLE: Mutex<Option<Sender<Msg>>> = Mutex::new(None);

/// `flyouts.system.mic` açılınca çağrılır.
pub fn start(app: &AppHandle) {
    let mut slot = HANDLE.lock().unwrap_or_else(|e| e.into_inner());
    if slot.is_some() {
        return;
    }
    let (tx, rx) = mpsc::channel();
    *slot = Some(tx.clone());
    let app = app.clone();
    let spawned = std::thread::Builder::new()
        .name("sys-mic".into())
        .spawn(move || run(&app, tx, rx));
    if let Err(err) = spawned {
        eprintln!("[sys_events/mic] iş parçacığı açılamadı: {err}");
        *slot = None;
    }
}

/// Ayar kapanınca: iş parçacığı aboneliklerini bırakıp çıkar.
pub fn stop() {
    if let Some(tx) = HANDLE.lock().unwrap_or_else(|e| e.into_inner()).take() {
        let _ = tx.send(Msg::Stop);
    }
}

/// Aynı aygıtta sessiz bilgisi değiştiyse yeni "mikrofon açık" değeri.
/// Aygıt değişimi ya da ilk okuma geçiş sayılmaz.
fn transition(prev: Option<(&str, bool)>, now: (&str, bool)) -> Option<bool> {
    let (id, muted) = prev?;
    (id == now.0 && muted != now.1).then_some(!now.1)
}

#[implement(IAudioEndpointVolumeCallback)]
struct VolumeChanged(Sender<Msg>);

impl IAudioEndpointVolumeCallback_Impl for VolumeChanged_Impl {
    fn OnNotify(&self, _data: *mut AUDIO_VOLUME_NOTIFICATION_DATA) -> windows::core::Result<()> {
        let _ = self.0.send(Msg::Wake);
        Ok(())
    }
}

#[implement(IMMNotificationClient)]
struct DevicesChanged(Sender<Msg>);

impl IMMNotificationClient_Impl for DevicesChanged_Impl {
    fn OnDeviceStateChanged(
        &self,
        _id: &PCWSTR,
        _state: DEVICE_STATE,
    ) -> windows::core::Result<()> {
        let _ = self.0.send(Msg::Wake);
        Ok(())
    }
    fn OnDeviceAdded(&self, _id: &PCWSTR) -> windows::core::Result<()> {
        let _ = self.0.send(Msg::Wake);
        Ok(())
    }
    fn OnDeviceRemoved(&self, _id: &PCWSTR) -> windows::core::Result<()> {
        let _ = self.0.send(Msg::Wake);
        Ok(())
    }
    fn OnDefaultDeviceChanged(
        &self,
        flow: EDataFlow,
        _role: ERole,
        _id: &PCWSTR,
    ) -> windows::core::Result<()> {
        if flow == eCapture {
            let _ = self.0.send(Msg::Wake);
        }
        Ok(())
    }
    fn OnPropertyValueChanged(
        &self,
        _id: &PCWSTR,
        _key: &PROPERTYKEY,
    ) -> windows::core::Result<()> {
        Ok(())
    }
}

struct Watched {
    id: String,
    device: IMMDevice,
    volume: IAudioEndpointVolume,
}

/// Varsayılan kayıt aygıtının bildirim kaydı; bırakılınca silinir.
struct Watcher {
    enumerator: IMMDeviceEnumerator,
    devices: IMMNotificationClient,
    on_volume: IAudioEndpointVolumeCallback,
    current: Option<Watched>,
}

impl Watcher {
    fn new(tx: &Sender<Msg>) -> Option<Self> {
        let enumerator = audio_devices::enumerator()?;
        let devices: IMMNotificationClient = DevicesChanged(tx.clone()).into();
        if let Err(err) = unsafe { enumerator.RegisterEndpointNotificationCallback(&devices) } {
            eprintln!("[sys_events/mic] aygıt bildirimi kaydedilemedi: {err}");
        }
        Some(Self {
            enumerator,
            devices,
            on_volume: VolumeChanged(tx.clone()).into(),
            current: None,
        })
    }

    /// Varsayılan aygıtı izle (değiştiyse kaydı taşı); `(kimlik, sessiz mi)`.
    fn read(&mut self) -> Option<(String, bool)> {
        let device = unsafe {
            self.enumerator
                .GetDefaultAudioEndpoint(eCapture, eMultimedia)
        }
        .ok();
        let id = device.as_ref().and_then(device_id);
        if self.current.as_ref().map(|w| &w.id) != id.as_ref() {
            if let Some(old) = self.current.take() {
                let _ = unsafe { old.volume.UnregisterControlChangeNotify(&self.on_volume) };
            }
            if let (Some(device), Some(id)) = (device, id) {
                let volume: IAudioEndpointVolume =
                    unsafe { device.Activate(CLSCTX_ALL, None) }.ok()?;
                if let Err(err) = unsafe { volume.RegisterControlChangeNotify(&self.on_volume) } {
                    eprintln!("[sys_events/mic] seviye bildirimi kaydedilemedi: {err}");
                }
                self.current = Some(Watched { id, device, volume });
            }
        }
        let w = self.current.as_ref()?;
        let muted = unsafe { w.volume.GetMute() }.ok()?.as_bool();
        Some((w.id.clone(), muted))
    }

    fn name(&self) -> String {
        self.current
            .as_ref()
            .and_then(|w| friendly_name(&w.device))
            .unwrap_or_default()
    }
}

impl Drop for Watcher {
    fn drop(&mut self) {
        unsafe {
            if let Some(w) = self.current.take() {
                let _ = w.volume.UnregisterControlChangeNotify(&self.on_volume);
            }
            let _ = self
                .enumerator
                .UnregisterEndpointNotificationCallback(&self.devices);
        }
    }
}

fn run(app: &AppHandle, tx: Sender<Msg>, rx: mpsc::Receiver<Msg>) {
    let com = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok();
    if let Some(mut watcher) = Watcher::new(&tx) {
        let mut last = watcher.read();
        loop {
            match rx.recv_timeout(BACKUP) {
                Ok(Msg::Stop) | Err(RecvTimeoutError::Disconnected) => break,
                Ok(Msg::Wake) => {
                    std::thread::sleep(COALESCE);
                    let mut stop = false;
                    while let Ok(m) = rx.try_recv() {
                        stop |= matches!(m, Msg::Stop);
                    }
                    if stop {
                        break;
                    }
                }
                Err(RecvTimeoutError::Timeout) => {}
            }
            let now = watcher.read();
            if let (Some(p), Some(n)) = (&last, &now)
                && let Some(on) = transition(Some((&p.0, p.1)), (&n.0, n.1))
            {
                Card::new(Kind::Mic, on).detail(watcher.name()).show(app);
            }
            last = now;
        }
    }
    if com {
        unsafe { CoUninitialize() };
    }
}

#[cfg(test)]
mod tests {
    use super::transition;

    #[test]
    fn only_same_device_mute_change_is_a_transition() {
        assert_eq!(transition(None, ("a", true)), None, "ilk okuma");
        assert_eq!(transition(Some(("a", false)), ("a", false)), None);
        assert_eq!(transition(Some(("a", false)), ("a", true)), Some(false));
        assert_eq!(transition(Some(("a", true)), ("a", false)), Some(true));
        assert_eq!(
            transition(Some(("a", true)), ("b", false)),
            None,
            "aygıt değişti"
        );
    }
}
