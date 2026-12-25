# 进程模型、IPC 与反馈层

> `AGENTS.md` 的「进程 / IPC / 弹窗提示」区域详情。新增 IPC 能力、加对话框或提示前先读这里；改完回 `AGENTS.md` 核对硬约束。

## 启动链路

`src/main/main.ts` 同步读取硬件加速设置（在 `app.ready` 之前），然后动态 import `src/main/init.ts`，由它创建无边框/透明 `BrowserWindow`（`sandbox: true`、`contextIsolation: true`、`nodeIntegration: false`）、托盘、关闭到托盘行为、窗口模式处理和自动更新。

硬件加速默认关闭（`disableHardwareAcceleration`）。这一条同时决定了大量渲染性能取舍，见 `renderer.md` 与 `kanban.md`。

## 渲染层如何触达主进程

渲染层只能通过 `src/main/preload.ts` 触达主进程，它暴露一个很窄的 `window.api`（`ExposedAPI`，定义在 `src/main/ipc/type.ts`）。

每个通道名、payload 结构和发送方都在主进程侧校验（`src/main/ipc/ipc.ts` 的 `handleCommand` + `src/main/ipc/validate.ts`）。

新增能力时，**类型联合、preload 方法和主进程 handler 要一起改**。少改一处不会报错，只会在运行时被校验层拒绝。

## 反馈层

应用内所有提示都走 `src/renderer/components/feedback`：`feedback.toast` / `notice` / `confirm` / `alert` / `busy`。

直接 import antd 的 `message` / `notification` 会被 `no-restricted-imports` 拦下。

### 载体怎么选

**`kind: 'error'` 只能出现在 `alert` 或 `notice`，不再用 `toast`**：

| 载体      | 用途                             | 特征                                                      |
| --------- | -------------------------------- | --------------------------------------------------------- |
| `toast`   | 操作回执（成功、被拒绝、无变化） | 2 秒消失                                                  |
| `notice`  | 数据丢失或需要事后排查的错误     | 持久、无遮罩、可带「打开日志文件夹」                      |
| `confirm` | 需要用户确认的破坏性操作         | 图标 + 窄栏对话框                                         |
| `alert`   | 需要用户当场确认                 | 有遮罩、阻塞                                              |
| `busy`    | 导入/导出这类不可取消的阻塞操作  | 警告图标 + 黑色遮罩、无按钮、Esc/点遮罩无效；返回关闭函数 |

`feedback.busy` 没有动画（透明窗口下转圈会让整窗逐帧重绘），文字固定为静态状态行，调用方在 promise 结束后关闭它；同一时刻只存在一个，重复调用会替换前一个。它按 `confirm` 档恢复窗口。

走 notice 的错误必须先用 `reportDataFailure` / `logError` 落盘，否则按钮指向一个空文件。通知按指纹去重，不堆叠。

**弹窗与窗口档位**：迷你会隐藏整个 `.ant-modal-root`，notice 的 260px 最小宽度也放不进 200px 窗口。所以 `confirm` / `alert` / `busy` / 错误 notice 在迷你与托盘下会先把窗口恢复成能显示它的形状；`toast` 和普通 notice 一律不动。判定表在 `feedback/attention.ts`，窗口动作走 `ShowWindowForAttention`，档位语义见 `window-modes.md`。不要在调用点另行判断。

### 对话框

内容型对话框必须用 `AppModal`（`src/renderer/components/AppModal.tsx`），它套了统一的「立即弹出」动效；直接 import antd 的 `Modal` 同样被拦。

「有可用更新」是 `feedback` 之外的例外：`UpdateDialog` 直接用 `AppModal`，因为 feedback 的 `confirm` 是图标 + 窄栏，装不下一份更新说明。它自己管宽度、markdown 排版和滚动区；窗口档位仍按 `confirm` 那一档恢复，见 `AGENTS.md` 的硬约束。

**同帧关闭 + 打开要给 `instant`**：一个对话框在同一个 commit 里关闭、另一个打开时（例如「检查并修复数据」跳转到「校准应用时长」，或「导入完成」报告跳转到「检查并修复数据」），必须给关闭的那个传 `instant`。antd 每个 Modal 自带一层 `rgba(0,0,0,0.45)` 的 mask，两层重叠一帧会把画面压到约 0.70 再回弹，看起来就是闪一下。

`instant` 用空 `transitionName` 让 rc-motion 跳过状态机、同帧卸载 mask；普通关闭仍要走那 1ms 淡出，否则面板会在 `display: none` 之前露一帧。

**两态必须同高**：任何先 loading 再出内容的对话框都要给两态同一个固定高度，否则打开后会被内容撑大。

**点击波纹全局关闭**：antd 的点击波纹在 `Application` 里被关掉，因为软件渲染（默认）会把那个 2 秒动画变成整窗 60fps 重绘。

## 更新下载状态

**状态机**（`updateStatus` store；chip 画其中四种，不含 `idle` 与 `installing`）：

```
idle → available → downloading → downloaded → installing
          ↘            ↘             ↘
                     error（failedPhase: download / install）
```

- `error` 只来自下载和安装；**检查失败不进 chip**——后台检查静默，手动检查的错误由设置页和错误 notice 承担。失败的原因可能是发布还没上传，不代表已发现的更新失效，所以 `check` 失败不能清掉 `available`/`downloaded`。
- `available` 跨「稍后」和跨重载都要保留；`installing` 不写进快照（只用于防重复安装，进程马上退出）。
- `error(install)` 和 `downloaded` 一样带 `confirmOpen`：重试安装同样会重启，同样要提醒会话会丢。

**electron-updater 的三条事实**，决定了「错误态 + 手动重试」就够，不要自己写下载器：

- **不支持断点续传**：`DownloadedUpdateHelper.createTempUpdateFile` 每次下载前先删除同名临时文件，重试等于从头再下一遍。
- **完整下载有 SHA-512 校验**：流式哈希与 `latest.yml` 对不上就报 `ERR_CHECKSUM_MISMATCH`，临时文件不会改名为安装包、也不会安装；缓存命中时会重新 hash 后再复用。
- **差分失败自动回退全量**：回退后 `total` 变成完整安装包大小、`transferred` 从 0 重新计，进度看起来像重新开始——这是预期行为。渲染层的单调保护只在 `total` 相同时比较，所以回退会被接受，不要把它当成倒退 bug 修掉。

- 主进程 `AutoUpdater` 只负责把 electron-updater 的事件变成 IPC：`Available` 带 `version / releaseNotes / size`，`Progress` 带 `percent / transferred / total / bytesPerSecond`，`Downloaded` 带同一份 update info。`bytesPerSecond` 是主进程用 5 秒滚动窗口算出的当前速度，不是 electron-updater 的累计平均。
- `NotAvailable` 也带同一份 `UpdateInfoPayload`，不要退回「已是最新版本」的文案字符串：关于页的「更新内容」弹窗要显示**正在运行**那个版本的说明，而「已是最新」是最常见的结果。载入的 info 来自远端最新发布版本，正常情况下就等于运行版本；本地版本高于发布版本时会显示较旧的一份，页面用版本号如实标注，不要试图猜。渲染层在 `Available` / `NotAvailable` 时把 notes 写进 `localStorage` 的 `pl-update-notes`（只留最新一条），弹窗打开时读它，不请求 GitHub；「查看完整更新内容」才跳发布页。弹窗同时订阅这两个事件，但只用结果填充空页（`prev ?? next`），不替换用户正在读的内容。
- 主进程同时保存一份 `UpdateStatePayload` 快照（`AutoUpdater.getState()`），渲染层挂载时通过 `IpcEventName.UpdateState` 拉取。事件只报告变化、重载后不会重放，所以下载完成的 chip 只能靠快照恢复；`installing` 不在快照里（进程正在退出）。
- `download-progress` 本身约 1Hz（`builder-util-runtime` 的 `ProgressCallbackTransform`），**不要在渲染层再加定时器**；按整数百分比门控会让慢速下载的速度文本冻结。100% 到 `Downloaded` 之间 chip 显示“正在完成…”。
- `UpdateController` 在所有窗口档位保持挂载，把事件写进 `updateStatus` 这个 module-level store（`useSyncExternalStore`）。它只负责更新说明弹窗、失败 notice、安装确认框和隐藏窗口的完成通知；进度与已下载不再发 notice。挂载时先订阅事件、再拉一次快照，`restoreUpdateStatus` 只在 store 仍为 `idle` 时应用，先到的事件不会被旧快照覆盖。恢复出来的状态是静默的：不重开说明、安装确认框或错误 notice（错误状态带 `notified: true`），避免重载时抢焦点或把窗口从 mini/tray 拉出来。
- `available` 不因“稍后”消失；`localStorage` 的 `pl-update-prompted-version` 让说明每个版本只自动弹一次。`UpdateChip`（标题栏）是唯一常驻入口，四态见 `renderer.md`。
- 自动下载由渲染层触发（`autoDownload` 设置，默认开启）：`onUpdateAvailable` 先 `reportAvailable`、再按需打开说明，最后 `beginDownload()` + `downloadUpdate()`。顺序不能反——`beginDownload` 要把 `dialogOpen` 带进 `downloading`，弹窗才会在下载中留着。重载恢复成 `available` 时补一次同样的触发，其他 phase 不重试。主进程不读这个设置。`Application` 下发的有效值是 `autoDownload && autoUpdate && settingsLoaded`：设置页在检查关闭时把下载开关置灰，行为也要跟着关；`settingsLoaded` 挡住启动竞态（store 初值是工厂默认，真实设置要等 `fetchSettings` 读回，启动检查可能先发出 `Available`）。
- 弹窗 footer 的「下载」按钮只在 `canBeginDownload(status)` 为真时出现（`available` 或下载失败的重试），不是按开关值隐藏：自动下载跑起来后它是死的，下载中把开关关掉也不该冒出来。关闭弹窗后下载继续，chip 显示进度；说明弹窗本身不会被状态变化关掉，只有手动点击「下载」会同时开始下载并关闭弹窗。
- 下载/安装失败进 chip 的错误态并保留 notice；检查失败不进 chip，交给设置页和 notice。隐藏窗口的完成通知条件是 `inTray || minimize` 且 `desktopNotification` 开启；通知关闭时改为恢复窗口，让 chip 可见。
- 安装走 `feedback.confirm`：确认后立即 `installUpdate()`，不再有 1.5 秒的“正在安装”alert。`InstallUpdate` 先调用 `autoUpdater.quitAndInstall()`，成功才清 `win`；同步失败保留窗口，错误走 `Error` 事件进 chip 的重试态，异步的安装器启动失败仍只进日志。
- `Application` 的 notification 配置有 `top: 44`：所有 notice 从标题栏下方开始，不再盖住最小化/最大化/关闭。
