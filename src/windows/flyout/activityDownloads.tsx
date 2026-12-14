import { commands, report, type DownloadActive, type DownloadFinished } from "../../lib/ipc";
import { nf, t } from "../../lib/i18n";
import { bytes, rate } from "../../widgets/sysmon/format";
import { Btn, Ring } from "./activityParts";
import { COLOR, act } from "./activityUtil";
import styles from "./Flyout.module.css";

/** "320 KB" (bir MB'nin altı), yoksa "8,2 GB" / "245 MB". */
function size(n: number) {
  return n < 1024 ** 2 ? `${nf({ maximumFractionDigits: 0 }).format(n / 1024)} KB` : bytes(n);
}

const nameOf = (a: { name: string }) => a.name.trim() || t("İndirme");

/** İndirme ilerlemesi (0–1); toplam bilinmiyorsa yok. */
const fraction = (a: DownloadActive) =>
  a.total && a.total > 0 ? Math.min(1, a.bytes / a.total) : null;

/** Tek halka: tek indirme belli toplamla doluyorsa ilerleme, aksi halde dönen yay. */
export function DownloadsLeft({ active }: { active: DownloadActive[] }) {
  const p = active.length === 1 ? fraction(active[0]) : null;
  return <Ring progress={p ?? 0} spin={p === null} size={22} />;
}

/** Hapta hız (birden çoksa toplamı); durmuşsa indirilen boyut. */
export function DownloadsRight({ active }: { active: DownloadActive[] }) {
  const speed = active.reduce((s, a) => s + a.speed, 0);
  const text = speed > 0 ? rate(speed) : size(active.reduce((s, a) => s + a.bytes, 0));
  return (
    <span
      className={styles.actClock}
      data-paused={speed === 0 || undefined}
      style={{ minWidth: 62 }}
    >
      {text}
    </span>
  );
}

function Check({ size: px }: { size: number }) {
  return (
    <svg width={px} height={px} viewBox="0 0 24 24" className={styles.dlCheck} aria-hidden>
      <circle cx={12} cy={12} r={9} className={styles.dlCheckDisc} />
      <path d="M7.8 12.4l3 3 5.6-6.2" className={styles.dlCheckMark} />
    </svg>
  );
}

export function DoneLeft() {
  return <Check size={22} />;
}

/** "İndirildi" küçük etiketi ve altında kırpılmış dosya adı. */
export function DoneRight({ file }: { file: DownloadFinished }) {
  return (
    <span className={styles.dlDone}>
      <b>{t("İndirildi")}</b>
      <span>{file.name}</span>
    </span>
  );
}

function ActiveRow({ a }: { a: DownloadActive }) {
  const p = fraction(a);
  const sub = a.paused
    ? t("Duraklatıldı · {size}", { size: size(a.bytes) })
    : a.total
      ? `${size(a.bytes)} / ${size(a.total)} · ${rate(a.speed)}`
      : `${size(a.bytes)} · ${rate(a.speed)}`;
  return (
    <div className={styles.liveRow} style={act(COLOR.download)}>
      <Ring progress={p ?? 0} spin={p === null && !a.paused} size={30} />
      <div className={styles.islandClaudeText}>
        <span className={styles.dlName}>{nameOf(a)}</span>
        <span className={styles.islandClaudeSub}>{sub}</span>
      </div>
    </div>
  );
}

function FinishedRow({ f }: { f: DownloadFinished }) {
  return (
    <div className={styles.actRow} style={act(COLOR.downloaded)}>
      <div className={styles.actHead}>
        <Check size={30} />
        <div className={styles.islandClaudeText}>
          <span className={styles.dlName}>{f.name}</span>
          <span className={styles.islandClaudeSub}>
            {t("İndirildi")} · {size(f.size)}
          </span>
        </div>
      </div>
      <div className={styles.actBtns}>
        <Btn primary onClick={() => commands.downloadsOpen(f.path).catch(report("downloads_open"))}>
          {t("Aç")}
        </Btn>
        <Btn onClick={() => commands.downloadsReveal(f.path).catch(report("downloads_reveal"))}>
          {t("Klasörde göster")}
        </Btn>
      </div>
    </div>
  );
}

/** Geniş görünümde: sürmekte olan indirmeler ve yeni inen dosyalar ("Aç" / "Klasörde göster"). */
export function DownloadsSection({
  active,
  finished,
}: {
  active: DownloadActive[];
  finished: DownloadFinished[];
}) {
  return (
    <div className={styles.liveBlock}>
      {active.map((a, i) => (
        <ActiveRow key={`${i}:${a.name}`} a={a} />
      ))}
      {finished.map((f) => (
        <FinishedRow key={f.path} f={f} />
      ))}
    </div>
  );
}
