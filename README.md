<div align="center">
  <p align="center">
    <img src="./docs/images/promo-head-mini.png" width="200" alt="Mini Mode promo head image" />
  </p>
  <p align="center">
    <img src="./docs/images/promo-head-compact.png" height="400" alt="Compact mode promo head image" />
  </p>

English · [简体中文](README_ZH.md)

[![Test status](https://github.com/NightZed/PomodoroLogger-Enhanced/actions/workflows/test.yml/badge.svg)](https://github.com/NightZed/PomodoroLogger-Enhanced/actions/workflows/test.yml)
[![Latest release](https://img.shields.io/github/v/release/NightZed/PomodoroLogger-Enhanced?logo=github)](https://github.com/NightZed/PomodoroLogger-Enhanced/releases)
[![Downloads](https://img.shields.io/github/downloads/NightZed/PomodoroLogger-Enhanced/total?logo=github)](https://github.com/NightZed/PomodoroLogger-Enhanced/releases/latest)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20Linux%20%7C%20macOS-blue?logo=linux&logoColor=white)](#download)
[![LICENSE](https://img.shields.io/badge/license-GPL--3.0--or--later-A42E2B?logo=gnu&logoColor=white)](LICENSE)
[![semantic-release](https://img.shields.io/badge/semantic--release-angular-e10079?logo=semantic-release)](https://github.com/semantic-release/semantic-release)
[![Ask DeepWiki](https://img.shields.io/badge/Ask%20DeepWiki-007ec6.svg?labelColor=black&logo=data%3Aimage%2Fpng%3Bbase64%2CiVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAACXBIWXMAAAPoAAAD6AG1e1JrAAACIUlEQVRYw%2B2XP2gUQRTGv7d3JhYWQawkIBaCVWzETos0gmAnVoKNTSoLK0E7EQQrC20sBVFBtLPQRgTBtBaKjYgIQUSxiJq7fT%2BLvCGPJZdNLt4dQj5Y3u7sznzfzLw%2Fs9IO%2FicANiniCujEfWdsQgBLxAbsbraPZcmBfcAt4DNwKQsZNfEUsAB8YRV12LfA6ZHuedg7AO7ed%2Fc%2BUBcbQhbiu%2B6wXIM6EnZWkszMJe2Ke0n6I2la0v51hFeSMLN6OwIK6jJwEBdUYb2MAxRSz6sY4geiahFgLe1Hwq6YWe3us8AN4FQQU4QM64SPY69Xyr43fADgNjAPXHb3peSsD4FDQ0VLEjAHvIhBPS6AHvA1bBO9JPAXcHFbIRtJ5yzwIQZ9CZwAusDJENIkLqsG8DpNyIZJwSUk9wLHgakcesC1JCCjiHm1kYDNOEjptCxpSVK%2F8f73OFLxPLAYM3oCzEX7MXf%2FlJbc%2F8kWpA4HgQdpYI9IWAbeh83whi84cHXL%2B58EPBoQhnmm94EzwE3gZ2p%2FDhzdbhg%2BTaRr01x7ftb4%2FjBwFzjXrCvDpmLW9crVLNeR9CaapoGemb2TdCERW1tNaBNQ8jktwmozqwtpqRNtdWAjARYk39IS12ZWRX7vmJmA71nQZgi36gN7gCvAj5xc3P0jcH7kx7Ik5IC73wsh14GZsZySow5002l4Jr0b6%2Bm4eSyvpAn8lEzsx2QHo8RfUrlN%2BuPq4ksAAAAASUVORK5CYII%3D)](https://deepwiki.com/NightZed/PomodoroLogger-Enhanced)

</div>

# Pomodoro Logger Enhanced 🕢

> **Invest your time easily**

Pomodoro Logger 🕢 [^1] : [Pomodoro Technique](https://en.wikipedia.org/wiki/Pomodoro_Technique) [^2] + [Kanban task management](https://en.wikipedia.org/wiki/Kanban_board) [^3] + desktop activity tracking + data visualization + cross-platform.

[^1]: This repository is an enhanced version of the [original Pomodoro Logger](https://github.com/zxch3n/PomodoroLogger). It primarily improves **themes**, **card editing**, **data management**, and **history views**; optimizes **memory and CPU usage**; and migrates dependencies while adjusting the architecture.

[^2]: The Pomodoro Technique is a time management method developed by Francesco Cirillo in the late 1980s. It uses a kitchen timer to break work into intervals, typically 25 minutes in length, separated by short breaks. Each interval is known as a pomodoro, from the Italian word for tomato.

[^3]: Kanban (Japanese: 看板, meaning signboard or billboard), origin in Toyota automotive company in the 1940s, is a lean method to manage and improve work across human systems. This approach aims to manage work by balancing demands with available capacity, and by improving the handling of system-level bottlenecks.

> 🧭 Contents: [Overview](#overview) · [Pomodoro](#pomodoro) · [Kanban](#kanban-board) · [Statistics](#statistics) · [Features](#features) · [Download](#download)

<a id="overview"></a>

## 📖 Overview

> Below: the Kanban (p1) and the History view (p2) — from planning tasks to reviewing your time.

<p align="center">
  <img width="800" src="./docs/images/kanban-day.png" alt="Kanban"/>
  <img width="800" src="./docs/images/history-main-view.png" alt="History view"/>
</p>

<a id="pomodoro"></a>

## ⏱️ Pomodoro

A work cycle = **focus + rest**: 25 minutes of focus and a 5-minute short break by default, plus a 15-minute long break. All three durations can be adjusted in the settings.

After creating a task on the Kanban board, select it on the timer page to track the task.

<p align="center">
  <img width="800" src="./docs/images/normal-timer-night.png" alt="Normal Mode Pomodoro View"/>
</p>

### Tray / Mini / Compact / Light & Dark Themes / Transparency / Wallpaper

- **Tray**: closing the main window minimizes the app to the system tray.

<p align="center">
  <img width="" src="./docs/images/tray.png" alt="Countdown in the system tray"/>
</p>

- **Mini mode**: use `F12` to switch between the full interface and mini mode.

<p align="center">
  <img width="200" src="./docs/images/mini-day-shadow.png" alt="Light Mini Mode"/>
  <img width="200" src="./docs/images/mini-night-shadow.png" alt="Dark Mini Mode"/>
</p>

- **Compact mode**: use `F11` to switch between the full interface and compact mode.

<p align="center">
  <img height="300" src="./docs/images/compact-wallpaper-day-shadow.png" alt="Light Compact Mode"/>
  <img height="300" src="./docs/images/compact-wallpaper-night-shadow.png" alt="Dark Compact Mode"/>
</p>

- **Light / Dark Themes / Transparency / Wallpaper**: multiple sets of light / dark palettes. Support free setting of application transparency and wallpaper.

<p align="center">
  <img width="400" src="./docs/images/normal-day-night-shadow.png" alt="Light and dark mode switch"/>
  <img width="400" src="./docs/images/setting-shadow.png" alt="Setting View"/>
</p>

<a id="kanban-board"></a>

## 🗃️ Kanban

### Boards & Lists

The built-in [Kanban board](https://en.wikipedia.org/wiki/Kanban_board) works together with the Pomodoro timer.

- **Lists**: `Backlog`, `Todo`, `In Progress`, and `Done`.
- **Linked to the timer**: while you focus on a board, your focus sessions are automatically linked to the cards in that board's `In Progress` list.
- **Actions**: drag cards between lists; press `Ctrl+F` to search cards.

> 💡 Tip: the fewer cards in `In Progress`, the more accurate your statistics.

<p align="center">
  <img width="800" src="./docs/images/kanban-board-night.png" alt="Kanban board"/>
  <img width="800" src="./docs/images/kanban-night.png" alt="Kanban"/>
</p>

### 🃏 Cards

- **Markdown editing**: card content supports Markdown, and the editor offers quick actions for task boxes (`[ ]`), **bold**, _italic_, ~~strikethrough~~, and links.
- **Colored labels**: colored labels with suggestions and search, plus **click-to-filter**.
- **Creation / completion time**: boards and cards both show their creation time, and a card shows its completion time once it is dragged into `Done`.
- **Estimated time**: set an estimate on a card, and the Pomodoro timer accumulates the actual time spent.

<p align="center">
  <img width="800" src="./docs/images/kanban-card-editor-night.png" alt="kanban Card Editor"/>
</p>

<a id="statistics"></a>

## 📊 Statistics

### 📈 Time Spent per Project

Total time and pomodoro count, broken down by **project + year**.

<p align="center">
  <img width="480" src="./docs/images/project-cost-time.png" alt="Time spent per project"/>
</p>

### 🗓️ Calendar Heat Map

The **History view** aggregates all records into a calendar heat map: the denser the color, the more time you put in that day. You can switch between years or view all time, and click any day to expand its details.

<p align="center">
  <img width="720" src="./docs/images/heatmap.png" alt="Calendar heat map"/>
</p>

### ⚡ Efficiency Analysis

**Efficiency** is shown as dots: **the larger the hole in a dot, the lower your efficiency**. Click a dot to open the distraction Sankey diagram of that session.

- **Distracting apps**: keep a list of "distracting apps" in the settings; whenever the app detects you using one of them, the efficiency of that session drops.
- **Efficiency score**: computed by [a heuristic method](./src/shared/efficiency/efficiency.png) and shown as dots.
- **Insights after linking**: once tasks are linked to their focus sessions, you can analyze how often you are interrupted by email / social apps, and which apps you actually used to get a task done.

<p align="center">
  <img width="160" src="./docs/images/da.gif" alt="Efficiency dots demo"/>
</p>

The **Sankey diagram** connects distracting apps with where your time went.

<p align="center">
  <img width="720" src="./docs/images/sankey-diagram.png" alt="Distraction Sankey diagram"/>
</p>

### 🖥️ Desktop Activity Tracking

- **Apps & titles**: during focus sessions the app records the names and window titles of what you are using. A browser title reveals the page you are reading, while an IDE title contains the project name or file path.

```text
Pomodoro Technique - Wikipedia - Google Chrome
DeepMind (@DeepMindAI) | Twitter - Google Chrome
pomodoro-logger [C:\code\pomodoro-logger] .\src\renderer\components\src\Application.tsx - WebStorm
```

These raw records are aggregated into the time proportion chart and word cloud.

### 🥧 Time Proportion Chart · Word Cloud

The **chart** shows the share of time per project / app, and the **word cloud** shows the keywords that appear most often in window titles.

<p align="center">
  <img width="800" src="./docs/images/time-proportion-chart.png" alt="Time proportion chart"/>
  <img width="800" src="./docs/images/word-cloud.png" alt="Word cloud"/>
</p>

<a id="features"></a>

## ✨ Features

- **Pomodoro**
  - Custom focus, short break and long break durations
  - Custom minimum focus time before finishing a session
  - Extend a session by 5 / 10 minutes when finishing
  - Auto-start focus and breaks
  - Custom sounds for the three session types
  - Desktop notifications
  - Warning when no project is selected
  - Warning when a session is stopped
- **Theme**
  - Multiple sets of Light / dark palettes
  - Custom content and background opacity
  - Custom wallpaper and wallpaper opacity
  - Custom calendar heat color
- **Window**
  - Close to tray, with countdown and progress in the tray
  - Mini mode
  - Compact mode
  - Always on top
  - Open the window when a session ends
  - Unconfirmed sessions block quitting
- **Kanban**
  - Hierarchy: board → list → card → pomodoro
  - Creation and completion time
  - Hide and pin boards
  - Card drag and drop, cross-board moves
  - Markdown editing and quick actions
  - Colored labels and a custom palette
  - Click a label to filter cards
  - Regex card search
  - Time estimates and accuracy grades
- **Statistics**
  - Desktop activity tracking
  - Distracting-app list
  - Time and pomodoro count by project / year
  - Calendar heat map
  - Daily timeline
  - Efficiency dots
  - Distraction Sankey diagram
  - Project treemap
  - Window title word cloud
- **Session Management**
  - change project, change card, delete session
  - Organize pomodoros by day
  - Organize pomodoros by card
  - Manage unassigned pomodoros
  - Manage pomodoros without a project
- **Data & Privacy**
  - Local SQLite storage
  - Compatible with the original PomodoroLogger data
  - Export / import / delete all data
  - Check and repair data
  - App time calibration
- **System & Settings**
  - Language: follow system / Simplified Chinese / English
  - Automatic updates
  - Hardware acceleration
  - Release memory when hidden to the tray
  - Log and crash feedback
  - Built-in shortcuts
  - Built-in guided tour

<p align="center">
  <img width="800" src="./docs/images/normal-settings-night.png" alt="Settings"/>
</p>

<a id="download"></a>

## 🚀 Download

Platforms: **Windows 10+ / macOS 13+ / Linux**.
Download: [release page](https://github.com/NightZed/PomodoroLogger-Enhanced/releases).

| Platform                  | Pick this file                                             |
| ------------------------- | ---------------------------------------------------------- |
| Windows 10+ (x64)         | `Pomodoro-Logger-Enhanced-<version>-win-x64-setup.exe`     |
| Windows 10+ (arm64)       | `Pomodoro-Logger-Enhanced-<version>-win-arm64-setup.exe`   |
| macOS 13+ (Apple Silicon) | `Pomodoro-Logger-Enhanced-<version>-mac-arm64.dmg`         |
| macOS 13+ (Intel Silicon) | `Pomodoro-Logger-Enhanced-<version>-mac-x64.dmg`           |
| Debian / Ubuntu / Mint    | `pomodoro-logger-enhanced_<version>_amd64.deb`             |
| Fedora / RHEL / openSUSE  | `Pomodoro-Logger-Enhanced-<version>-linux-x86_64.rpm`      |
| Any Linux (no install)    | `Pomodoro-Logger-Enhanced-<version>-linux-x86_64.AppImage` |

The `.zip` files (`-mac-arm64.zip`, `-mac-x64.zip`) are only used by the built-in updater.

## 🤝 CONTRIBUTING

Welcome! The development setup, coding conventions, and release process are all documented in [the CONTRIBUTING Guide](./.github/CONTRIBUTING.md).

- The roadmap is shown on the [issue page](https://github.com/NightZed/PomodoroLogger-Enhanced/issues)
- If you find a bug or want a new feature, [create an issue](https://github.com/NightZed/PomodoroLogger-Enhanced/issues)
- If you want to start working on an issue, read [the CONTRIBUTING Guide](./.github/CONTRIBUTING.md) and comment on the issue to let me know

## 📄 License

[GPL-3.0 License](./LICENSE)

Copyright © 2019 Zixuan Chen —— the original author.

Copyright © 2026 NightZed —— Enhanced edition.

This repository is a GPL-3.0 modified version of Pomodoro Logger, released under GPL-3.0 as well.
