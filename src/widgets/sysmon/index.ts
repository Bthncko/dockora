import type { SysmonView } from "../../lib/ipc";
import type { WidgetDefinition } from "../types";
import { SysmonBar } from "./Bar";
import { SysmonOptions } from "./Options";
import { SysmonPopup } from "./Popup";
import { SysmonSettings } from "./Settings";
import { t } from "../../lib/i18n";

export interface SysmonConfig {
  view: SysmonView;
  /** Yüzde ve çubuk görünümünde hangi göstergeler (çubukta ağ yok). */
  metrics?: ("cpu" | "ram" | "net")[];
}

export const sysmonWidget: WidgetDefinition<SysmonConfig> = {
  id: "sysmon",
  get name() {
    return t("Sistem izleyici");
  },
  category: "system",
  get description() {
    return t("İşlemci, bellek ve ağ kullanımı; tıklayınca diskler ve süreçler.");
  },
  defaultSection: "right",
  Bar: SysmonBar,
  Popup: SysmonPopup,
  popupSize: { width: 340, height: 480 },
  defaultConfig: { view: "compact", metrics: ["cpu", "ram"] },
  Options: SysmonOptions,
  Settings: SysmonSettings,
};
