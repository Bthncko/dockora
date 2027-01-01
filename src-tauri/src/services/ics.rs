//! Takvim aboneliği (ICS) indirme (bölüm 6.4).
//!
//! Google Takvim'in ICS yanıtında CORS başlığı yok (denendi), bu yüzden dosya
//! frontend'den değil buradan indirilir. Ayrıştırma frontend'de (`ical.js`).
//! Ek bağımlılık olmasın diye WinRT `Windows.Web.Http.HttpClient`.
//!
//! Sunucuya güvenilmez: süre ve boyut sınırlı, internet adresleri yalnızca https.
//! Adresler gizlidir (bölüm 6.4): günlüğe yazılmaz.

use std::net::IpAddr;
use std::time::{Duration, Instant};

use windows::Foundation::Uri;
use windows::Storage::Streams::DataReader;
use windows::Web::Http::Filters::{HttpBaseProtocolFilter, HttpCacheReadBehavior};
use windows::Web::Http::{HttpClient, HttpCompletionOption};
use windows::core::{HSTRING, Interface};

use crate::error::{AppError, AppResult};
use crate::services::http;

/// İndirmenin tamamı en çok bu kadar sürer.
const TIMEOUT: Duration = Duration::from_secs(30);
/// Yıllık yoğun bir takvim bile birkaç MB.
const MAX_BYTES: usize = 20 * 1024 * 1024;
const CHUNK: u32 = 256 * 1024;

/// Bekleyen bir iş parçacığında çağrılmalı (ağ isteği bitene kadar bekler).
pub fn fetch(url: &str) -> AppResult<String> {
    crate::win::com_mta();
    download(&normalize(url)?, MAX_BYTES, TIMEOUT)
}

fn download(url: &str, max_bytes: usize, timeout: Duration) -> AppResult<String> {
    let deadline = Instant::now() + timeout;
    let filter = HttpBaseProtocolFilter::new()?;
    // Önbellekteki eski kopya değil, sunucudaki güncel takvim.
    filter
        .CacheControl()?
        .SetReadBehavior(HttpCacheReadBehavior::MostRecent)?;
    let client = HttpClient::Create(&filter)?;
    let uri = Uri::CreateUri(&HSTRING::from(url))?;
    // Önce yalnızca başlıklar: gövde sınırla, parça parça okunur.
    let get = client.GetWithOptionAsync(&uri, HttpCompletionOption::ResponseHeadersRead)?;
    http::wait(&get.cast()?, deadline)?;
    let response = get.GetResults()?.EnsureSuccessStatusCode()?;
    let open = response.Content()?.ReadAsInputStreamAsync()?;
    http::wait(&open.cast()?, deadline)?;
    let reader = DataReader::CreateDataReader(&open.GetResults()?)?;
    let mut data = Vec::new();
    loop {
        let load = reader.LoadAsync(CHUNK)?;
        http::wait(&load.cast()?, deadline)?;
        let n = load.GetResults()? as usize;
        if n == 0 {
            break;
        }
        if data.len() + n > max_bytes {
            return Err(AppError::InvalidInput("takvim dosyası çok büyük".into()));
        }
        let start = data.len();
        data.resize(start + n, 0);
        reader.ReadBytes(&mut data[start..])?;
    }
    // ICS'in varsayılanı UTF-8 (RFC 5545); baştaki BOM ayrıştırmayı bozar.
    let text = String::from_utf8_lossy(&data);
    Ok(text.trim_start_matches('\u{feff}').to_string())
}

/// `webcal://` ve `http://` → `https://`. Şifresiz http yalnızca yerel ağda
/// (ev sunucusu, NAS) kalır; internette adresin kendisi gizli anahtardır.
fn normalize(url: &str) -> AppResult<String> {
    let url = url.trim();
    let lower = url.to_ascii_lowercase();
    // Küçük harfe çevrilmiş kopyadan değil, özgün adresten (yol büyük/küçük harfe duyarlı).
    let rest = |scheme: &str| &url[scheme.len()..];
    if lower.starts_with("https://") {
        Ok(url.to_string())
    } else if lower.starts_with("webcal://") {
        Ok(format!("https://{}", rest("webcal://")))
    } else if lower.starts_with("http://") {
        let host = Uri::CreateUri(&HSTRING::from(url))?
            .Host()?
            .to_string_lossy();
        if is_local(&host) {
            Ok(url.to_string())
        } else {
            Ok(format!("https://{}", rest("http://")))
        }
    } else {
        Err(AppError::InvalidInput(
            "takvim adresi http(s) ya da webcal olmalı".into(),
        ))
    }
}

/// Yerel ağ adı ya da adresi mi (`nas`, `nas.local`, 192.168.x.x, ::1…).
fn is_local(host: &str) -> bool {
    let host = host
        .trim_matches(['[', ']'])
        .trim_end_matches('.')
        .to_ascii_lowercase();
    match host.parse::<IpAddr>() {
        Ok(IpAddr::V4(ip)) => ip.is_private() || ip.is_loopback() || ip.is_link_local(),
        Ok(IpAddr::V6(ip)) => {
            ip.is_loopback() || ip.is_unique_local() || ip.is_unicast_link_local()
        }
        Err(_) => {
            !host.is_empty()
                && !host.contains(':')
                && (!host.contains('.') || host.ends_with(".local"))
        }
    }
}

#[cfg(test)]
mod tests {
    use std::io::{Read, Write};
    use std::net::TcpListener;

    use super::*;

    /// Tek istek karşılayan yerel sunucu; `send` yanıtı yazar.
    fn serve(send: impl FnOnce(&mut std::net::TcpStream) + Send + 'static) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/a.ics", listener.local_addr().unwrap());
        std::thread::spawn(move || {
            let (mut s, _) = listener.accept().unwrap();
            let _ = s.read(&mut [0; 4096]);
            send(&mut s);
        });
        crate::win::com_mta();
        url
    }

    #[test]
    fn internet_is_https_only() {
        for (given, want) in [
            ("https://a.com/X.ics", "https://a.com/X.ics"),
            ("webcal://a.com/Xy.ics", "https://a.com/Xy.ics"),
            (" HTTP://a.com/Xy.ics ", "https://a.com/Xy.ics"),
            ("http://192.168.1.5:5232/u/c", "http://192.168.1.5:5232/u/c"),
            ("http://nas.local/c.ics", "http://nas.local/c.ics"),
            ("http://nas/c.ics", "http://nas/c.ics"),
            ("http://[::1]/c.ics", "http://[::1]/c.ics"),
            // Kullanıcı adı kılığındaki yerel adres yerel sayılmaz.
            (
                "http://192.168.1.5@a.com/c.ics",
                "https://192.168.1.5@a.com/c.ics",
            ),
            ("http://8.8.8.8/c.ics", "https://8.8.8.8/c.ics"),
        ] {
            assert_eq!(normalize(given).unwrap(), want, "{given}");
        }
        assert!(normalize("file:///c:/a.ics").is_err());
        assert!(normalize("a.com/x.ics").is_err());
    }

    #[test]
    fn reads_whole_body() {
        let body = format!("\u{feff}BEGIN:VCALENDAR ğüş {}", "x".repeat(700_000));
        let sent = body.clone();
        let url = serve(move |s| {
            let head = format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\n\r\n", sent.len());
            let _ = s.write_all(head.as_bytes());
            let _ = s.write_all(sent.as_bytes());
        });
        let got = download(&url, 1 << 20, TIMEOUT).unwrap();
        assert_eq!(got, body.trim_start_matches('\u{feff}'));
    }

    #[test]
    fn stops_at_size_limit() {
        let url = serve(|s| {
            let _ = s.write_all(b"HTTP/1.1 200 OK\r\nConnection: close\r\n\r\n");
            while s.write_all(&[b'x'; 65536]).is_ok() {}
        });
        assert!(matches!(
            download(&url, 1 << 20, TIMEOUT),
            Err(AppError::InvalidInput(_))
        ));
    }

    #[test]
    fn stops_at_deadline() {
        let url = serve(|s| {
            let _ = s.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 100\r\n\r\nabc");
            std::thread::sleep(Duration::from_secs(8));
        });
        let started = Instant::now();
        assert!(download(&url, 1 << 20, Duration::from_secs(1)).is_err());
        assert!(started.elapsed() < Duration::from_secs(4));
    }

    #[test]
    fn error_status_is_an_error() {
        let url = serve(|s| {
            let _ = s.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 2\r\n\r\nyo");
        });
        assert!(download(&url, 1 << 20, TIMEOUT).is_err());
    }

    /// Herkese açık Google takvimi hâlâ iniyor (sıkıştırma, parçalı gövde). Ağ gerektirir.
    #[test]
    #[ignore]
    fn fetches_google() {
        let text = fetch("webcal://calendar.google.com/calendar/ical/tr.turkish%23holiday%40group.v.calendar.google.com/public/basic.ics").unwrap();
        assert!(text.starts_with("BEGIN:VCALENDAR"));
        assert!(text.trim_end().ends_with("END:VCALENDAR"));
    }
}
