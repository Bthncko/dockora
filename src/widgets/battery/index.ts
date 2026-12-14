import type { WidgetDefinition } from "../types";
import { BatteryBar } from "./Bar";
import { BatteryOptions } from "./Options";
import { BatteryPopup } from "./Popup";
import { t } from "../../lib/i18n";

export interface BatteryConfig {
  showPercent?: boolean;
  showTimeLeft?: boolean;
}

export const batteryWidget: WidgetDefinition<BatteryConfig> = {
  id: "battery",
  get name() {
    return t("Pil");
  },
  category: "system",
  get description() {
    return t("Pil yüzdesi; tıklayınca enerji tasarrufu, güç modu, parlaklık ve ekran ayarları.");
  },
  defaultSection: "right",
  Bar: BatteryBar,
  Popup: BatteryPopup,
  Options: BatteryOptions,
  popupSize: { width: 320, height: 520 },
  defaultConfig: { showPercent: true, showTimeLeft: false },
};
