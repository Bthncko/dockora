import type { WidgetDefinition } from "../types";
import { AiUsageBar } from "./Bar";
import { AiUsageOptions } from "./Options";
import { AiUsagePopup } from "./Popup";
import { t } from "../../lib/i18n";

export interface AiUsageConfig {
  /** Yengeç duruma göre kılık değiştirir. */
  moods: boolean;
}

export const aiUsageWidget: WidgetDefinition<AiUsageConfig> = {
  id: "aiUsage",
  get name() {
    return t("AI kullanımı");
  },
  category: "info",
  get description() {
    return t(
      "Claude limitlerin: oturum (5 saat) ve haftalık yüzde, ne zaman sıfırlanacağıyla (/usage ile aynı).",
    );
  },
  defaultSection: "right",
  Bar: AiUsageBar,
  Popup: AiUsagePopup,
  Options: AiUsageOptions,
  popupSize: { width: 340, height: 560 },
  defaultConfig: { moods: true },
};
