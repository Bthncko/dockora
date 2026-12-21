import { commands, report } from "../../lib/ipc";
import { dtf, t } from "../../lib/i18n";
import type { CalEvent } from "../../widgets/calendar/ics";
import { format } from "../../widgets/timer/clock";
import { useTick } from "./env";
import { Btn, Ring } from "./activityParts";
import { act, COLOR } from "./activityUtil";
import styles from "./Flyout.module.css";

const timeFmt = () => dtf({ hour: "2-digit", minute: "2-digit" });

/** Başlamasına kalan süre (ms); başladıysa 0'a sabitlenir. */
const toStart = (ev: CalEvent, now: number) => Math.max(0, ev.start.getTime() - now);

/** Geri sayım penceresinin ne kadarının geçtiği (0–1). */
const elapsed = (ev: CalEvent, now: number, leadMin: number) =>
  Math.min(1, Math.max(0, 1 - toStart(ev, now) / (leadMin * 60_000)));

/** Kompakt sol: başlamaya doğru dolan halka. */
export function CalendarLeft({ ev, leadMin }: { ev: CalEvent; leadMin: number }) {
  const now = useTick(true, 500);
  return <Ring progress={elapsed(ev, now, leadMin)} size={22} />;
}

/** Kompakt sağ: kalan süre, başlayınca "Şimdi". */
export function CalendarRight({ ev }: { ev: CalEvent }) {
  const now = useTick(true, 500);
  const started = ev.start.getTime() <= now;
  return (
    <span className={styles.actClock} style={{ minWidth: 38 }}>
      {started ? t("Şimdi") : format(toStart(ev, now))}
    </span>
  );
}

/** Geniş görünümde: toplantı adı, saati, kalan süre ve (varsa) "Katıl". */
export function CalendarSection({ ev, leadMin }: { ev: CalEvent; leadMin: number }) {
  const now = useTick(true, 500);
  const started = ev.start.getTime() <= now;
  const fmt = timeFmt();
  const place = ev.location && ev.location !== ev.link && !/^https?:\/\//i.test(ev.location);
  const sub = `${fmt.format(ev.start)}–${fmt.format(ev.end)}${place ? ` · ${ev.location}` : ""}`;
  const link = ev.link;
  return (
    <div className={styles.actRow} style={act(started ? COLOR.downloaded : COLOR.calendar)}>
      <div className={styles.actHead}>
        <Ring progress={started ? 1 : elapsed(ev, now, leadMin)} size={34} />
        <div className={styles.islandClaudeText}>
          <span className={styles.dlName}>{ev.title}</span>
          <span className={styles.islandClaudeSub}>{sub}</span>
        </div>
        <span className={styles.actBig}>{started ? t("Şimdi") : format(toStart(ev, now))}</span>
      </div>
      {link && (
        <div className={styles.actBtns}>
          <Btn primary onClick={() => commands.openMeetingLink(link).catch(report("meeting_link"))}>
            {t("Katıl")}
          </Btn>
        </div>
      )}
    </div>
  );
}
