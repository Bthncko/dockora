import { commands, report } from "../../lib/ipc";
import { t } from "../../lib/i18n";
import { BellIcon, CloseIcon } from "../../widgets/icons";
import type { Drop } from "./noticeDrop";
import styles from "./Flyout.module.css";

/**
 * Bildirim damlası: hapın içinde uygulama simgesi + başlık (önizleme); üzerine gelince
 * uygulama adı ve tam metin. Tıklayınca gönderen uygulama açılır (bildirim kartıyla aynı).
 */
export function NoticeDrop({
  drop,
  expanded,
  onDone,
}: {
  drop: Drop;
  expanded: boolean;
  onDone: () => void;
}) {
  const title = drop.title || drop.app || t("Bildirim");
  const body = drop.title ? drop.body : "";
  const open = () => {
    commands.notifyActivate(drop.id).catch(report("notify_activate"));
    onDone();
  };
  return (
    <div
      className={styles.drop}
      data-open={expanded || undefined}
      role="button"
      tabIndex={0}
      aria-label={`${drop.app}: ${title}${body ? `. ${body}` : ""}`}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") open();
      }}
    >
      {drop.icon ? (
        <img className={styles.dropIcon} src={drop.icon} alt="" draggable={false} />
      ) : (
        <span className={styles.dropIcon} data-fallback>
          <BellIcon size={15} />
        </span>
      )}
      <div className={styles.dropText}>
        {expanded && drop.app && drop.app !== title && (
          <span className={styles.dropApp}>{drop.app}</span>
        )}
        <span className={styles.dropTitle}>{title}</span>
        {expanded && body && <span className={styles.dropBody}>{body}</span>}
      </div>
      {drop.count > 1 && !expanded && <span className={styles.dropCount}>+{drop.count - 1}</span>}
      {expanded && (
        <button
          type="button"
          className={styles.dropClose}
          aria-label={t("Kapat")}
          onClick={(e) => {
            e.stopPropagation();
            onDone();
          }}
        >
          <CloseIcon size={10} />
        </button>
      )}
    </div>
  );
}
