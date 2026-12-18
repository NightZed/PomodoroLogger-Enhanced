<div align="center">
  <p align="center">
    <img src="./docs/images/promo-head-mini.png" width="200" alt="Mini Mode promo head image" />
  </p>
  <p align="center">
    <img src="./docs/images/promo-head-compact.png" height="400" alt="Compact mode promo head image" />
  </p>

[English](README.md) · 简体中文

[![Test status](https://github.com/NightZed/PomodoroLogger-Enhanced/actions/workflows/test.yml/badge.svg)](https://github.com/NightZed/PomodoroLogger-Enhanced/actions/workflows/test.yml)
[![Latest release](https://img.shields.io/github/v/release/NightZed/PomodoroLogger-Enhanced?logo=github)](https://github.com/NightZed/PomodoroLogger-Enhanced/releases)
[![Downloads](https://img.shields.io/github/downloads/NightZed/PomodoroLogger-Enhanced/total?logo=github)](https://github.com/NightZed/PomodoroLogger-Enhanced/releases/latest)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20Linux%20%7C%20macOS-blue?logo=linux&logoColor=white)](#download)
[![LICENSE](https://img.shields.io/badge/license-GPL--3.0--or--later-A42E2B?logo=gnu&logoColor=white)](LICENSE)
[![semantic-release](https://img.shields.io/badge/semantic--release-COMMIT--CONVENTION-e10079?logo=semantic-release)](https://github.com/semantic-release/semantic-release)
[![Ask DeepWiki](https://img.shields.io/badge/Ask%20DeepWiki-007ec6.svg?labelColor=black&logo=data%3Aimage%2Fpng%3Bbase64%2CiVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAACXBIWXMAAAPoAAAD6AG1e1JrAAACIUlEQVRYw%2B2XP2gUQRTGv7d3JhYWQawkIBaCVWzETos0gmAnVoKNTSoLK0E7EQQrC20sBVFBtLPQRgTBtBaKjYgIQUSxiJq7fT%2BLvCGPJZdNLt4dQj5Y3u7sznzfzLw%2Fs9IO%2FicANiniCujEfWdsQgBLxAbsbraPZcmBfcAt4DNwKQsZNfEUsAB8YRV12LfA6ZHuedg7AO7ed%2Fc%2BUBcbQhbiu%2B6wXIM6EnZWkszMJe2Ke0n6I2la0v51hFeSMLN6OwIK6jJwEBdUYb2MAxRSz6sY4geiahFgLe1Hwq6YWe3us8AN4FQQU4QM64SPY69Xyr43fADgNjAPXHb3peSsD4FDQ0VLEjAHvIhBPS6AHvA1bBO9JPAXcHFbIRtJ5yzwIQZ9CZwAusDJENIkLqsG8DpNyIZJwSUk9wLHgakcesC1JCCjiHm1kYDNOEjptCxpSVK%2F8f73OFLxPLAYM3oCzEX7MXf%2FlJbc%2F8kWpA4HgQdpYI9IWAbeh83whi84cHXL%2B58EPBoQhnmm94EzwE3gZ2p%2FDhzdbhg%2BTaRr01x7ftb4%2FjBwFzjXrCvDpmLW9crVLNeR9CaapoGemb2TdCERW1tNaBNQ8jktwmozqwtpqRNtdWAjARYk39IS12ZWRX7vmJmA71nQZgi36gN7gCvAj5xc3P0jcH7kx7Ik5IC73wsh14GZsZySow5002l4Jr0b6%2Bm4eSyvpAn8lEzsx2QHo8RfUrlN%2BuPq4ksAAAAASUVORK5CYII%3D)](https://deepwiki.com/NightZed/PomodoroLogger-Enhanced)

</div>

# 番茄日志 Pomodoro Logger Enhanced 🕢

> **轻松投资你的时间**

番茄日志🕢 [^1] ——[番茄钟工作法](https://zh.wikipedia.org/wiki/番茄工作法) [^2] + [看板任务管理](https://en.wikipedia.org/wiki/Kanban_board) [^3] + 桌面活动追踪 + 数据可视化分析 + 跨平台。

[^1]: 本仓库是[原版 Pomodoro Logger](https://github.com/zxch3n/PomodoroLogger) 的增强版，主要加强了**主题**、**卡片编辑**、**数据管理**与**历史视图回顾**，优化了**内存占用与 CPU 占用**，并将依赖进行整体迁移并调整架构。

[^2]: 番茄工作法（英语：Pomodoro Technique）是一种时间管理方法，在1980年代由Francesco Cirillo创立。 该方法使用一个定时器来分割出一个一般为25分钟的工作时间和5分钟的休息时间，而那些时间段被称为pomodoros（或者 tomatos），为意大利语单词pomodoro（番茄）。

[^3]: 看板是一种精益制造工艺，为了管理生产过程和提高工作效率，由1940年代的丰田汽车公司发明。名称源自日文“看板”。在软件开发过程，可以使用“看板卡”（经常用即时贴）来执行看板。

> 🧭 导读：[概览](#overview) · [番茄钟](#pomodoro) · [看板](#kanban-board) · [统计与分析](#statistics) · [功能特性](#features) · [下载](#download)

<a id="overview"></a>

## 📖 概览 Overview

> 下图：看板（图1）与历史视图（图2）——从任务规划到历史回顾。

<p align="center">
  <img width="800" src="./docs/images/kanban-day.png" alt="看板页面"/>
  <img width="800" src="./docs/images/history-main-view.png" alt="历史视图主界面"/>
</p>

<a id="pomodoro"></a>

## ⏱️ 番茄钟 Pomodoro

一个工作循环 = **专注 + 休息**：默认 25 分钟专注、5 分钟短休，15 分钟长休，三者时长都可以在设置页调整。

看板创建任务后，在计时器页选中来进行任务追踪。

<p align="center">
  <img width="800" src="./docs/images/normal-timer-night.png" alt="普通模式番茄钟主页"/>
</p>

### 托盘 / 迷你 / 紧凑 / 浅色与深色主题 / 透明度 / 壁纸

- **托盘**：关闭主页面缩放到系统托盘

<p align="center">
  <img width="" src="./docs/images/tray.png" alt="系统托盘上的倒计时"/>
</p>

- **迷你模式**：用 `F12` 在完整界面与迷你模式之间切换。

<p align="center">
  <img width="200" src="./docs/images/mini-day-shadow.png" alt="浅色迷你模式"/>
  <img width="200" src="./docs/images/mini-night-shadow.png" alt="深色迷你模式"/>
</p>

- **紧凑模式**：用 `F11` 在完整界面与紧凑模式之间切换。

<p align="center">
  <img height="300" src="./docs/images/compact-wallpaper-day-shadow.png" alt="浅色紧凑模式"/>
  <img height="300" src="./docs/images/compact-wallpaper-night-shadow.png" alt="深色紧凑模式"/>
</p>

- **浅色 / 深色主题 / 透明度 / 壁纸**：可以在浅色和深色模式之间切换；支持自由设置应用透明度和壁纸。

<p align="center">
  <img width="400" src="./docs/images/normal-day-night-shadow.png" alt="浅色与深色模式切换"/>
  <img width="400" src="./docs/images/setting-shadow.png" alt="设置页面"/>
</p>

<a id="kanban-board"></a>

## 🗃️ 看板 Kanban

### 看板与列

内置[看板](https://en.wikipedia.org/wiki/Kanban_board)，并与番茄钟联动。

- **列结构**：`Backlog`（待办）、`Todo`（今日待办）、`In Progress`（进行中）、`Done`（已完成）。
- **与番茄钟联动**：在某个看板专注时，番茄时段会自动关联到该看板 `In Progress` 列表中的卡片。
- **操作**：拖拽卡片在列之间移动；`Ctrl+F` 搜索卡片。

> 💡 提示：`In Progress` 中的卡片越少，统计越准确。

<p align="center">
  <img width="800" src="./docs/images/kanban-board-night.png" alt="看板 board 页面"/>
  <img width="800" src="./docs/images/kanban-night.png" alt="看板页面"/>
</p>

### 🃏 卡片

- **Markdown 编辑**：卡片内容支持 Markdown，编辑器提供任务框（`[ ]`）、**加粗**、_斜体_、~~删除线~~、链接等快捷操作。
- **彩色标签**：支持颜色标签、标签建议与搜索，支持**点击标签过滤**。
- **创建 / 完成时间**：看板与卡片都会显示创建时间，卡片拖入 `Done` 后会显示完成时间。
- **预估耗时**：卡片上可以填写预估耗时，实际投入由番茄钟自动累计。

<p align="center">
  <img width="800" src="./docs/images/kanban-card-editor-night.png" alt="看板卡片编辑页面"/>
</p>

<a id="statistics"></a>

## 📊 统计与分析 Statistics

### 📈 项目消耗时间

按**项目 + 年份**统计总耗时与完成的番茄钟数量。

<p align="center">
  <img width="480" src="./docs/images/project-cost-time.png" alt="项目消耗时间"/>
</p>

### 🗓️ 日历热力图

**历史视图**把所有记录汇总到一张日历热力图上，颜色深浅代表当天投入的多少；可以切换年份或查看全部时间，点开任意一天即可展开当天详情。

<p align="center">
  <img width="720" src="./docs/images/heatmap.png" alt="日历热力图"/>
</p>

### ⚡ 效率分析

**效率**以圆点呈现：**圆点中的空洞越大，效率越低**；点击圆点即可查看该时段的分心应用桑基图。

- **分心应用**：在设置页维护一份“分心应用”列表，一旦检测到你在使用其中的应用，该时段的效率就会降低。
- **效率计算**：效率由[一种启发式方法](./src/shared/efficiency/efficiency.png)算出，并以圆点呈现。
- **关联之后的洞察**：把任务与专注时段关联起来，就能分析“被邮件 / 社交软件打断的频率”，以及“完成某个任务究竟用到了哪些应用”。

<p align="center">
  <img width="160" src="./docs/images/da.gif" alt="效率圆点演示"/>
</p>

**桑基图**把分心应用与时间去向连成一张流向图。

<p align="center">
  <img width="720" src="./docs/images/sankey-diagram.png" alt="分心应用桑基图"/>
</p>

### 🖥️ 桌面活动记录

- **应用与标题**：专注期间自动记录当前使用的应用名称与窗口标题；浏览器标题对应当前网页，IDE 标题里则包含项目名或文件路径。

```text
Pomodoro Technique - Wikipedia - Google Chrome
DeepMind (@DeepMindAI) | Twitter - Google Chrome
pomodoro-logger [C:\code\pomodoro-logger] .\src\renderer\components\src\Application.tsx - WebStorm
```

根据这些原始记录汇总成时间占比图表与词云。

### 🥧 时间占比图表 · 词云

**图表**：各项目 / 应用的时间占比，**词云**：窗口标题里出现最多的关键词。

<p align="center">
  <img width="800" src="./docs/images/time-proportion-chart.png" alt="时间占比图表"/>
  <img width="800" src="./docs/images/word-cloud.png" alt="词云"/>
</p>

<a id="features"></a>

## ✨ 功能特性 Features

- **番茄钟**
  - 自定义专注、短休、长休时长
  - 自定义结束番茄会话前最短专注时间
  - 结束番茄会话时可延长 5 / 10 分钟
  - 自动开始专注、休息
  - 自定义三种会话提示音
  - 桌面通知
  - 未选项目提示
  - 停止会话提示
- **主题**
  - 浅色 / 深色主题
  - 自定义内容与背景不透明度
  - 自定义壁纸与壁纸不透明度
  - 自定义日历热力色
- **窗口**
  - 关闭到托盘，托盘显示倒计时与进度
  - 迷你模式
  - 紧凑模式
  - 窗口置顶
  - 会话结束时打开窗口
  - 未确认会话阻止退出
- **看板**
  - 层级：看板-列表-卡片-番茄钟
  - 显示创建、完成时刻
  - 隐藏、置顶看板
  - 卡片拖拽、跨看板移动
  - Markdown 编辑与快捷操作
  - 彩色标签与自定义调色板
  - 点击标签过滤卡片
  - 正则卡片搜索
  - 预估耗时与评估准确度
- **统计分析**
  - 桌面活动追踪
  - 分心应用列表
  - 按项目 / 年份统计耗时与番茄数
  - 日历热力图
  - 当日时间轴
  - 效率圆点
  - 分心桑基图
  - 项目树图
  - 窗口标题词云
- **番茄会话管理**
  - 更换项目、更换卡片、删除番茄
  - 按天整理番茄
  - 按卡片整理番茄
  - 管理未挂卡番茄
  - 管理无项目番茄
- **数据与隐私**
  - SQLite 本地存储
  - 兼容原版 PomodoroLogger 数据
  - 导出 / 导入 / 删除全部数据
  - 检查并修复数据
  - 应用时长校准
- **系统与设置**
  - 语言：跟随系统 / 简体中文 / English
  - 自动更新
  - 硬件加速
  - 隐藏到托盘时释放内存
  - 日志反馈、崩溃快捷反馈
  - 内置快捷键
  - 内置引导

<p align="center">
  <img width="800" src="./docs/images/normal-settings-night.png" alt="Settings"/>
</p>

<a id="download"></a>

## 🚀 下载

平台支持： **Windows 10+ / macOS 13+ / Linux**，
下载：[发布页面](https://github.com/NightZed/PomodoroLogger-Enhanced/releases)。

| 平台                     | 下载这个文件                                               |
| ------------------------ | ---------------------------------------------------------- |
| Windows 10+（x64）       | `Pomodoro-Logger-Enhanced-<version>-win-x64-setup.exe`     |
| Windows 10+（arm64）     | `Pomodoro-Logger-Enhanced-<version>-win-arm64-setup.exe`   |
| macOS 13+（Apple 芯片）  | `Pomodoro-Logger-Enhanced-<version>-mac-arm64.dmg`         |
| macOS 13+（Intel 芯片）  | `Pomodoro-Logger-Enhanced-<version>-mac-x64.dmg`           |
| Debian / Ubuntu / Mint   | `pomodoro-logger-enhanced_<version>_amd64.deb`             |
| Fedora / RHEL / openSUSE | `Pomodoro-Logger-Enhanced-<version>-linux-x86_64.rpm`      |
| 任意 Linux（免安装）     | `Pomodoro-Logger-Enhanced-<version>-linux-x86_64.AppImage` |

`.zip`（`-mac-arm64.zip`、`-mac-x64.zip`）仅供应用内自动更新使用。

## 🤝 参与贡献

欢迎你的参与！开发环境搭建、代码规范与发版流程都写在[贡献指南](./.github/CONTRIBUTING.md)里。

- 路线图见 [issue 页面](https://github.com/NightZed/PomodoroLogger-Enhanced/issues)
- 发现 bug 或想提新功能，请[创建 issue](https://github.com/NightZed/PomodoroLogger-Enhanced/issues)
- 想动手处理某个 issue，阅读[贡献指南](./.github/CONTRIBUTING.md)并在 issue 下留言即可

## 📄 许可证

[GPL-3.0 License](./LICENSE)

Copyright © 2019 Zixuan Chen —— 原版作者。

Copyright © 2026 NightZed —— 增强版。

本仓库是 Pomodoro Logger 的 GPL-3.0 修改版，同样以 GPL-3.0 授权发布。
