import React, { type ComponentType } from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
// Inter Variable (SIL OFL 1.1), uygulamaya gömülü; ağdan çekilmez.
import "@fontsource-variable/inter";
import "./styles/tokens.css";
import "./styles/global.css";
import { LangRoot } from "./lib/LangRoot";

// Her Tauri penceresi aynı sayfayı açar; hangisi olduğunu pencere etiketi söyler
// (tauri.conf.json). Etiket adresten güvenilir: pencere adresine # eklemeye gerek yok.
// Her pencere yalnızca kendi kodunu yükler (bellek: ör. bildirim kartı ayarları taşımaz).
function loadWindow(): Promise<ComponentType> {
  switch (getCurrentWindow().label) {
    case "popup":
      return import("./windows/PopupWindow").then((m) => m.PopupWindow);
    case "preview":
      return import("./windows/PreviewWindow").then((m) => m.PreviewWindow);
    case "notify":
      return import("./windows/notify/NotifyWindow").then((m) => m.NotifyWindow);
    case "flyout":
      return import("./windows/flyout/FlyoutWindow").then((m) => m.FlyoutWindow);
    case "settings":
      return import("./windows/SettingsWindow").then((m) => m.SettingsWindow);
    default:
      return import("./windows/DockWindow").then((m) => m.DockWindow);
  }
}

// Tarayıcı sağ tık menüsü kapalı (bölüm 10).
window.addEventListener("contextmenu", (e) => e.preventDefault());

void loadWindow().then((Window) =>
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <LangRoot render={() => <Window />} />
    </React.StrictMode>,
  ),
);
