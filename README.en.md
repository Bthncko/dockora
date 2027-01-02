# Dockora

🇬🇧 English · [🇹🇷 Türkçe](README.md)

**Dockora** is a glass-style dock
that replaces the Windows 11 taskbar. Open apps, clock and calendar, music (including
the Spotify queue), weather, volume, battery, Wi-Fi and Bluetooth — all in one bar. On top there is an
optional island and Apple-style volume and brightness indicators, and almost
every part of the dock, its widgets and the indicators can be restyled.

Built with Tauri 2 (Rust) + React + TypeScript. Free and open source (MIT).

<p>
  <a href="https://apps.microsoft.com/detail/9N5QV4MRV0H0"><img src="https://get.microsoft.com/images/en-us%20dark.svg" alt="Get Dockora from the Microsoft Store" height="52"></a>
</p>

![Dockora demo](docs/screenshots/demo.gif)

![Dockora dock](docs/screenshots/dock.png)

<p align="center">
  <img src="docs/screenshots/weather.png" alt="Weather" width="32%">
  <img src="docs/screenshots/ai-usage.png" alt="AI usage" width="32%">
  <img src="docs/screenshots/battery.png" alt="Battery and power" width="32%">
</p>
<p align="center">
  <img src="docs/screenshots/calendar.png" alt="Calendar" width="58%">
  <img src="docs/screenshots/volume.png" alt="Volume" width="38%">
</p>

> If you like it, a ⭐ (top right) helps more people find the project.

## Features

- **Open apps** – pinned and running apps in a floating glass dock
- **Clock & calendar** – subscribe to Google Calendar or any iCal feed
- **Music** – now playing controls, plus your Spotify queue (optional)
- **Weather** – current conditions for any city (Open-Meteo, no API key needed)
- **System tray** – volume, battery, Wi-Fi and Bluetooth
- **Dock-style notifications** – Windows notifications shown as dock cards (optional)
- **Island** – a pill at the top of the screen for indicators and live
  activities: timers, meetings, downloads, rain, music, song lyrics (optional)
- **Indicators** – six styles for volume, brightness, lock keys and media, plus mic,
  camera, charging, Bluetooth, network, keyboard layout, screenshot and USB
- **Customizable** – five dock styles, per-widget looks, a live editor, light/dark
  or automatic colors, themes you can share and profiles that switch on their own
- **Auto-updates** – signed updates installed automatically
- **Lightweight & private** – no telemetry, no server, settings stay on your PC
- **Eight languages** – English, Turkish, Chinese, Japanese, Russian, Korean, Spanish
  and German (see [Languages](#languages))

## Island

A small pill at the top center of the screen. Indicators such as volume, brightness,
Caps Lock and Bluetooth open from it, and it grows when you hover over it. While
Claude Code is working a crab shows up, while music plays the album art does; when
both happen they sit side by side.

![Island](docs/screenshots/island.gif)

The crab reacts to what is going on: headphones while music plays, a laptop while Claude
Code is working, a cheer when it finishes and a nap when idle. It waves when Claude needs
your permission or an answer, and if a task finishes while you are in another window, a
green check mark stays until you look. It shows up on the island and in the dock's AI usage widget; turn off **Crab moods** in the widget's options if you
prefer the plain one.

![Crab moods](docs/screenshots/crab-en.gif)

Live activities: timer, stopwatch and pomodoro; a meeting countdown with a **Join**
button; browser downloads; a rain alert; notification drops; a dot while the mic or
camera is in use; a charging animation; a shelf to park files on; and clipboard
history.

![Live activities](docs/screenshots/island-live.png)

**Song lyrics** (optional): the current line of the playing song scrolls in the
pill. The longer the line, the wider the island grows; lyrics are never cut off.

![Song lyrics](docs/screenshots/lyrics.gif)

The island is off by default: turn it on in **Settings → Flyouts → Island**.
When it is off, indicators show up as separate cards.

## Indicators

Six styles for the volume, brightness, lock key and media cards: Capsule, Slider,
Minimal, Segmented, Ring and Vertical. Size, corners, glass, fill color and the
entry animation are adjustable, and each card can go in its own spot. There are
also indicators for the mic, camera, charging and battery, Bluetooth, network,
keyboard layout, screenshots and USB, each with its own switch.

![Indicator styles](docs/screenshots/indicator-styles.png)

## Customization

- **Dock styles:** Strip, Floating, Island, Minimal and Classic Dock. Height, distance
  from the edge, width, icon size, magnification, background (glass, solid,
  gradient, wallpaper color), border, shadow and custom CSS.
- **Widgets:** every widget has its own look (icon, text, color, size) and its own
  options, such as seconds and date on the clock or humidity and wind on weather.
- **Live editor:** a preview of the dock in Settings; drag widgets around, and
  **Try on screen** shows a change on the real dock for 10 seconds.
- **Colors:** light, dark, follow Windows or switch by time of day; accent color
  from your wallpaper.
- **Themes and profiles:** 6 built-in themes; save your own and share it as a
  file. Profiles change the look on their own while gaming, presenting, at set
  hours or when certain apps are open.

![Dock styles](docs/screenshots/dock-styles.png)

<p align="center">
  <img src="docs/screenshots/settings-appearance.png" alt="Appearance settings" width="49%">
  <img src="docs/screenshots/settings-themes.png" alt="Themes" width="49%">
</p>

## Installation

**Microsoft Store (recommended):** [get Dockora from the Store](https://apps.microsoft.com/detail/9N5QV4MRV0H0).
No Windows warning, and updates come through the Store. Requires Windows 11. New versions
can reach the Store a few days after GitHub because Microsoft reviews them. The Store
version has no notification sound picker, and if you turn on notification cards, Windows'
own notification shows as well.

**From GitHub:**

1. Download `Akilli.Dock_…_x64-setup.exe` from the
   [latest release](https://github.com/Bthncko/dockora/releases/latest) and run it.
   No admin rights required.
2. If Windows SmartScreen shows "Windows protected your PC", click
   **More info → Run anyway**. This appears because the app is not signed with a
   paid code-signing certificate.
3. When setup finishes, the dock opens at the bottom of your screen and starts with
   Windows from then on.

## First steps

- **First-run guide:** on a new install you pick the language, theme, dock style,
  island and indicators in five short steps. Choices show on the dock right away and
  you can skip it. Reopen it under **Settings → General → Open the guide again**.
- **Hide the Windows taskbar:** right-click an empty spot on the dock →
  **Hide the Windows taskbar**. The Windows taskbar comes back when the dock closes.
- **Settings:** same menu → **Settings…**. The dock's look, themes, widget
  placement, flyouts and the island, weather city, calendar subscriptions
  and the language are here.
- **Calendar:** Settings → Clock & calendar → paste Google Calendar's "secret
  address in iCal format". Keep that address private.

## Languages

Dockora comes in 8 languages: English, Türkçe, 中文 (Simplified), 日本語, Русский,
한국어, Español and Deutsch. Translations other than English and Turkish have not been
reviewed by a native speaker yet; please open an issue if something reads wrong.

The language follows your Windows display language by default and falls back to English
if that language is not on the list. Change it any time in **Settings → General → Language**;
the dock, its panels, the tray menu and notifications switch immediately.

Want to fix a translation? The UI texts live in two places:
[`src/locales/`](src/locales/) (the dock and settings; Turkish is the source text, each
entry maps it to a translation) and [`src-tauri/src/i18n/`](src-tauri/src/i18n/) (tray
menu, right-click menus and notifications). `npm run i18n:missing all` lists missing
texts. Pull requests are welcome.

## Updates

The Store version is updated by the Microsoft Store. In the GitHub version, when a new
version is released, the dock notices within a few hours, downloads and
installs it: a small progress window appears and the dock restarts for a few
seconds. You can turn this off or **Check now** under Settings → General → Updates.

## Spotify queue

Clicking the music tile opens a panel with Spotify's upcoming tracks. This needs
Spotify Premium and a Spotify developer app; the steps are in Settings → Music.

- **Create your own app** (recommended): follow the 4 steps on that page and paste
  your own Client ID.
- **Use a friend's app:** the app owner adds your Spotify email under
  developer.spotify.com → app → **User Management**, then you paste their Client
  ID. An app in development mode can be used by at most 5 people.

## Troubleshooting

- **The taskbar disappeared and won't come back:** close "Dockora" in Task
  Manager (Ctrl+Shift+Esc). If it still doesn't return, download
  [restore-taskbar.ps1](scripts/restore-taskbar.ps1), right-click it →
  **Run with PowerShell**.
- **Uninstall:** Windows Settings → Apps → Installed apps → Dockora → Uninstall.

## Privacy

The dock collects no usage data or statistics and has no server of its own.
Settings and logins stay on this computer in `%APPDATA%\com.proxd.akillidock`.
The only outbound connections are:

| Purpose             | Destination                               | What is sent                                        |
| ------------------- | ----------------------------------------- | --------------------------------------------------- |
| Weather, rain alert | `api.open-meteo.com`                      | Coordinates of the selected city                    |
| City search         | `geocoding-api.open-meteo.com`            | The city name you type                              |
| Calendar            | The iCal addresses you paste              | Only the address itself (download)                  |
| Spotify (optional)  | `accounts.spotify.com`, `api.spotify.com` | Your Client ID and Spotify login                    |
| AI usage (optional) | `api.anthropic.com`                       | Claude Code's session token                         |
| Lyrics (optional)   | `lrclib.net`                              | Title, artist, album and length of the playing song |
| Updates             | `github.com` (this repo)                  | Nothing; only the release file is read              |

- **AI usage widget (optional):** if Claude Code is installed, the widget **only
  reads** the session token in `~/.claude/.credentials.json` and sends it only to
  Anthropic to ask for your limits. The token is never stored, modified or
  refreshed. Only counts (requests, tokens, model), the project folder name,
  whether the answer has finished and whether Claude is waiting for you are read from local Claude Code files; message text is never stored or sent. Remove the widget and none of
  this happens.
- **Notifications:** with dock-style notifications on, Windows notifications are
  shown in the dock's own cards; their content never leaves your PC. No cards appear
  while Windows do not disturb is on, and incoming calls use Windows' own notification.
- **Clipboard history and shelf** (island, optional): kept only on this computer and
  never sent anywhere. Content copied from password managers is never saved.
- **Signed updates:** the dock only installs releases signed with this repo's key.

Found a security issue? Please report it privately via **Security → Report a
vulnerability** on GitHub instead of a public issue.

## Contributing

Issues and pull requests are welcome — translations into new languages too (see [Languages](#languages)).

```sh
npm install
npm run tauri dev      # development
npm run lint && npm run format:check
node --test scripts/*.test.mjs
cd src-tauri && cargo clippy && cargo test
```

## License

[MIT](LICENSE)
