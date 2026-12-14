import type { CSSProperties } from "react";
import type { Backdrop, Config, FlyoutShow, FlyoutStyle, FlyoutsConfig } from "../../lib/ipc";
import { glassAlpha } from "../../lib/theme";
import { BrightnessCard, LockCard, MediaCard, NextUpCard, StatusCard, VolumeCard } from "./Cards";
import { isLevelKind, sanitizeCss } from "./style";
import styles from "./Flyout.module.css";

type Props = {
  data: FlyoutShow;
  f: FlyoutsConfig;
  st: FlyoutStyle;
  theme: Config["theme"];
  /** Cam arka planı (yoksa düz zemin). */
  frosted: Backdrop;
  fill: { fill: string; solid: string; on: string } | null;
  seq: number;
  onClose: () => void;
  /** Özel CSS bu seçiciyle sınırlanır (önizleme ayar sayfasına sızmasın). */
  scope?: string;
  /** Ada kipi: zemini hap verir (kartın kendi zemini / gölgesi / köşesi yok). */
  island?: boolean;
};

/** Özel CSS: sayfada `@scope` ile sınırlanabilir; `.fly-card` / `data-kind` / `data-preset` ile seçilir. */
export function CustomCss({ css, scope }: { css: string; scope?: string }) {
  const clean = sanitizeCss(css);
  if (!clean) return null;
  return <style>{scope ? `@scope (${scope}) {\n${clean}\n}` : clean}</style>;
}

/** Kartın kendisi (zemin + içerik); ekran penceresi de ayarlardaki önizleme de bunu çizer. */
export function FlyoutCard({
  data,
  f,
  st,
  theme,
  frosted,
  fill,
  seq,
  onClose,
  scope,
  island,
}: Props) {
  // Medya ve sıradaki kartlar hep "apple" şekliyle çizilir (yalnızca köşe, opaklık, dolgu).
  const preset = isLevelKind(data.kind) ? st.preset : "apple";
  // Cam örtü: hazır stilin tabanı × ayardaki yoğunluk çarpanı.
  const baseAlpha = frosted ? glassAlpha(theme, frosted.luma) : 1;
  const alpha = Math.min(1, preset === "fluent" ? Math.max(baseAlpha, 0.9) : baseAlpha);
  const cardVars = {
    "--fly-radius": st.radius,
    "--go": st.glassOpacity,
    ...(fill && { "--fill": fill.fill, "--fill-solid": fill.solid, "--on-fill": fill.on }),
    ...(frosted && {
      "--card-image": `url("${frosted.image}")`,
      "--panel-alpha": (alpha * st.glassOpacity).toFixed(3),
    }),
  } as CSSProperties;
  return (
    <>
      <CustomCss css={st.customCss} scope={scope} />
      <div
        className={`${styles.card} fly-card`}
        data-solid={(!f.glass && !island) || undefined}
        data-island={island || undefined}
        data-frosted={frosted ? "" : undefined}
        data-go={st.glassOpacity < 1 || undefined}
        data-kind={data.kind}
        data-sys={data.kind === "status" ? data.sys : undefined}
        data-preset={preset}
        style={cardVars}
      >
        {data.kind === "media" && (
          <MediaCard
            cfg={f.media}
            albumAccent={f.albumAccent}
            trigger={data.trigger}
            aboveMedia={f.volume.aboveMedia}
            onClose={onClose}
          />
        )}
        {data.kind === "nextUp" && (
          <NextUpCard title={data.title} artist={data.artist} art={data.art} />
        )}
        {data.kind === "lockKey" && (
          <LockCard cfg={f.lockKeys} st={st} lockKey={data.key} on={data.on} seq={seq} />
        )}
        {data.kind === "volume" && (
          <VolumeCard
            cfg={f.volume}
            init={{ level: data.level, muted: data.muted, device: data.device }}
            st={st}
          />
        )}
        {data.kind === "brightness" && <BrightnessCard level={data.level} st={st} />}
        {data.kind === "status" && <StatusCard data={data} st={st} seq={seq} />}
      </div>
    </>
  );
}
