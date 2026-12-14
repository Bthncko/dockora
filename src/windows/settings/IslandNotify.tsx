import { useEffect, useState } from "react";
import {
  commands,
  report,
  type FlyoutsConfig,
  type NotifyTarget,
  type RecentApp,
} from "../../lib/ipc";
import { useConfig } from "../../lib/store";
import { BellIcon } from "../../widgets/icons";
import { Row, Segmented, Toggle } from "./controls";
import styles from "./Settings.module.css";
import { t } from "../../lib/i18n";

type Island = FlyoutsConfig["island"];

/** Bir AUMID'den okunur ad (kayıtlı listede olmayan izinli uygulamalar için). */
const shortId = (aumid: string) => aumid.split("!")[0].split("_")[0] || aumid;

/**
 * Ada bildirimleri: bildirimin nereye gideceği ve oyun modu izin listesi. Satırlar
 * "Canlı etkinlikler" kartının içinde durur (üstteki `Card` sarmalar).
 */
export function IslandNotify({
  isl,
  off,
  set,
}: {
  isl: Island;
  off: boolean;
  set: (change: Partial<Island>) => void;
}) {
  const config = useConfig();
  const own = config?.ownNotifications ?? true;
  const [recent, setRecent] = useState<RecentApp[]>([]);
  useEffect(() => {
    let alive = true;
    commands
      .notifyRecentApps()
      .then((l) => alive && setRecent(l))
      .catch(report("notify_recent_apps"));
    return () => {
      alive = false;
    };
  }, []);
  const allowed = isl.gameNotifyApps;
  const has = (aumid: string) => allowed.some((a) => a.toLowerCase() === aumid.toLowerCase());
  const toggle = (aumid: string, on: boolean) =>
    set({
      gameNotifyApps: on
        ? [...allowed, aumid]
        : allowed.filter((a) => a.toLowerCase() !== aumid.toLowerCase()),
    });
  const extra = allowed.filter(
    (a) => !recent.some((r) => r.aumid.toLowerCase() === a.toLowerCase()),
  );
  const rows: RecentApp[] = [
    ...recent,
    ...extra.map((aumid) => ({ aumid, name: shortId(aumid), icon: null })),
  ];
  const gameOff = off || !own || isl.notifyTarget === "card";
  return (
    <>
      <Row
        label={t("Bildirimler nereye gelsin")}
        hint={
          own
            ? t(
                "Ada açıkken uygulama bildirimleri bildirim kartı olarak, hapın içinden kısa bir damla olarak ya da ikisi birden gelir. Damlada simge ve başlık görünür; üzerine gelince tam metin açılır, tıklayınca uygulama açılır.",
              )
            : t(
                'Önce Genel bölümünden "Bildirimler dock tarzında" açılmalı; yoksa bildirimleri Windows gösterir.',
              )
        }
      >
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.button}
            disabled={off || !own}
            title={t("Örnek bir bildirim gösterir (seçili yere)")}
            onClick={() => commands.notifyTest(true).catch(report("notify_test"))}
          >
            {t("Dene")}
          </button>
          <Segmented<NotifyTarget>
            label={t("Bildirimler nereye gelsin")}
            value={isl.notifyTarget}
            disabled={off || !own}
            options={[
              { value: "card", label: t("Kart") },
              { value: "island", label: t("Ada") },
              { value: "both", label: t("İkisi") },
            ]}
            onChange={(notifyTarget) => set({ notifyTarget })}
          />
        </div>
      </Row>
      <Row
        label={t("Oyun modu")}
        hint={t(
          'Tam ekran oyunda ya da uygulamada ada gizlenir ve bildirimler sessiz kalır. Burada seçtiğin uygulamaların bildirimi yine de kısa bir damla olarak görünür (özel tam ekran oyunlarda pencere oyunu küçülteceği için görünmez). Yalnızca "Ada" ya da "İkisi" seçiliyken çalışır.',
        )}
      />
      {rows.length === 0 ? (
        <Row
          label={<span className={styles.rowHint}>{t("Henüz bildirim gelen uygulama yok")}</span>}
        />
      ) : (
        rows.map((a) => (
          <Row
            key={a.aumid}
            label={
              <span className={styles.appLabel}>
                {a.icon ? (
                  <img className={styles.appIcon} src={a.icon} alt="" draggable={false} />
                ) : (
                  <span className={styles.appIcon} data-fallback>
                    <BellIcon size={13} />
                  </span>
                )}
                {a.name || shortId(a.aumid)}
              </span>
            }
          >
            <Toggle
              label={t("Oyun modunda göster: {app}", { app: a.name || shortId(a.aumid) })}
              checked={has(a.aumid)}
              disabled={gameOff}
              onChange={(on) => toggle(a.aumid, on)}
            />
          </Row>
        ))
      )}
    </>
  );
}
