import { t } from "../../lib/i18n";
import type { ClaudeLive } from "../../lib/ipc";

/** Kullanıcının bilmesi gereken Claude durumu: bekliyor ya da görülmemiş biten iş. */
export function claudeStatus(live: ClaudeLive | undefined): string | null {
  if (live?.waiting?.kind === "permission") return t("Claude izin bekliyor");
  if (live?.waiting) return t("Claude cevabını bekliyor");
  return live?.unseen ? t("Claude işini bitirdi") : null;
}
