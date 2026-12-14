import { Row, Toggle } from "../../windows/settings/controls";
import type { BatteryConfig } from "./index";
import { t } from "../../lib/i18n";

/** Ayarlar → Araçlar → Pil → Görünüm. */
export function BatteryOptions({
  config,
  onChange,
}: {
  config: BatteryConfig;
  onChange(c: BatteryConfig): void;
}) {
  return (
    <>
      <Row label={t("Yüzde")} hint={t("Karonun üstünde pil yüzdesi.")}>
        <Toggle
          label={t("Yüzde")}
          checked={config.showPercent ?? true}
          onChange={(showPercent) => onChange({ ...config, showPercent })}
        />
      </Row>
      <Row label={t("Kalan süre")} hint={t("Pilde iken tahmini kalan süre (saat:dakika).")}>
        <Toggle
          label={t("Kalan süre")}
          checked={config.showTimeLeft ?? false}
          onChange={(showTimeLeft) => onChange({ ...config, showTimeLeft })}
        />
      </Row>
    </>
  );
}
