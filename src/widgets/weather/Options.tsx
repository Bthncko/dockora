import { Row, Toggle } from "../../windows/settings/controls";
import type { WeatherConfig } from "./index";
import { t } from "../../lib/i18n";

type Detail = NonNullable<WeatherConfig["detail"]>[number];

/** Ayarlar → Araçlar → Hava durumu → Görünüm: çubuktaki ek ayrıntılar. */
export function WeatherOptions({
  config,
  onChange,
}: {
  config: WeatherConfig;
  onChange(c: WeatherConfig): void;
}) {
  const detail = config.detail ?? [];
  const toggle = (d: Detail, on: boolean) =>
    onChange({
      ...config,
      detail: on ? [...detail.filter((x) => x !== d), d] : detail.filter((x) => x !== d),
    });
  return (
    <>
      <Row label={t("Nem")} hint={t("Şehir satırında bağıl nem.")}>
        <Toggle
          label={t("Nem")}
          checked={detail.includes("humidity")}
          onChange={(on) => toggle("humidity", on)}
        />
      </Row>
      <Row label={t("Rüzgâr")} hint={t("Şehir satırında rüzgâr hızı.")}>
        <Toggle
          label={t("Rüzgâr")}
          checked={detail.includes("wind")}
          onChange={(on) => toggle("wind", on)}
        />
      </Row>
    </>
  );
}
