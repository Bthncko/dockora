import { useEffect, useRef, useState } from "react";
import { commands, report, type ClipItem } from "../../lib/ipc";
import { nf, t } from "../../lib/i18n";
import { CloseIcon } from "../../widgets/icons";
import { Btn } from "./activityParts";
import { COLOR, act } from "./activityUtil";
import styles from "./Flyout.module.css";

/** "Panoya konuldu" geri bildiriminin süresi (ms). */
const COPIED_MS = 1400;

// --- simgeler ------------------------------------------------------------------------

function Glyph({ size, children }: { size: number; children: React.ReactNode }) {
  return (
    <svg
      className={styles.actGlyph}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

function ClipGlyph({ size }: { size: number }) {
  return (
    <Glyph size={size}>
      <rect x="5" y="4.5" width="14" height="16" rx="2.4" />
      <path d="M9 4.5V3.8c0-.5.4-.8.8-.8h4.4c.4 0 .8.3.8.8v.7" />
      <path d="M8.6 10.5h6.8M8.6 14h4.4" />
    </Glyph>
  );
}

function KindGlyph({ kind }: { kind: ClipItem["kind"] }) {
  switch (kind) {
    case "files":
      return (
        <Glyph size={16}>
          <path d="M3.5 7a1.6 1.6 0 011.6-1.6h4.2l2 2.3h7.6A1.6 1.6 0 0120.5 9.3v8.2a1.6 1.6 0 01-1.6 1.6H5.1a1.6 1.6 0 01-1.6-1.6z" />
        </Glyph>
      );
    case "image":
      return (
        <Glyph size={16}>
          <rect x="4" y="5" width="16" height="14" rx="2.4" />
          <circle cx="9" cy="10" r="1.4" />
          <path d="M5 17l4.6-4.4 3.4 3.2 2.4-2.2L19 17" />
        </Glyph>
      );
    default:
      return (
        <Glyph size={16}>
          <path d="M5.5 7V5.8h13V7M12 5.8v12.4M9.5 18.2h5" />
        </Glyph>
      );
  }
}

function CheckGlyph() {
  return (
    <Glyph size={16}>
      <path d="M5.5 12.8l4.2 4.2 8.8-9.6" />
    </Glyph>
  );
}

// --- geniş görünüm -------------------------------------------------------------------

function Row({
  item,
  copied,
  onPick,
}: {
  item: ClipItem;
  copied: boolean;
  onPick: (item: ClipItem) => void;
}) {
  const label =
    item.kind === "files"
      ? `${item.preview}${item.count > 3 ? ` · ${nf({ maximumFractionDigits: 0 }).format(item.count)}` : ""}`
      : item.preview;
  return (
    <div className={styles.clipRow} data-copied={copied || undefined} title={item.preview}>
      <button type="button" className={styles.clipPick} onClick={() => onPick(item)}>
        <span className={styles.clipIcon} data-kind={item.kind}>
          {copied ? (
            <CheckGlyph />
          ) : item.thumb ? (
            <img src={item.thumb} alt="" draggable={false} />
          ) : (
            <KindGlyph kind={item.kind} />
          )}
        </span>
        <span className={styles.clipText}>{copied ? t("Panoya konuldu") : label}</span>
      </button>
      <button
        type="button"
        className={styles.clipDel}
        aria-label={t("Geçmişten sil")}
        title={t("Geçmişten sil")}
        onClick={() => commands.clipboardRemove(item.id).catch(report("clipboard_remove"))}
      >
        <CloseIcon size={9} />
      </button>
    </div>
  );
}

/** Geniş görünümde pano geçmişi: öğeye tıklayınca panoya geri konur (yeni kayıt açılmaz). */
export function ClipboardSection({ items, release }: { items: ClipItem[]; release: () => void }) {
  const [copied, setCopied] = useState<number | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const pick = (item: ClipItem) =>
    commands
      .clipboardRestore(item.id)
      .then(() => {
        setCopied(item.id);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setCopied(null), COPIED_MS);
        release();
      })
      .catch(report("clipboard_restore"));
  const count = nf({ maximumFractionDigits: 0 }).format(items.length);
  return (
    <div className={styles.clip} style={act(COLOR.clipboard)}>
      <div className={styles.shelfHead}>
        <span className={styles.shelfTitle}>
          <ClipGlyph size={18} />
          <b>{t("Pano")}</b>
          {items.length > 0 && <span>{count}</span>}
        </span>
        {items.length > 0 && (
          <span className={styles.shelfBtns}>
            <Btn onClick={() => commands.clipboardClear().catch(report("clipboard_clear"))}>
              {t("Geçmişi temizle")}
            </Btn>
          </span>
        )}
      </div>
      {items.length === 0 ? (
        <div className={styles.clipEmpty}>{t("Kopyaladıkların burada görünür")}</div>
      ) : (
        <div className={styles.clipList}>
          {items.map((it) => (
            <Row key={it.id} item={it} copied={copied === it.id} onPick={pick} />
          ))}
        </div>
      )}
    </div>
  );
}
