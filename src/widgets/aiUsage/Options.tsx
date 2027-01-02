import { Row, Toggle } from "../../windows/settings/controls";
import type { AiUsageConfig } from "./index";
import { t } from "../../lib/i18n";

/** Ayarlar → Araçlar → AI kullanımı → Görünüm. */
export function AiUsageOptions({
  config,
  onChange,
}: {
  config: AiUsageConfig;
  onChange(c: AiUsageConfig): void;
}) {
  return (
    <Row
      label={t("Yengeç hâlleri")}
      hint={t(
        "Müzik çalarken kulaklık takar, Claude çalışırken laptop açar, izin ya da cevap beklerken el sallar, boşta uyuklar. Limite, havaya ve yılbaşına göre de değişir.",
      )}
    >
      <Toggle
        label={t("Yengeç hâlleri")}
        checked={config.moods}
        onChange={(moods) => onChange({ ...config, moods })}
      />
    </Row>
  );
}
