//! Canlı şarkı sözleri (A9): LRCLIB'den (`lrclib.net`) zaman damgalı söz (LRC) çekilir.
//!
//! Yalnızca `flyouts.island.liveLyrics` açıkken ağa çıkılır (üçüncü taraf istek). Webview CSP'si
//! `lrclib.net`'e izin vermediği için istek burada, ortak `http` istemcisiyle yapılır.
//! Önbellek yalnızca bellekte ve sınırlıdır; ağ hatası önbelleğe alınmaz (sonraki şarkıda /
//! yeniden denemede tekrar sorulur), "söz yok" (404) alınır. Yalnızca düz söz (`plainLyrics`)
//! olan şarkılar "söz yok" sayılır. Şarkı adı / sanatçı dışında kullanıcıya dair bir şey gönderilmez.

use std::collections::VecDeque;
use std::sync::Mutex;

use serde_json::Value;
use tauri::State;

use super::http;
use crate::config::ConfigStore;

const BASE: &str = "https://lrclib.net/api";
const USER_AGENT: &str = "Dockora (https://github.com/Bthncko/dockora)";
/// Bellek önbelleğinde tutulan en çok şarkı.
const CACHE_MAX: usize = 64;
/// `/api/search` sonucunda süre farkı en çok bu kadar saniye olabilir.
const DURATION_SLACK: f64 = 3.0;

/// (anahtar, sonuç): sonuç `None` = söz yok.
static CACHE: Mutex<VecDeque<(String, Option<String>)>> = Mutex::new(VecDeque::new());

fn cache_get(key: &str) -> Option<Option<String>> {
    let cache = CACHE.lock().ok()?;
    cache.iter().find(|(k, _)| k == key).map(|(_, v)| v.clone())
}

fn cache_put(key: String, value: Option<String>) {
    if let Ok(mut cache) = CACHE.lock() {
        cache.retain(|(k, _)| *k != key);
        cache.push_back((key, value));
        while cache.len() > CACHE_MAX {
            cache.pop_front();
        }
    }
}

/// URL sorgu değeri için yüzde kodlama (RFC 3986 ayrılmamış karakterler hariç hepsi).
fn encode(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 8);
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

fn query(params: &[(&str, &str)]) -> String {
    params
        .iter()
        .filter(|(_, v)| !v.is_empty())
        .map(|(k, v)| format!("{k}={}", encode(v)))
        .collect::<Vec<_>>()
        .join("&")
}

/// Kayıttaki zaman damgalı söz; boşsa ya da yalnız düz söz varsa `None`.
fn synced_of(v: &Value) -> Option<String> {
    v.get("syncedLyrics")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
}

/// `/api/search` yanıtından (kayıt dizisi) süresi `duration` ± 3 sn içinde olan, zaman damgalı sözü
/// olan ilk kayıt. Süre bilinmiyorsa (0) hiçbiri seçilmez (yanlış şarkı sözünden iyidir boşluk).
fn pick_search(list: &Value, duration: u32) -> Option<String> {
    if duration == 0 {
        return None;
    }
    list.as_array()?.iter().find_map(|rec| {
        let d = rec.get("duration").and_then(Value::as_f64)?;
        ((d - f64::from(duration)).abs() <= DURATION_SLACK)
            .then(|| synced_of(rec))
            .flatten()
    })
}

fn get_json(path: &str, params: &[(&str, &str)]) -> Result<Option<Value>, String> {
    let url = format!("{BASE}/{path}?{}", query(params));
    let res = http::request(
        "GET",
        &url,
        &[("User-Agent", USER_AGENT), ("Accept", "application/json")],
        None,
    )
    .map_err(|_| "lrclib.net'e ulaşılamadı".to_string())?;
    match res.status {
        200 => serde_json::from_str(&res.body)
            .map(Some)
            .map_err(|_| "beklenmeyen yanıt".to_string()),
        404 => Ok(None),
        s => Err(format!("lrclib.net HTTP {s}")),
    }
}

fn lookup(title: &str, artist: &str, album: &str, duration: u32) -> Result<Option<String>, String> {
    let dur = duration.to_string();
    let dur = if duration > 0 { dur.as_str() } else { "" };
    let exact = get_json(
        "get",
        &[
            ("track_name", title),
            ("artist_name", artist),
            ("album_name", album),
            ("duration", dur),
        ],
    )?;
    if let Some(found) = exact.as_ref().and_then(synced_of) {
        return Ok(Some(found));
    }
    // Bulunamadı ya da yalnız düz söz var: aramada süresi tutan zaman damgalı kayıt olabilir.
    let list = get_json("search", &[("track_name", title), ("artist_name", artist)])?;
    if let Some(found) = list.as_ref().and_then(|l| pick_search(l, duration)) {
        return Ok(Some(found));
    }
    // Şarkı değişirken oynatıcı bir an eski şarkının süresini bildirebilir; ad + sanatçı +
    // albüm üçü birden tutuyorsa süresiz tam eşleşme de güvenilirdir.
    if duration == 0 || album.is_empty() {
        return Ok(None);
    }
    let loose = get_json(
        "get",
        &[
            ("track_name", title),
            ("artist_name", artist),
            ("album_name", album),
        ],
    )?;
    Ok(loose.as_ref().and_then(synced_of))
}

/// Şarkının zaman damgalı sözü (LRC metni); yoksa `null`. Ayar kapalıysa hiç istek yapılmaz.
#[tauri::command]
pub async fn lyrics_get(
    config: State<'_, ConfigStore>,
    title: String,
    artist: String,
    album: String,
    duration_secs: u32,
) -> Result<Option<String>, String> {
    if !config.get().flyouts.island.live_lyrics || title.trim().is_empty() {
        return Ok(None);
    }
    let key = format!(
        "{}\u{1}{}\u{1}{}\u{1}{duration_secs}",
        title.to_lowercase(),
        artist.to_lowercase(),
        album.to_lowercase()
    );
    if let Some(hit) = cache_get(&key) {
        return Ok(hit);
    }
    let found = tauri::async_runtime::spawn_blocking(move || {
        lookup(title.trim(), artist.trim(), album.trim(), duration_secs)
    })
    .await
    .map_err(|e| e.to_string())??;
    cache_put(key, found.clone());
    Ok(found)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn encodes_query_values() {
        assert_eq!(encode("AC/DC & Co"), "AC%2FDC%20%26%20Co");
        assert_eq!(encode("Şarkı"), "%C5%9Eark%C4%B1");
        assert_eq!(encode("a-b_c.d~e"), "a-b_c.d~e");
    }

    #[test]
    fn query_skips_empty_values() {
        let q = query(&[
            ("track_name", "A B"),
            ("album_name", ""),
            ("duration", "187"),
        ]);
        assert_eq!(q, "track_name=A%20B&duration=187");
    }

    #[test]
    fn synced_only_when_present() {
        assert_eq!(
            synced_of(&json!({"syncedLyrics": " [00:01.00] a "})).as_deref(),
            Some("[00:01.00] a")
        );
        assert_eq!(
            synced_of(&json!({"syncedLyrics": null, "plainLyrics": "x"})),
            None
        );
        assert_eq!(synced_of(&json!({"syncedLyrics": "  "})), None);
        assert_eq!(synced_of(&json!({})), None);
    }

    #[test]
    fn search_picks_by_duration() {
        let list = json!([
            {"duration": 250.0, "syncedLyrics": "[00:01.00] uzun"},
            {"duration": 200.0, "syncedLyrics": null},
            {"duration": 201.9, "syncedLyrics": "[00:01.00] dogru"},
        ]);
        assert_eq!(pick_search(&list, 200).as_deref(), Some("[00:01.00] dogru"));
        assert_eq!(pick_search(&list, 100), None);
        assert_eq!(pick_search(&list, 0), None);
        assert_eq!(pick_search(&json!({}), 200), None);
    }

    #[test]
    fn cache_replaces_and_is_capped() {
        cache_put("test-same".into(), None);
        cache_put("test-same".into(), Some("x".into()));
        assert_eq!(cache_get("test-same"), Some(Some("x".into())));
        for i in 0..(CACHE_MAX + 10) {
            cache_put(format!("test-cap-{i}"), Some(i.to_string()));
        }
        assert_eq!(cache_get("test-cap-0"), None);
        assert_eq!(
            cache_get(&format!("test-cap-{}", CACHE_MAX + 9)),
            Some(Some((CACHE_MAX + 9).to_string()))
        );
    }
}
