# 更新下载状态改为标题栏 chip

Status: implemented（2026-12-07，已审阅）

## 背景

现在的更新下载状态走通用 `feedback.notice`，右上角浮动：

1. notice 在 `topRight`、最小宽度 260px（`theme/globalStyle.ts:752-764`），标题栏只有 36px（`AppTitleBar/tokens.ts:15`），必然盖住最小化/最大化/关闭。
2. 每个 `download-progress` 都重新 `feedback.notice({ key: 'update-progress' })`（`UpdateController.tsx:34-41`）。`destroy(key)` 只关闭当前实例，下一事件又用同一个 key 打开，所以“关掉过一会又出现”。
3. 主进程只转发 `percent` 和 `bytesPerSecond`（`AutoUpdater.ts:99-108`、`ipc/type.ts:228-232`），没有 `transferred/total`；渲染层只显示 `42%`，连速度都没用上。
4. 下载在主进程（`AutoUpdater.download()`），`UpdateController` 在 mini/compact/tray 都保持挂载（`Application.tsx:546-552`），所以关闭窗口/切换 mini 不会中断下载，也不会取消订阅；丢的是**可见性**：
    - mini 是 200×90 且没有标题栏（`MiniLogger.tsx:73`），notice 最小 260px 放不下；
    - tray 窗口不可见，且 `closeToTray` 会 `setSkipTaskbar(true)`（`init.ts:132-138`），现有的 `win.setProgressBar`（`init.ts:816-827`）也看不到。
    - 退出应用会中断下载；`before-quit` 只拦未确认的番茄（`quitGuard.ts:15`），不拦下载。
    - 渲染层崩溃/开发重载会丢订阅；主进程只在启动时队列事件（`init.ts:180-190`），没有当前更新状态快照。

参考 magpie 的 header pill：22px 药丸、图标+短标签，下载时只显示 `Downloading… 42% · 2.1 MB/s`，文件大小/版本/错误详情放在 `title` 里。它的状态机、文案和“忽略 72h”机制可借用；它的 Go 下载/安装/重启层不适用本项目的 electron-updater + NSIS 路径。

## 目标

- 更新下载状态收敛到标题栏 chip，删除下载进度/已下载两张卡片（notice），不再遮挡标题栏按钮。
- chip 常驻、不可关闭；关闭语义不存在，因此“关掉又出现”的结构性消失。
- 下载中显示百分比与速度；数据量、ETA、版本、错误详情放 `Hint`。
- mini 不渲染 chip，下载继续；完成时在 `inTray || minimize` 且用户开启桌面通知的情况下发系统通知。
- 更新说明弹窗保留：每版本自动弹一次，之后 chip 可重新打开。
- 下载/安装失败保留错误 notice（详情 + 手动下载链接）；安装前弹确认框，提醒重启会中断专注和丢失未确认的番茄。
- 状态更新跟随 electron-updater 的 ~1s 事件节奏，不额外加定时器。
- 下载继续使用 electron-updater/NSIS，不重写下载、校验、替换、提权重启。

## 非目标

- 不做取消/暂停/断点续传。
- 不检测是否有运行中的会话；安装确认无条件提醒，不读计时状态。
- 不做 30s 停滞看门狗/自动重试；失败后保持错误态 + 手动重试。
- 不做忽略此版本/72h quiet；本期 chip 常驻。以后加时按 magpie 的 `Behind` 语义，不用简单布尔隐藏。
- 不做 tray 菜单「重启以更新」；完成通知是本期通道。
- 不改 autoUpdate/autoInstallOnAppQuit/更新通道/代理/feed。
- 不改下载/安装底层，不移植 magpie 的 Go 下载器、原子替换、Windows 硬链接、管理员安装、relaunch 重试。

## 决策记录

| 决策点           | 选择                                                            |
| ---------------- | --------------------------------------------------------------- |
| 下载状态载体     | 只做标题栏 chip；去掉下载卡片/进度 notice                       |
| 下载中 chip 内容 | 一行 `百分比 · 速度`；normal 用 `2.1 MB/s`，compact 用 `2.1M/s` |
| 数据量/ETA/版本  | 全部放 `Hint`，不占 chip 宽度                                   |
| chip 关闭/忽略   | 常驻不可忽略；没有 X，没有 dismissed 状态                       |
| 发现更新         | 每版本自动弹一次更新说明；之后 chip 重新打开                    |
| mini/tray        | mini 不渲染 chip；tray 不可见；下载继续；完成时通知             |
| 取消下载         | 本期不做                                                        |
| 更新说明弹窗     | 保留（决策面，不是下载卡片）                                    |
| 失败 notice      | 保留（详情/手动下载链接）                                       |
| 正在安装 alert   | 保留                                                            |

## 状态模型

```
idle
  → available            // 发现更新，未下载；可跨“稍后”长期存在
  → downloading          // 用户点了下载
  → downloaded           // 可重启安装
  → installing           // 已点安装，应用即将退出（仅 alert，不是 chip 状态）

downloading / downloaded / available
  → error                // 下载/安装失败；chip 显示重试
```

- `available` 不因弹窗关闭而消失；`dialogOpen` 是独立 UI 标志。
- `error` 只由 download/install 阶段进入；check 失败仍由设置页和错误 notice 处理，chip 不显示错误。
- `downloading` 保存 `percent/transferred/total/bytesPerSecond`；`downloaded` 保存 `info`。
- `installing` 只用于阻止重复安装；应用 1.5s 后退出，chip 不再显示。

## 载体与分层

| 载体           | 位置                                                         | 何时出现                  | 关闭/消失                                    |
| -------------- | ------------------------------------------------------------ | ------------------------- | -------------------------------------------- |
| 标题栏 chip    | `AppTitleBar` 的 `tabBarExtraContent`，`WindowControls` 左边 | 有更新/下载中/已下载/失败 | 随状态消失；不能手动关闭                     |
| 更新说明弹窗   | 现有 `UpdateDialog`                                          | 每版本首次发现；点 chip   | 稍后/关闭只清 `dialogOpen`，`available` 保留 |
| 错误 notice    | 现有 `feedback.notice`，`kind: 'error'`                      | 下载/安装失败             | 用户关闭；chip 仍保留重试                    |
| 正在安装 alert | 现有 `feedback.alert`                                        | 点已下载的 chip           | 应用退出                                     |
| 任务栏进度     | 主进程 `win.setProgressBar`                                  | normal/compact 下载中     | 完成/失败复位                                |
| 完成通知       | 系统通知                                                     | `inTray                   |                                              | minimize`且`desktopNotification` | 系统 toast |

## chip 规格

### 尺寸与视觉

- 高度 22px，圆角 999，`align-self: center`，`margin-right: 6px`；标题栏 36/32px 都居中。
- 字号：normal 11.5px，compact 10.5px；图标 11–12px；内边距 `0 8px`；gap 4px。
- 视觉参照 magpie `.update`（`internal/gui/assets/app.css:361-390`）：主色文字 + 淡主色底；可用/已下载/失败是按钮，hover 反色；下载中是状态，保持淡底、不反色。
- 下载中固定宽度：normal 126px，compact 约 104px，避免数字变化推动 tab；`font-variant-numeric: tabular-nums`。
- 进度环 12–14px SVG，track `--pl-border`，进度 `--pl-primary`；**不挂 transition**，每秒离散跳一档。
- 小面积允许 `color-mix()` 做淡主色底；不要用在满窗口平面。
- 错误色沿用 notice 的 `#ff4d4f`；可用/已下载用 `--pl-primary`。
- 常驻 chip 没有 X；如果以后加忽略，X 放药丸外侧、hover 时出现，不要塞进药丸（magpie 注释 #2291：塞进去会抢 Update 的点击）。

### 四态

| 状态   | normal             | compact          | 点击                     | Hint                                                      |
| ------ | ------------------ | ---------------- | ------------------------ | --------------------------------------------------------- |
| 可用   | `☁ 更新`           | `☁ 更新`         | 打开更新说明             | `v1.2.3 · 78.1 MB · 查看更新说明`（static）               |
| 下载中 | `○ 42% · 2.1 MB/s` | `○ 42% · 2.1M/s` | 无（状态）               | `v1.2.3 · 48.2/78.1 MB · 2.1 MB/s · 剩余约 14 秒`（live） |
| 已下载 | `✓ 重启更新`       | `✓ 重启`         | 安装确认                 | `更新已下载，点击重启并安装`（static）                    |
| 失败   | `! 重试`           | `! 重试`         | 下载重试；安装失败先确认 | `更新下载失败：<message> · 点击重试`（static）            |

- 可用态的版本/大小来自 `UpdateInfoPayload`；compact 只写 `更新`，版本放 Hint。
- 下载中 `percent` 用 `Math.floor`；unknown total 时显示 `下载中 · speed`，不显示百分比。
- 100% 但还没收到 `update-downloaded` 时显示 `正在完成…`（无速度），避免 100% 停住。
- 已下载的文案可复用 `restartAndInstall`；compact 用短键 `重启`。
- 失败态的错误信息可来自 `UpdateErrorPayload.message`；长文本进 Hint，不塞 chip。
- 速度格式：≥ 1 MB/s 用 `x.x MB/s`，否则 `max(1, round(KB/s)) KB/s`；0 显示 `—`。
- 数据量：`x.x/y.y MB`；< 1 MB 用 KB；total 未知时只显示已下载。差分下载的 total 是变化块总量，远小于可用态的安装包大小，此时给数据量加「本次更新包」前缀；只有确认是完整安装包（`info.size` 已发布且 `total >= info.size`）才用裸 `x/y`。
- ETA：`(total - transferred) / bytesPerSecond`，四舍五入到秒；未知/0 显示 `—`。

### 交互

- 可用：`<button>`，点击 `openDialog`；设置页的手动检查结果不受影响。
- 下载中：`<div role="status" aria-live="off">`，没有 click；hover 显示 `Hint`（保留 `pointer-events`，不要像 magpie 的 busy 一样设 `pointer-events: none`，否则 Hint 也看不到）。
- 已下载：`<button>`，点击 `requestInstall()`（现有安装 alert + 1.5s + `installUpdate`）。
- 失败：`<button>`，点击重试失败阶段；先关闭错误 notice，再进入 downloading。
- 下载中若切换 mini/tray，chip 不可见；下载继续，状态在 store 中更新；恢复窗口后 chip 直接显示当前值。

### 可访问性

- 可用/已下载/失败是真实 `<button type="button">`，`aria-label` 包含版本和动作；Hint 走鼠标，`static`。
- 下载中是 `role="status"`，通过可见文本暴露百分比/速度；不要用会随每秒变化的 `aria-label`，不要挂 `aria-live` 播报百分比。
- 阶段变化（可用/已下载/失败）用单独的视觉隐藏 `role="status"` 或现有的错误 notice/系统通知播报。
- 焦点走 `GlobalStyle` 的统一焦点环；不要 `outline: none`。
- 下载中的状态不可点，不展开 `pressable()`；按钮态不需要 `pressable()`。
- Hint 的 `kind`：下载中 `live`，其余 `static`（`components/common/Hint`）。

## 下载信息的更新时机

结论：**跟随 electron-updater 的事件，约 1Hz；不额外加定时器，也不按整数百分比门控。**

依据：

- `download-progress` 由 `builder-util-runtime` 的 `ProgressCallbackTransform` 发出，源码里 `nextUpdate = now + 1000`（`node_modules/builder-util-runtime/out/ProgressCallbackTransform.js:14,24-34`），即最多每秒一次；文件结束时 `_flush` 再发一次 100%（`:42-48`）。不是每块 chunk 都进 renderer。
- 当前 notice 每秒更新一次；它的问题不是频率，而是“关闭后下一事件又 open”。
- 按整数百分比门控会让慢速下载的速度文本冻结数秒，反而更差；1Hz 的事件已经足够平滑。
- 用 `setInterval` 补速度/ETA 是伪造数据：没有新字节就没有新速度；ETA 只能是估算，随事件更新即可。
- 进度环不做 CSS transition：1 秒一跳是标准下载 UI 的节奏；透明窗口 + 软件渲染下，持续插值只会增加重绘。
- 事件驱动的强制更新点：
    1. 点下载：乐观进入 downloading（`0% · —` / `下载中 …`），不等待第一个事件；
    2. 第一个/每个 `download-progress`：更新百分比、已下载、总量、速度；
    3. `percent >= 100` 但未 downloaded：显示 `正在完成…`；
    4. `update-downloaded`：进入 downloaded，清进度；
    5. 下载/安装 `error`：进入 error，清进度；
    6. 重试：回到 downloading 0%。
- 如果未来 electron-updater 改成高频事件，再在主进程入口加 250ms trailing throttle；本期不加。这个假设写进测试/注释，库升级时能发现。
- 停滞时不会有新事件，chip 会停在上一个百分比，直到 electron-updater 的 socket 空闲超时（默认 60s）报错；错误态提供重试。30s 停滞看门狗是后续项。

速度字段：

- electron-updater 的 `bytesPerSecond` 是**从下载开始累计的平均速度**（`ProgressCallbackTransform.js:31,47`），不是当前速度；直接用它会在网络变化时反应很慢。
- 主进程用 5 秒滚动窗口自己算：保存最近 5s 的 `{at, transferred}` 样本，`speed = (latest.transferred - oldest.transferred) / elapsed`；样本不足/字节回退时回退到事件自带值。仍以 1Hz 频率随事件发送。
- 渲染层只做格式化和 `Math.floor`，不再做第二次节流/平滑。

## 数据与主进程

```ts
// ipc/type.ts
export type UpdateInfoPayload = {
    version: string;
    releaseName?: string;
    releaseNotes?: string;
    /** info.files?.[0]?.size；available 的 Hint 用，未知时省略 */
    size?: number;
};

export type UpdateProgressPayload = {
    percent: number;
    /** 5s 滚动窗口，不是累计平均 */
    bytesPerSecond: number;
    transferred: number;
    total: number;
};
```

- `UpdateInfoPayload.size` 来自 `info.files?.[0]?.size`；差分下载时 progress 的 `total` 可能与安装包大小不同，下载中只显示 progress 的总量。
- `AutoUpdater` 增加：
    - `downloading` guard（electron-updater 的 `downloadPromise` 也会防重；这里用于状态/phase 安全）；
    - 5s 滚动速度计算，`download()` 开始、`downloaded`/`error` 结束时清空样本；
    - progress 只发一次/秒（库已保证），不额外定时。
- `init.ts` 的 `setProgressBar(percent / 100)` 保留；`downloaded`/`error` 时复位 `-1`。mini/tray 因 `skipTaskbar` 不可见，不作为主通道。
- `UpdateController` 从“事件→命令式 notice”改成“事件→store”：
    - `onUpdateProgress` 只写 store，不再 `feedback.notice`；
    - `onUpdateDownloaded` 写 downloaded，不再发“更新已下载” notice；
    - `onUpdateAvailable` 写 available，按每版本一次逻辑决定是否打开弹窗；
    - `onUpdateError` 写 error（仅 download/install），保留错误 notice；
    - 对话框/安装 alert/完成通知仍由它负责。
- 状态存储建议用独立的小 store + `useSyncExternalStore`（和 `renderer/i18n/hooks.ts` 同款），不要塞进 Redux 根状态或 `Application` props：进度 tick 只重渲染 chip 一个叶子，不带着整个窗口重渲染。

## 窗口档位

| 状态/事件   | normal                    | compact               | mini                          | tray                      |
| ----------- | ------------------------- | --------------------- | ----------------------------- | ------------------------- |
| available   | chip + 每版本一次弹窗     | chip + 每版本一次弹窗 | 不渲染 chip；弹窗恢复窗口一次 | 不可见；弹窗聚焦/恢复一次 |
| downloading | chip + 任务栏进度         | chip + 任务栏进度     | 不渲染 chip；下载继续         | 不可见；下载继续          |
| downloaded  | chip `重启更新`           | chip `重启`           | 不渲染 chip；完成通知         | 不可见；完成通知          |
| error       | chip `重试` + 错误 notice | 同左                  | 错误 notice 恢复窗口          | 错误 notice 聚焦/恢复     |
| installing  | alert + 退出              | 同左                  | 无 chip                       | 无 chip                   |

- mini 的 `tabBarExtraContent` 是 `minimize ? null`，所以 chip 不渲染；不是 CSS 隐藏。
- 任务栏进度只在 normal/compact 可见；mini/tray 的 `setSkipTaskbar(true)` 让任务栏项消失，不要依赖它。
- 完成通知只在 `inTray || minimize` 时发；normal/compact 直接看 chip，避免重复。
- 通知沿用 `desktopNotification` 开关；需要把 hint 从“每次会话结束”改成同时覆盖“会话结束和更新下载完成”。关掉时恢复窗口看 chip。
- 托盘图标已被番茄状态占用，不拿来画下载进度。

## 每版本一次提示

- storage：`localStorage` 键 `pl-update-prompted-version`（与 UserGuide 的 `pl-tour-progress` 同类，不引 DB 迁移）。
- `onUpdateAvailable`：若 `info.version !== stored`，打开 `UpdateDialog` 并写入版本；否则只亮 chip。
- 弹窗“稍后”/关闭只清 `dialogOpen`，`available` 保留，chip 继续显示 `更新`。
- 手动检查：
    - 设置页仍显示自己的检查结果；
    - 若该版本未提示过，按同一规则打开说明；已提示过则只亮 chip，用户点 chip 再打开。
- mini/tray 里 chip 不可见，所以这一次弹窗是发现渠道；它会按现有 `requestWindowAttention('confirm')` 恢复窗口一次。若以后连这一次也不想要，就改成“只亮 chip”，但 mini/tray 会完全没有更新提示。
- localStorage 不可用时 fail open（照常弹一次），不阻断更新。
- 本期不做忽略/quiet；以后要加时用 magpie 的 `Behind`：
    - 存 `baseVersion / hushedAt / urgentVersion`；
    - 忽略后 72h 内不亮；
    - 新版本出现**不重置** quiet（否则又会“关掉过一会又出现”）；
    - urgent release 穿透；
    - 下载中不可忽略；
    - X 在药丸外侧 hover 出现，不塞进药丸。

## 安装与错误

- 已下载点 chip：打开 `feedback.confirm`（warning）。标题「重启并安装更新？」，内容提醒「重启会中断正在进行的专注；未确认的番茄记录不会保存。」，确认「重启并安装」，取消「取消」。
- 确认后 `requestInstall()` 进入 `installing`，`UpdateController` 立即 `installUpdate()`；取消则 `closeInstallConfirm()`，保持 `downloaded`。删除原来的 1.5s「正在安装」alert。
- `downloaded` 和 `error(install)` 都有 `confirmOpen`；安装失败后的「重试」也走同一个确认框。
- 安装失败回传：`AutoUpdater.quitAndInstall()` 返回是否成功；`init.ts` 成功才清 `win`，同步失败保留窗口，`Error` 事件能进 chip 的重试态。异步的安装器启动失败仍只进日志。
- 下载/安装 error：
    - 写 chip error（phase 记录失败阶段）；
    - 显示现有错误 notice（消息 + GitHub 手动下载链接），`kind: 'error'` 会触发窗口 attention；
    - 下载失败点击重试对应阶段；安装失败点击重试先确认；
    - 重试前关闭错误 notice；
    - check error 不进 chip；后台检查错误仍静默，手动检查错误仍由设置页 + notice 处理。
- 错误 notice 的 top 偏移：`Application.tsx:636` 的 `notification` 配置加 `top: 44`（标题栏高度 + 8），让所有 notice 从标题栏下面开始，不再压住窗口按钮。
- 移除 `PROGRESS_NOTIFICATION_KEY`、`DOWNLOADED_NOTIFICATION_KEY`；`ERROR_NOTIFICATION_KEY` 保留。

## 代码落点

| 文件                                                  | 改动                                                                                                  |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `src/main/AutoUpdater.ts`                             | progress payload 补 `transferred/total`；5s 滚动速度；downloading guard；`update-available` 补 `size` |
| `src/main/ipc/type.ts`                                | `UpdateInfoPayload.size`、`UpdateProgressPayload.transferred/total`                                   |
| `src/main/init.ts`                                    | 任务栏进度保留；`sendStatusToWindow` 无需新定时器                                                     |
| `src/renderer/components/updateStatus.ts`（新）       | 独立 store + `useSyncExternalStore`；状态/动作/测试 reset                                             |
| `src/renderer/components/UpdateChip.tsx`（新）        | 四态 chip、Hint、按钮/状态语义、格式化                                                                |
| `src/renderer/components/UpdateController.tsx`        | 事件→store；删进度/已下载 notice；每版本一次提示；完成通知；安装提示                                  |
| `src/renderer/components/UpdateDialog.tsx`            | 保持；从 store 读 `available/dialogOpen`                                                              |
| `src/renderer/components/AppTitleBar/AppTitleBar.tsx` | `tabBarExtraContent` 加 `<UpdateChip />`，在 `WindowControls` 前                                      |
| `src/renderer/components/Application.tsx`             | `notification` 配置加 `top: 44`；`UpdateController` 保持挂在 `!minimize` 外                           |
| `src/renderer/components/antdIcon.tsx`                | 补 `warning`（`WarningOutlined`）与 `cloud-download`（`CloudDownloadOutlined`）；`up` 留给看板排序    |
| `src/renderer/updatePreview.ts`（新，仅开发构建）     | 开发期 `__plUpdatePreview` 状态预览，生产不挂载                                                       |
| `src/shared/i18n/{zh,en}.ts`                          | chip 文案/Hint/通知；`desktopNotificationHint` 更新                                                   |
| `docs/architecture/process-ipc.md`                    | 更新事件/payload/store 说明                                                                           |
| `docs/architecture/renderer.md`                       | 标题栏 chip、四态、可访问性/性能                                                                      |
| `docs/architecture/window-modes.md`                   | mini/tray 的更新可见性与完成通知                                                                      |

## 测试

- `AutoUpdater.test.ts`
    - progress payload 含 `transferred/total`；`size` 从 `files[0].size` 进入 available；
    - 速度用 5s 窗口计算，样本不足时回退；字节回退/重置样本；
    - 重复 `download()` 不重复下载；downloaded/error 清 guard/样本；
    - 1Hz 是库行为，不在本层加定时器（不要造 `setInterval` 断言）。
- `updateStatus.test.ts`（新）
    - idle → available → downloading → downloaded；
    - available 跨 dialog 关闭保留；
    - error phase 与重试；
    - 不可关闭/无 dismissed 字段。
- `UpdateChip.test.tsx`（新）
    - idle 不渲染；
    - 可用：`更新` + 点击开说明；Hint 含版本/大小；
    - 下载中：`42% · 2.1 MB/s`，compact `2.1M/s`；无 click；`aria-live="off"`；unknown total 显示 `下载中`；
    - 100% 未下载显示 `正在完成…`；
    - 已下载：点击安装；失败：点击重试；
    - Hint `kind`：下载中 live，其余 static。
- `UpdateController.test.tsx`
    - 同一版本只自动弹一次；`Later` 后 available 仍在；
    - progress 不再打开 notice（回归旧 bug 的“关掉又开”）；
    - downloaded 不再发成功 notice；`inTray || minimize` + 设置开启时调用 `window.api.notify`；
    - 下载/安装错误显示 notice；check 错误不进 chip；
    - 安装 alert + `installUpdate`。
- `AppTitleBar.test.tsx`
    - chip 在 `WindowControls` 之前；idle 时 null；现有 tab 测试不变。
- `Application.test.tsx`
    - `UpdateController` 在 mini/tray 仍挂载（已有）；
    - `notification` top 偏移（若可测）。
- `feedback`/CSS
    - 错误 notice 从 44px 开始；不盖标题栏（样式测试可选）。
- 手动验证
    - normal/compact 切 mini/tray 下载不断；恢复后 chip 值正确；
    - 1Hz 更新不抖，进度环无过渡；
    - 关闭到托盘后完成通知；关掉 `desktopNotification` 时无通知；
    - 键盘 Tab 到 chip/按钮，焦点环可见；下载中状态不误播报每秒百分比。

## 验收

- 下载进度/完成不再以右上角 notice 出现；标题栏按钮不被遮挡。
- 没有可关闭的下载卡片；不存在“关闭后过一会又出现”。
- chip 显示百分比 + 速度；Hint 有数据量/ETA/版本/错误；更新节奏约 1Hz，无额外定时器。
- mini/tray 下载继续；完成时按设置通知；恢复后 chip 显示 `重启更新`。
- 每版本只自动弹一次说明；`稍后` 后 chip 仍可打开。
- 错误可重试；安装流程不变；任务栏进度正常。
- 测试与文档更新；无新 lint/typecheck 错误。

## 实现拆分

- [x] 01 主进程 payload/速度：`AutoUpdater` 补 `size/transferred/total`、5s 滚动速度、downloading guard；补测试。
- [x] 02 store + chip：新增 `updateStatus`/`UpdateChip`，接标题栏；补四态测试。
- [x] 03 控制器改造：删进度/已下载 notice；每版本一次提示；完成通知；错误 notice top 44。
- [x] 04 文案/文档：i18n、`desktopNotificationHint`、三份 architecture 文档。
- [x] 05 自动化验证：typecheck、lint、受影响目录测试。
- [x] 06 手动走 normal/compact/mini/tray 的视觉、任务栏进度和完成通知。
- [x] 07 安装确认：`confirmOpen`、会话丢失提醒、确认后立即安装；`AutoUpdater.quitAndInstall()` 返回成功与否，失败保留窗口回传 chip；补测试。
- [x] 08 重载快照：主进程 `getState()` + `IpcEventName.UpdateState` + 渲染层 `restoreUpdateStatus`（只在 idle 时应用）；补测试。

## 待决策 / 后续

1. ~~安装前检查正在运行的会话~~ **已解决**：不检测计时状态，安装确认框无条件提醒「重启会中断正在进行的专注；未确认的番茄记录不会保存」；确认后才重启。
2. ~~30s 停滞看门狗 + 重试~~ **决定不做**：保持「错误态 + 手动重试」。electron-updater 不支持断点续传（每次下载前删除同名 temp 文件，从头写）；完整下载有 SHA-512 校验，失败报 `ERR_CHECKSUM_MISMATCH`，不会安装。缓存命中时会重新 hash 校验后复用。
3. ~~忽略此版本~~ **不做**：chip 常驻，没有关闭语义。
4. ~~渲染层重载状态快照~~ **已解决**：主进程 `AutoUpdater.getState()` 保存 `UpdateStatePayload`，`UpdateController` 挂载时先订阅事件、再 `window.api.updateState()` 拉取；`restoreUpdateStatus` 只在 idle 时应用，`available`/`downloading`/`downloaded`/`error` 都能恢复，`installing` 不恢复。恢复不弹说明、不弹安装确认框、不重弹错误 notice，也不抢焦点。同版本的重新检查不会把 `downloaded` 降级回 `available`。
5. ~~tray 菜单「重启以更新」~~ **不做**：完成通知已经覆盖隐藏窗口的通知需求。
6. ~~normal 是否常显数据量~~ **保持现状**：视觉审阅后决定只放 Hint。
7. ~~**自动下载更新**~~ **已解决**（`.scratch/update-auto-download/spec.md`）：`autoDownload` 默认开启，发现更新后由渲染层 `beginDownload()` + `downloadUpdate()`，说明弹窗保留但没有下载按钮，安装仍保持手动。实现里另外补了 `settingsLoaded`，避免启动检查先于设置读回时误下载。

## 参考

- 本项目现状：`UpdateController.tsx`、`AutoUpdater.ts`、`Application.tsx`、`AppTitleBar.tsx`、`feedback/Feedback.tsx`、`globalStyle.ts`、`init.ts`。
- magpie（`E:\Workspace\Software Dev\magpie`）：
    - 前端药丸与文案：`internal/gui/assets/app.js` 的 `renderUpdateBadge`、`downloadingText`；`internal/gui/assets/app.css:361-399`；
    - 状态机：`internal/gui/update.go` 的 `updater` 结构、`checking/found/downloading/ready/available/error/blocked`、`byClock/fetch/keep/restarting/again`；
    - 忽略机制：`internal/update/behind.go`（72h quiet、urgent 穿透、skip version）；
    - 下载稳健性：`internal/update/update.go`（无总超时、30s 停滞、Range 续传、SHA-256）；
    - 结论：借用 UX/状态机/忽略语义；不移植 Go 下载/安装/重启层。
- electron-updater 进度节流：`node_modules/builder-util-runtime/out/ProgressCallbackTransform.js`（1s 一次、100% flush、累计 `bytesPerSecond`）。
