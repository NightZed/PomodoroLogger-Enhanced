# 自动下载更新

Status: implemented（2026-12-08，自动化验证通过，待审阅/提交）

## 背景

现在主进程把 `autoUpdater.autoDownload` 固定为 `false`（`AutoUpdater.ts:65`），发现新版本只发 `Available`，下载必须点弹窗里的「下载」。设置页只有「自动检查更新」（`autoUpdate`）。

用户要求：发现新版本时默认自动下载，并参考 magpie 的更新链路。magpie 的默认行为是发现即下载（反向设置 `NoAutoDownload` 才只提示），下载中只有顶部 pill 显示进度，没有「发现新版本」弹窗；说明放在下载完成后的确认框和更新后首次启动的 What's New 里。

本项目的差异：保留「发现新版本」的说明弹窗，但自动下载时弹窗里**没有下载按钮**，下载在后台同时开始。这样弹窗不再是下载入口，按钮冲突从结构上消失。

## 目标

- 新增 `autoDownload`，默认 `true`；发现更新后由渲染层立即开始下载，不依赖用户点击。
- 自动下载时说明弹窗照常打开（每版本一次），但 footer 只有「稍后」和「发布页面」，没有下载按钮。
- 弹窗跨 `available → downloading → downloaded` 保持打开；用户关闭后下载继续，chip 显示进度。
- 下载完成点 chip 仍走现有的会话丢失提醒确认，说明不在那里重复。
- `autoDownload` 关闭时行为与现在完全一致：弹窗 + 下载按钮。
- 设置-关于的「更新说明」改名为「发布页面」，跳转与功能不变。
- 设置项说明是一行普通描述文字，提醒计量流量时可以关闭。

## 非目标

- 不做更新内容/版本历史页（第二期，见「后续」）。
- 不做取消/暂停/断点续传；electron-updater 不支持续传，失败后手动重试。
- 不改 `autoUpdate`、安装确认、错误 notice、窗口档位与通知规则。
- 不做「下载完成后自动重启」；安装永远是手动。
- 不改主进程的下载、校验、快照、速度窗口与 `downloading` guard。

## 决策记录

1. **默认开启**，老数据缺少字段时也按 `true` 处理。代价是升级后第一次启动就会自动下载，设置项的普通描述必须写明流量。
2. **说明文案是普通描述，不是 Hint 控件**。用 `SettingsRow` 的 `description`，不做悬停提示。
3. **自动下载时弹窗没有下载按钮**。只有「稍后」和「发布页面」；进度只在 chip。
4. **下载完成时弹窗保持只读**。不自动关闭、不变成重启按钮；用户关掉后 chip 是唯一入口。
5. **手动检查也按开关**。设置页点「检查更新」发现新版本时，`autoDownload` 开启就自动下载，关闭就等点击；与启动检查一致。
6. **分两期**。本期只做自动下载、弹窗与关于页文案；「更新内容」页留到第二期。

## 设置项

- `autoDownload: boolean`，默认 `true`（`Timer/defaults.ts:47` 的 `autoUpdate: true` 旁边）。
- 持久化与 `autoUpdate` 同一条路径：
    - `Setting` 接口（`Timer/action.ts:87`）
    - `setAutoDownload` action 与 `settingDB.update({ $set: { autoDownload } }, { upsert: true })`
    - `settingKeywords` 白名单（`Timer/action.ts:509`）
    - reducer case（`Timer/action.ts:957` 附近）
    - `Setting.tsx` 的 `settingUiStates` 白名单（`:493`）
- UI：设置-系统「更新」卡片，放在「自动检查更新」下面。
    - 标题「自动下载更新」。
    - `description`：「更新会占用网络流量，使用计量流量时可以关闭。」（普通文字，不包 `Hint`）
    - `SettingSwitch` 的 `checked` 取 store；`disabled={!props.autoUpdate}`，检查关闭时不能单独开启下载。
- 置灰必须同时影响行为：`Application` 下发给 `UpdateController` 的 `autoDownload` 是 `state.timer.autoDownload && state.timer.autoUpdate`。否则开关灰着、存储值仍是 `true`，关于页手动检查时照样自动下载。
- 主进程启动检查仍只读 `autoUpdate`（`init.ts:780-800`），**不需要**读 `autoDownload`：下载由渲染层触发。

## 状态与触发

- `UpdateController` 新增 `autoDownload` prop（`Application` 的 `mapStateToProps` 传入），与 `desktopNotification` 同一层。
- 有效值是 `state.timer.autoDownload && state.timer.autoUpdate && state.timer.settingsLoaded`：
    - 检查关闭时置灰已有要求，行为也必须跟着关；
    - `settingsLoaded` 挡住启动竞态：store 的初值是工厂默认（`autoDownload: true`），用户的真实值要等 `fetchSettings` 异步读回。主进程的启动检查可能先一步发出 `Available`，不挡的话，已关掉自动下载的用户每次启动都可能被后台下载一次。
- 用 ref 保存最新值，事件订阅只注册一次，设置改动不需要重订阅。
- `onUpdateAvailable` 的顺序：
    1. `reportAvailable(info)`；被拒（downloading/downloaded/installing）则什么都不做。
    2. `shouldPrompt(version)` 为真 → `markPrompted` + `openUpdateDialog()` + `requestWindowAttention('confirm')`。
    3. `autoDownload` 为真 → `beginDownload()` 后 `window.api.downloadUpdate()`。
    - 2 和 3 独立：已经提示过的版本不会再弹说明，但开关开启时仍会自动下载。
    - `beginDownload` 必须在 `openUpdateDialog` 之后，才能把 `dialogOpen` 带进 `downloading`。
- 重载恢复：`updateState()` 返回后，若 `restoreUpdateStatus` 使 store 处于 `available` 且 `autoDownload` 为真，补一次 `beginDownload()` + `downloadUpdate()`；不弹说明（恢复是静默的，`dialogOpen` 为 `false`）。恢复成 `downloading`/`downloaded`/`error` 不需要动。
- 手动检查（设置页 `onCheckUpdate`）走同一条 `Available` 事件，因此自动受开关控制；设置页的「发现新版本」文案不变。
- 主进程 `download()` 的 `downloading` guard、速度窗口、快照、`autoInstallOnAppQuit` 全部沿用，不新增 IPC。

## 弹窗

- `dialogOpen` 从 `available` 分支提升为**所有非 idle 状态共享的字段**：
    - `type UpdateStatus = { dialogOpen: boolean } & ( idle | available | downloading | downloaded | installing | error )`
    - `reportAvailable`、`beginDownload`、`reportProgress`、`reportDownloaded`、`reportDownloadError`、`reportInstallError`、`requestInstall` 构造新状态时保留当前 `dialogOpen`。
    - `resetUpdateStatus` 与 `restoreUpdateStatus` 一律 `dialogOpen: false`。
- `beginDownload()` 保留 `dialogOpen`；这是弹窗能在自动下载后继续显示的关键。
- `closeUpdateDialog()` 放宽到任意非 idle 状态（现在只允许 `available`）；`openUpdateDialog()` 仍只在 `available`（下载中 chip 不可点，没有再次打开的入口）。
- `UpdateDialog` 新增 `showDownload: boolean`：
    - 由 `canBeginDownload(status)` 决定，而不是开关的当前值：只有 `available` 和下载失败的 `error` 才显示「下载」。这样下载中把「自动下载」关掉，也不会冒出一个点击无效的按钮。
    - `true`（还能开始下载）：footer = 「稍后」+「打开发布页面」+「下载」（现状）。
    - `false`（已经在下载 / 已下载 / 其他阶段）：footer 只有「稍后」+「打开发布页面」。
- 弹窗内容、标题、release notes 排版不变；`destroyOnHidden` 不变。
- 下载完成后弹窗保持原样：说明 + 两个链接，不会自动关闭，footer 也不会变成「重启并安装」。
- 已知代价：`AppModal` 的遮罩覆盖窗口，弹窗开着时 chip 点不到；用户必须先关弹窗才能点「重启更新」。

## 说明入口与每版本一次

- 自动下载不改变 `pl-update-prompted-version` 的语义：同版本只自动弹一次。
- 关闭弹窗后，本期没有应用内再次打开说明的入口（chip 在下载中不可点，完成态点击只弹会话提醒）；用户只能看「发布页面」。第二期的「更新内容」页补这个入口。
- 下次启动发现同版本：不再弹说明；如果开关开启，会重新检查并自动下载（缓存命中时很快），chip 从「更新」进入下载/重启态。

## 文案

- 新增 `settings.system.autoDownload` / `settings.system.autoDownloadHint`（中英）。
- `settings.about.releaseNotes` 中文改为「发布页面」，英文改为「Release page」；`openReleasesPage` 与链接不变。
- 弹窗 footer 的「从 GitHub 下载」文案保留（`update.downloadFromGithub`），不改标题或链接。

## 代码落点

| 文件                                           | 改动                                                            |
| ---------------------------------------------- | --------------------------------------------------------------- |
| `src/renderer/components/Timer/defaults.ts`    | `autoDownload: true`                                            |
| `src/renderer/components/Timer/action.ts`      | `Setting` 字段、action、白名单、reducer case、`settingsLoaded`  |
| `src/renderer/components/Setting/Setting.tsx`  | `settingUiStates`、自动下载开关行、`disabled={!autoUpdate}`     |
| `src/renderer/components/updateStatus.ts`      | `dialogOpen` 提升、`beginDownload`/`closeUpdateDialog` 放宽     |
| `src/renderer/components/UpdateController.tsx` | `autoDownload` prop/ref、`onUpdateAvailable` 触发、恢复时补下载 |
| `src/renderer/components/UpdateDialog.tsx`     | `showDownload` 控制 footer                                      |
| `src/renderer/components/Application.tsx`      | `mapStateToProps` 传入 `autoDownload`                           |
| `src/shared/i18n/zh.ts`、`en.ts`               | 新开关文案；关于页改名                                          |

## 测试

- 设置：`autoDownload` 默认 `true`；store 缺失字段时保持默认；开关在 `autoUpdate` 关闭时 disabled；描述按文本查询（不查 className）。
- store：`beginDownload` 保留 `dialogOpen`；`closeUpdateDialog` 在 `downloading` 可关闭；`restoreUpdateStatus` 的 `dialogOpen` 为 `false`。
- controller：
    - 开关开 + `available`：弹窗打开，`downloadUpdate` 被调用。
    - 开关关 + `available`：弹窗打开，`downloadUpdate` 不被调用。
    - 已提示过的版本 + 开关开：不弹窗，仍调用 `downloadUpdate`。
    - 重载恢复 `available` + 开关开：补一次 `downloadUpdate`；开关关不调用。
    - 重载恢复 `downloaded`：不触发下载，不打开安装确认。
- `UpdateDialog`：`showDownload=false` 时没有下载按钮；`true` 时保留下载按钮。
- i18n catalog 的中英字段齐全。
- 测试断言按 role 与可访问名称查询；不要断言 `className` 或 mock 调用次数多于行为本身。

## 验收

- 默认设置下启动，发现新版本：说明弹窗出现且**没有下载按钮**；chip 立即显示进度；关闭弹窗后下载继续，chip 仍显示进度。
- 设置里关闭「自动下载更新」后：发现新版本只弹说明 + 下载按钮，点击才开始下载。
- 「自动检查更新」关闭时，自动下载开关置灰且不可改。
- 下载完成：chip 变「重启更新」；若说明弹窗还开着，它保持只读，关掉后才能点 chip。
- 设置-关于：「发布页面」打开 GitHub releases；「检查更新」行为不变。
- 重载页面：恢复到正确的 chip 状态；若停在 `available` 且开关开启，下载会继续开始。
- mini/tray：chip 不可见，下载继续（与现状一致）。

## 实现拆分

- [x] 01 设置项：`autoDownload` 默认值、store、action、白名单、UI 与描述文案；补测试。
- [x] 02 store：`dialogOpen` 提升为共享字段，`beginDownload`/`closeUpdateDialog` 调整；补测试。
- [x] 03 触发：`UpdateController` 的 `autoDownload` prop/ref、`available` 自动下载、重载恢复补下载；补测试。
- [x] 04 弹窗：`UpdateDialog` 的 `showDownload` footer；补测试。
- [x] 05 文案与文档：i18n、关于页改名、`process-ipc.md` / `renderer.md` / `settings.md`。
- [x] 06 验证：typecheck、lint、受影响目录测试。

## 后续

- **第二期「更新内容」页**：设置-关于新增入口，应用内展示版本历史。数据源定为 GitHub Releases API（主进程请求 + 缓存，失败降级到发布页面），复用 `UpdateDialog` 的排版。具体设计留到第一期完成后再讨论，本期只占位，不建第二个 spec。
- 第二期同时补「关闭说明弹窗后再次打开」的入口（现在只能看发布页面）。
- 已下载版本在后续启动时重新发现的问题：本期不做「已下载就跳过检查」，缓存命中时下载很快，可接受。
