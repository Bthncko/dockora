// Toplantı bağlantısı bulma (Ada A4): etkinliğin açıklaması, konumu ve URL'sinden Google Meet,
// Zoom ya da Teams adresi. Burada yalnızca ön süzme var; açmadan önce Rust (`services/meeting.rs`)
// aynı kuralla yeniden doğrular. Adresler gizli sayılır: günlüğe yazılmaz.

const HOSTS = ["meet.google.com", "zoom.us", "teams.microsoft.com", "teams.live.com"];

/** Metindeki http(s) adresleri; kapanış işaretleri adresin parçası sayılmaz. */
const URL_RE = /https:\/\/[^\s<>"'\\]+/gi;

function known(host: string): boolean {
  return HOSTS.some((h) => host === h || (h === "zoom.us" && host.endsWith(".zoom.us")));
}

/** Adres bilinen bir toplantı sunucusunda (yalnızca https, 443) ise temizlenmiş hâli, yoksa null. */
export function meetingUrl(raw: string): string | null {
  const cleaned = raw.trim().replace(/[)\].,;:!?]+$/, "");
  let u: URL;
  try {
    u = new URL(cleaned);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password) return null;
  if (u.port && u.port !== "443") return null;
  return known(u.hostname.toLowerCase()) ? cleaned : null;
}

/** Verilen metinlerden (sırayla) ilk toplantı bağlantısı; yoksa null. */
export function findMeetingLink(...texts: (string | null | undefined)[]): string | null {
  for (const text of texts) {
    if (!text) continue;
    // Doğrudan adres ya da metnin içinde geçen adresler.
    const direct = meetingUrl(text);
    if (direct) return direct;
    for (const m of text.matchAll(URL_RE)) {
      const found = meetingUrl(m[0]);
      if (found) return found;
    }
  }
  return null;
}
