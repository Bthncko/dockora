//! Ada: toplantı bağlantısını (Meet / Zoom / Teams) varsayılan tarayıcıda açar (A4).
//!
//! Adres takvim etkinliğinden (açıklama, konum, URL) gelir, yani dışarıdan belirlenmiş bir
//! metindir: yalnızca bilinen sunuculardaki `https` bağlantıları açılır. Adres günlüğe yazılmaz.

use crate::error::AppError;

/// Açılmasına izin verilen toplantı sunucuları: tam ad ya da `.ad` ile biten alt alanlar.
const HOSTS: &[&str] = &[
    "meet.google.com",
    "zoom.us",
    ".zoom.us",
    "teams.microsoft.com",
    "teams.live.com",
];

/// Adres güvenli bir toplantı bağlantısıysa aynen döner, değilse `None`.
pub fn validate(url: &str) -> Option<&str> {
    let url = url.trim();
    if url.len() > 2048
        || url
            .chars()
            .any(|c| c.is_control() || c.is_whitespace() || c == '\\')
    {
        return None;
    }
    let rest = url.strip_prefix("https://").or_else(|| {
        // `https` büyük harfle de yazılabilir.
        let (scheme, rest) = url.split_at_checked(8)?;
        scheme.eq_ignore_ascii_case("https://").then_some(rest)
    })?;
    let authority = rest.split(['/', '?', '#']).next()?;
    // Kullanıcı bilgisi (`ad@sunucu`) kandırmacası yok; kapı da yalnızca 443.
    if authority.contains('@') {
        return None;
    }
    let host = match authority.rsplit_once(':') {
        Some((h, "443")) => h,
        Some(_) => return None,
        None => authority,
    };
    let host = host.to_ascii_lowercase();
    let known = HOSTS.iter().any(|h| {
        if h.starts_with('.') {
            host.len() > h.len() && host.ends_with(h)
        } else {
            host == *h
        }
    });
    known.then_some(url)
}

#[tauri::command]
pub fn open_meeting_link(url: String) -> Result<(), String> {
    let ok = validate(&url)
        .ok_or_else(|| AppError::InvalidInput("toplantı bağlantısı tanınmadı".into()))
        .map_err(String::from)?;
    super::launcher::open_uri(ok).map_err(Into::into)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn known_hosts() {
        for u in [
            "https://meet.google.com/abc-defg-hij",
            "https://meet.google.com/abc-defg-hij?authuser=1",
            "https://zoom.us/j/123456789?pwd=x",
            "https://us02web.zoom.us/j/123456789",
            "https://teams.microsoft.com/l/meetup-join/19%3ameeting",
            "https://teams.live.com/meet/9876543",
            "HTTPS://Meet.Google.com/abc",
            "https://meet.google.com:443/abc",
        ] {
            assert_eq!(validate(u), Some(u), "{u}");
        }
    }

    #[test]
    fn rejects_the_rest() {
        for u in [
            "http://meet.google.com/abc",
            "javascript:alert(1)",
            "file:///C:/Windows/System32/calc.exe",
            "calc.exe",
            "https://evil.example/zoom.us",
            "https://zoom.us.evil.example/j/1",
            "https://evilzoom.us/j/1",
            "https://meet.google.com@evil.example/x",
            "https://evil.example@meet.google.com/x",
            "https://meet.google.com:8443/x",
            "https://meet.google.com/a b",
            "https://meet.google.com/a\\..\\b",
            "https://.zoom.us/j/1",
            "https://",
            "",
        ] {
            assert_eq!(validate(u), None, "{u}");
        }
    }
}
