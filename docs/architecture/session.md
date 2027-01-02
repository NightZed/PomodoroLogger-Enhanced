# 会话：活动追踪、统计与提示音

> 改动计时、会话落库、时长聚合或提示音前先读这里。

## 会话生命周期

`src/renderer/monitor` 采集活动窗口（`src/main/activeWin.ts` 包装 `get-windows`，懒加载并记录到 `logs/active-win.log`），按应用/按标题把时间聚合成 `PomodoroRecord`。

周期截图功能已退役：监控不再采集或保存截图，`PomodoroRecord` 不含 `screenshots` 字段。旧版本遗留的 `screenshots/` 目录与数据库旧字段的处理见 `docs/architecture/data.md`。

番茄结束时由主进程 `recordFinishedSession`（`src/main/db/finishedSession.ts`）在一条事务里写入会话行、看板汇总与卡片归属，失败整笔回滚、不挂卡，渲染层用 `applyFinishedSession` 替换事务返回的行。

会话开始时 `startTimer` 把当时的时长快照进 `TimerState.sessionDuration`。运行中改设置页的专注/休息时长只影响下一场：落库的 `spentTimeInHour`、进度环、已用时间与 Finish 最短专注判定都读这份快照，不能回头读实时的 `focusDuration`——否则中途调长/调短设置，已跑的那场记录会按新值写，和实际目标时长对不上。

## 停止会话

用户主动停止（页面按钮、迷你窗、托盘菜单）统一走 `Timer.requestStop`：专注会话还在时按 `warnBeforeStop` 先弹确认，勾选「不再提醒」后无论确认还是取消，都会把该设置写成 `false`。对话框打开期间会话自然结束的话，`componentDidUpdate` 会把它销毁——此时再点「确定」会停掉自动衔接起来的下一场。休息与空闲不确认，它们没有可丢的记录。

`onStop` 仍是唯一的丢弃动作；内部切换（看板的「开始专注」替换一场运行中的休息）直接调用它。不要给 `onStop` 本身加确认，否则自动流程会被对话框卡住。

## 采样时钟

`UsageRecorder` 的采样差分用单调时钟（`performance.now()`），`record.startTime` 仍用墙钟（它决定会话归到哪一天）。

单次采样间隔被 `MAX_TICK_MS`（30 s）截断，负差值按 0 处理。所以改系统时钟不会给某个应用凭空加减时间，休眠唤醒也不会把整段挂起记给前台应用。

## 倒计时 tick

`Timer.updateLeftTime` 不是固定间隔轮询，而是一次性定时器按**显示边界**自校正：`sessionState.nextTickDelay()` 算出到下一个翻牌点（`countdownSeconds` 四舍五入到秒，所以边界在剩余 x.5 秒处）的墙钟距离，每次 tick 从自己的实际执行时刻重算。

- 不能退回固定 500ms 轮询：500ms 恰好是显示周期的一半，翻牌会被钳在这个栅格的相位上；相位贴着秒边界时，某一次 tick 晚几毫秒就跨过边界，这一秒提前半秒翻、下一秒拖到一秒半（用户看到的「快一下再慢一下」）。重启进程或停止再开始只会让相位重新掷一次，不是修复。
- 暂停/遮罩期间没有可对齐的边界，退回 500ms 粗节拍（`IDLE_TICK_MS`）；它同时是漏掉 `requestAnimationFrame` 的恢复路径的兜底。启动、继续、延长时都用 rAF 先跑一帧，让新 `targetTime` 先进 `props`。
- 落下后的 `TICK_MARGIN_MS`（2ms）必须在边界之后：`setTimeout` 不提前触发、`Date.now()` 截断到毫秒，delay 算出 0 时会在同一毫秒内反复重排。

## 今日列表的缓存

「今日」按 `startTime` 归属，区间是 [今天 0 点, 明天 0 点)，边界只有一处定义：`src/renderer/monitor/day.ts` 的 `todayStart()` / `tomorrowStart()`。**查询必须带两端**——只有下界时，时钟被拨到未来期间写入的会话（`startTime` 在明天之后）会一直算进今天，重启也不会消失；`History` 的日视图本来就是两端过滤。Timer 页用 `todayStart()` 判断缓存是否过期，两处各写一遍会让查询和失效判断落到不同的日子。

Timer 页的 `pomodorosToday` 是缓存：挂载与数据重载（导入 / 全删，见 `sessionReloadToken`）时查库，之后每确认一个番茄直接 `concat`，不再查询。它不会因为跨天自己失效，所以 `onStart` 先比较 `todayStart()` 与上次成功加载的日期，不同才重新查询。

上次加载的日期在查询发出前取（跨午夜时记的仍是请求的那一天），成功后回填；`catch` 里把它置 0，下一次开始必定重试。不置 0 的话，跨天刷新失败后列表仍停在前一天，而时钟回拨到那一天时比较又成立，页面就再也不会重查。

三条接受的边界：

- 0 点后到首次开始会话之前，页面、圆点、模式行计数和结束遮罩显示的都是前一天的数据。
- 跨午夜的会话按 `startTime` 归前一天；0 点后确认它时，它会被 `concat` 进当时那份列表，直到下一次开始会话才刷新。
- 系统时间回拨到缓存所属日期时不重查。缓存没被污染时这是正确行为——`concat` 进来的记录都属于那次加载的那天。

「最近」类查询必须带明天 0 点的上界：`History` 的 `recentArg`、`getPomodoroAgg` 与 `BoardTrend` 的 `since` 都已经补上。历史页顶部的今日 / 本周 / 本月由 `recentRecords` 算出，而 All-time 模式下 worker 会用 `yearRecords` 兜底，所以 `getPomodoroAgg` 自己也收一次上界，不只依赖调用方的查询。

这三张统计卡也是快捷筛选入口：今日选中今天的单日视图并把年 / 月切到本月，本月把年 / 月切到本月，本周只把 `periodRange` 换成 `[weekStart, tomorrowStart)`、不改年 / 月下拉（用独立的 `weekFilter` 状态，`agg` 三张卡仍按 `recentRecords` 算）。选年 / 月、点日历日期或切换卡片会替换单日选择（今日设成今天，日历设成所点日期，本月与本周清空）并退出或切换周快捷；聚合缓存 key 带着这些状态和周起始时间，周视图与同月的普通筛选不能共用缓存。选单日的清理由这些动作显式执行，不要在聚合回调里无条件清——「今日」会同时改年月和选中日期，回调清掉它会让单日视图退回整月。

## 时区与夏令时

记录只存绝对时间戳（`startTime`，UTC 毫秒），不存记录发生时的时区；所有按本地日期 / 时段分桶的统计都用**当前**时区重算。

- 改变时区会让同一个 `startTime` 落到相邻日期或不同时段，影响日历热力图（`getPomodoroCalendarData`）、今日 / 本周 / 本月（`getPomodoroAgg`）、时段直方图（`getTimeOfDayHistogram`）和历史页的日视图。这是「按本地时间展示」的必然结果，不是代码缺陷；要还原记录当时的本地日期，得额外存下 offset。
- 夏令时：`getDateFromTimestamp`（`src/utils/aggPomodoro.ts`）用当前 `getTimezoneOffset()` 加固定 `DAY_MS` 做日期分桶，假设每天 24 小时；`getPomodoroAgg` 的 `days * DAY_MS`、`History` 的 `weekStart`、`GridCalendar` 的格子递推同理。切换日（23 或 25 小时）附近会偏一小时，记录可能归到前一天或后一天。
- 这带来一处不一致：历史页日视图用 `new Date(y, m-1, d)` 构造边界，精确；热力图与统计用固定 24h。DST 切换日，日视图可能包含某条记录，热力图却把它画在相邻一天。
- 要精确分桶，就把 `DAY_MS` 递推换成 `new Date(y, m, d ± n)`；代价是热聚合循环里每条记录一次 Date 分配，先量再改。

## 时长归一化

会话确认时 `normalizeAppHours`（`src/shared/normalizeAppHours.ts`）把 `apps` 和 `stayTimeInSecond` 按最终 `spentTimeInHour`（含延长）等比缩放。

**`Σapps === spentTimeInHour` 是一条不变量**，不要退回「应用记墙钟、总时长写名义值」：那样每结束一个番茄都会让 History 的树图比总时长徽章多 0.5–1 s，一万个番茄就是一小时以上。

效率打分在 `src/shared/efficiency/efficiency.ts`；历史聚合在 `src/utils/aggPomodoro.ts` 和 `src/shared/dataMerger`。

## 存量数据的应用时长校准

`src/main/db/sessionHours.ts`：

- 扫描用 `json_each` 在 SQLite 里求每条会话的 `apps` 合计，主线程只拿到 `{_id, startTime, spentTimeInHour, appHours}` 四个标量（用 `findFieldsSync` 读 `apps` 会把全库的标题明细都解析一遍）。
- 扫描和写回都按批分页，每批之间 `await` 一次让出事件循环：所有 SQLite 调用都是同步的，整表一次扫完会把 Electron 主进程占满，窗口在扫描期间停止重绘——表现就是「点一下先卡住、转圈等活儿干完了才出现」。批量大小见 `SCAN_BATCH` / `WRITE_BATCH`（3.2k 条会话的实测依据）。
- 修复时主进程重新扫描，**不接受渲染层传来的 id 列表**——那边拿到的只是快照。
- 三组默认策略：`over`（应用多于总时长）默认勾选，`under`（少于）默认不勾（可能是手工补录），`missing`（没有应用明细）只展示不可修。
- 校准弹窗始终列出 `over` / `under` / `missing` 三组，0 计数的组只显示标题（不带说明与勾选）；`over` 与 `under` 均为 0 时在清单顶部显示结论：三组全 0 用「所有番茄的应用时长都已经对得上」，只有 `missing` 时说明应用时长均已对得上、另有若干番茄没有应用明细。
- 行文案与信息层级向数据检查弹窗看齐：标题行是 `(番茄 id: 123) 2026-01-02 10:00`，次要行是 `总时长 … · 应用 … · 多出/缺少/未归属 …`；每类只预览前 10 条，超出时在该类末尾显示纯文本 `另有 N 条，更多数据见日志`（英文对应）。主按钮只写「校准 / Calibrate」，选中数量留在页脚左侧；确认弹窗按钮是「确认校准 / Calibrate」。点击确认后确认弹窗的按钮不转圈，改为静态「校准中… / Calibrating…」并置灰，确认弹窗的取消按钮也置灰、遮罩与 Esc 锁死，结束或失败后确认弹窗关闭；主弹窗主按钮保持原样，靠确认弹窗遮罩挡住点击。
- 扫描日志（`app-hours scan appHoursOver=… appHoursUnder=… appHoursMissing=…` + 三类明细）与导入日志共用 `src/shared/dataLog.ts` 的三类分组构建：字段 `appHoursOver` / `appHoursUnder` / `appHoursMissing`，明细 `session=… start=… spent=… appHours=… delta=… state=over|under|missing`，`over` / `under` 按差值绝对值降序、`missing` 按开始时间降序，每类各自最多 500 条。
- 扫描日志只在两个入口写：设置页「校准应用时长」按钮打开弹窗时一次；设置页「检查并修复数据」按钮打开时作为数据检查扫描块之后的第二块写一次。导入结果弹窗链路、数据检查「去校准」进入、修复/恢复后的自动重扫都不写扫描日志；扫描失败不写 `data.log`（错误走 `app.log`）。
- 校准完成汇总行 `app-hours calibration repaired=… skipped=… over=… under=…` 始终写入（包括重扫后 0 条可改），不逐条列被改会话。
- 写回只改 `apps` / `stay_time_in_second` / `doc` 三列，所以会话总时长、日历和看板统计不受影响。每批一个事务，中途失败只留下还没处理的会话，重跑即可（归一化是幂等的）。

## 卡片归属：一番茄一卡

结束遮罩（`SessionEndingMask`）在 `focusedList` 只有一张卡时自动选它，多张时让用户选一张或选「不挂卡」，然后 `Timer.onSessionConfirmed` 把单个 `cardId` 交给 `timerFinished` → `recordFinishedSession`，只有那张卡的 `actual` 增加。

遮罩用 portal 挂到 `Application` 的 `SESSION_MASK_LAYER_ID` 层，不随当前页面隐藏：它必须盖住整个窗口，而页面 pane 在非激活时是 `display: none`。因此「会话结束回到番茄钟页」只是偏好（`returnToTimerOnSessionEnd`，默认开），不再是为了让遮罩可见——那次强制切页会打断正在编辑的看板/卡片和进行中的拖拽。

全窗口浮层的顺序集中在 `src/renderer/components/layers.ts`（`LAYER`，带顺序断言 `layers.test.ts`）：新增一层先在那里定位，不要在组件里就地写数字。

**遮罩里的下拉菜单必须挂到遮罩自己身上。** 遮罩在 `LAYER.sessionMask`（1100），而 antd 默认把 Select 菜单放进共享 popup 层（`LAYER.popup`，1050）；遮罩搬到应用级层后两者同处 `Content` 的堆叠上下文，菜单会画在遮罩下面。遮罩里的两个 Select（看板、卡片）都把 `getPopupContainer` 指回遮罩，菜单因此落在遮罩自己的层里，随遮罩一起显示、一起隐藏，不需要再抬高任何共享层级。

**不要退回「挂到 `focusedList` 的每一张卡」**：那会让卡片时长按列表卡片数放大，而 `dataMerger` 的 `setBoardInfo` 按卡片重算看板时长，导出再导入后 `spentHours` 会变成实际的 N 倍。

事后改归属（改看板 / 挂卡 / 删除）统一走主进程的 `applySessionEdits` 单事务，校验与看板汇总迁移见 `kanban-data.md`。它的返回值必须 `dispatch(applySessionEditsResult)` 写回 store——只写库不更新 `kanban.cards` / `kanban.boards`，界面要等重启才看到新的卡片归属。

## 自动衔接下一场会话

`autoStartWork` / `autoStartBreak`（设置页「计时器 → 自动」）让 `onDone` 跳过结束遮罩：结束的会话仍走 `onMaskClick` → `onSessionConfirmed` 落库（专注会话没有手动选卡，按 `defaultCardId` 挂到当前看板的第一张进行中卡片），随后 `nextSessionStarter` 调用 `onStart(undefined, true)` 开始下一场。

- `acknowledged = true` 跳过「没有看板 / 没有进行中卡片」的确认框。迷你条和托盘里没有人能点它，弹出来就等于卡死。
- 确认走 `onSessionConfirmed.flush()`，不等 50ms debounce：托盘里的页面隐藏超过五分钟后，DOM timer 被 Chromium 节流到每分钟一次，休息会被推迟最多一分钟。
- 提示音只响第一声。第二声（60 秒后）用 `sessionEnding` 当开关，此时下一场已经在跑，那次回调本来就不该再响。
- 四种窗口模式共用这一条路径（`onDone` 与档位无关），mini / compact / tray 不需要各写一份。自动衔接**不主动动窗口**：普通 / 紧凑窗口不抢焦点（否则每场结束任务栏按钮都会闪一次），托盘也不拉回；只有 `openWindowOnSessionEnd` 打开时才按原档位恢复。

## 提示音与桌面通知

会话自然结束时（`Timer.onDone`，`shouldRemind` 为真）响两次提示音——立即一次、60 秒后再一次——并按 `desktopNotification` 决定是否发系统通知；手动点 Finish 结束的会话两者都不做。自动衔接打开时只响第一声（见上）。

三种会话各有音源（`workSoundPath` / `shortBreakSoundPath` / `longBreakSoundPath`）和独立开关（`*SoundEnabled`）；路径为 `undefined` = 内置 `src/res/ding.mp3`。「恢复」只清空路径，不删用户的文件。

**长休判定**与 `getDuration` / `startTimer` 一致：休息结束且 `iBreak % 4 === 0`。

**音源和音量必须在 `remindUserTimeout` 被调用的那一刻快照**，60 秒后的回调里 `isFocusing` / `iBreak` 已经指向下一场会话。

### 文件如何播放

自定义文件不拷贝，只存绝对路径，经 `sound://local?path=...` 播放：`init.ts` 用 `protocol.handle` + `net.fetch(pathToFileURL(...))`（privileges 带 `stream`，媒体栈需要 Range 请求）。

**CSP 的 `media-src` 必须含 `sound:`**，少写这一项文件会被静默拦掉。

加载失败（文件被删、Chromium 不支持该格式）回退内置铃声并 toast 一次。`src/renderer/sound.ts` 是拼 URL 和播放的唯一入口，设置页的「测试」也走它。

音量用 `PreviewSlider`（松手提交）：Timer 页映射整个 store，拖动时每帧写 store 会让进度环和番茄墙整页重渲染。详见 `settings.md`。

## 打开文件对话框

所有「打开文件」对话框都走 `src/main/fileDialog.ts` 的 `showOpenFileDialog(options, kind)`。

每种用途（`sound` / `wallpaper` / `import`）记住自己的目录，作为下次的 `defaultPath`。三个目录存在 settings 文档的 `fileDialogDirs` 里（不是 `Setting`，渲染层不读）；取消不覆盖，目录不存在时退回系统默认。

**不要合并成一份记忆**：音频、图片和备份通常不在同一个文件夹，共享会让第二个对话框落到上一个用途的目录。

新增选择文件的功能不要直接调 `dialog.showOpenDialog`（导出用的 `showSaveDialog` 仍直接调用，它自己给 `defaultPath` 传文件名）。

## CPU 密集任务

`src/main/worker/fork.ts` 懒加载 fork `worker.js` 做 History 聚合（为词云分词每一个窗口标题）。

- 空闲 60 秒后关掉子进程。
- 窗口**关闭到托盘**时由 `init.ts` 的 `applyTrayState` 调 `releaseWorkerNow` 立即释放（有请求在途就等它落地）。普通最小化不触发——那和正常窗口行为一致，子进程仍走 60 秒空闲退出。
- `releaseWorkerNow` 只有那一个调用点；页面卸载和子进程释放必须共用同一个托盘判据，不要再各自挂窗口事件。详见 `window-modes.md`。
- worker 出故障时 `src/main/db/ipc.ts` 回退到进程内聚合。

渲染层剩下的那个 web worker（`src/renderer/workers`）是分词器；`DBWorker` 只是 IPC 代理上的一层薄封装。

## 开发期时间缩放

`src/config.ts` 在非生产环境按 `DEBUG_TIME_SCALE`（120）压缩计时器：写入走 `scaleMs`，读取再展开回名义值，统计数据保持名义值。

**任何新的计时/会话代码都必须经过这些工具函数**，否则开发时钟、进度环和历史总计会互相矛盾。
