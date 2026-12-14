import { Row, Toggle } from "../../windows/settings/controls";
import type { SysmonConfig } from "./index";
import { t } from "../../lib/i18n";

type Metric = NonNullable<SysmonConfig["metrics"]>[number];

/** Ayarlar → Araçlar → Sistem izleyici → Görünüm: hangi göstergeler çubukta. */
export function SysmonOptions({
  config,
  onChange,
}: {
  config: SysmonConfig;
  onChange(c: SysmonConfig): void;
}) {
  const metrics = config.metrics?.length ? config.metrics : (["cpu", "ram"] as Metric[]);
  const rows: { id: Metric; label: string; hint?: string }[] = [
    { id: "cpu", label: t("İşlemci") },
    { id: "ram", label: t("Bellek") },
    { id: "net", label: t("Ağ"), hint: t("İndirme hızı; çubuk görünümünde yer almaz.") },
  ];
  const set = (id: Metric, on: boolean) => {
    const next = (["cpu", "ram", "net"] as Metric[]).filter((m) =>
      m === id ? on : metrics.includes(m),
    );
    // En az bir gösterge kalır.
    if (next.length > 0) onChange({ ...config, metrics: next });
  };
  return (
    <>
      {rows.map((r) => (
        <Row key={r.id} label={r.label} hint={r.hint}>
          <Toggle
            label={r.label}
            checked={metrics.includes(r.id)}
            onChange={(on) => set(r.id, on)}
          />
        </Row>
      ))}
    </>
  );
}
