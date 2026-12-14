import { Row, Segmented, Toggle } from "../../windows/settings/controls";
import type { ClockConfig } from "./index";
import { t } from "../../lib/i18n";

/** Ayarlar → Araçlar → Saat → Görünüm: saate özel seçenekler. */
export function ClockOptions({
  config,
  onChange,
}: {
  config: ClockConfig;
  onChange(c: ClockConfig): void;
}) {
  return (
    <>
      <Row label={t("Saniye")}>
        <Toggle
          label={t("Saniye")}
          checked={config.showSeconds}
          onChange={(showSeconds) => onChange({ ...config, showSeconds })}
        />
      </Row>
      <Row label={t("Tarih")}>
        <Toggle
          label={t("Tarih")}
          checked={config.showDate ?? true}
          onChange={(showDate) => onChange({ ...config, showDate })}
        />
      </Row>
      <Row label={t("Saat biçimi")}>
        <Segmented<NonNullable<ClockConfig["hourCycle"]>>
          label={t("Saat biçimi")}
          value={config.hourCycle ?? "auto"}
          options={[
            { value: "auto", label: t("Otomatik") },
            { value: "12", label: t("12 saat") },
            { value: "24", label: t("24 saat") },
          ]}
          onChange={(hourCycle) => onChange({ ...config, hourCycle })}
        />
      </Row>
      <Row label={t("Tarih biçimi")}>
        <Segmented<NonNullable<ClockConfig["dateFormat"]>>
          label={t("Tarih biçimi")}
          value={config.dateFormat ?? "short"}
          options={[
            { value: "short", label: t("Kısa") },
            { value: "numeric", label: t("Sayısal") },
            { value: "long", label: t("Uzun") },
          ]}
          onChange={(dateFormat) => onChange({ ...config, dateFormat })}
        />
      </Row>
    </>
  );
}
