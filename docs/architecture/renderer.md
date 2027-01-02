# 渲染层：状态、页面与渲染性能

> 页面卸载的四档规则在 `window-modes.md`，看板在 `kanban.md`，滑块在 `settings.md`。改动 Redux 结构、页面切换、主题、悬停提示、可访问性、样式或窗口渲染性能前先读这里。

## Redux 结构

`src/renderer/store/index.ts` 是朴素 Redux + thunk；`src/renderer/reducers/index.ts` 合并 `timer`、`history`、`kanban`、`story`。

每个功能目录（`components/Timer`、`History`、`Kanban`、`UserGuide`）自己持有 `action.ts` + reducer + 测试——按这个模式来，**不要加横切的 slice**。

## 看板快照必须一次替换

`kanban.boards` / `lists` / `cards` 互相用 id 引用，所以整棵树重读时必须一次替换。

`applyKanbanSnapshot`（`components/Kanban/snapshot.ts`）让三个 reducer 响应同一个 action，`readKanbanSnapshot` 负责读库；导入、「删除所有数据」和看板首次加载都走它。

分成三次 dispatch 会留下「新 lists + 旧 boards」（删库时 lists 先空、boards 后空）这类中间态，任何沿 `board.lists → lists[id].cards` 走的组件都会在那一帧读到 `undefined`。

导入与「删除所有数据」成功后的 `reloadDataStore`（`src/renderer/dataReload.ts`）在快照之外还要清掉失效的 `chosenBoardId`、bump `sessionReloadToken` 并 `setExpiringKey`，让 Timer 的今日列表与历史页一起重读。不要退回「重启应用才看到新数据」。

## 页面清单

`src/renderer/components/appTabs.ts` 是页面的唯一事实来源；标签栏、Ctrl+Tab 处理和紧凑模式切换全部从 `APP_TABS` / `planTabChange` 推导。

不要加一份并行的标签列表。

## 标题栏拖动

标题栏保留 `-webkit-app-region: drag`，这样普通窗口能拿到原生移动和 Aero Snap，但 Chromium 在滚动容器滚动后会把那块区域裁掉（被裁掉的条带跟着滚动容器的宽度走）。

因此任何仍能到达渲染层的标题栏按下事件都必须同时启动 `windowDrag`，否则滚动之后窗口就拖不动了——见 `src/renderer/components/AppTitleBar/dragRegion.ts` 和 `src/main/ipc/windowDrag.ts`。

## 标题栏更新 chip

`UpdateChip` 放在 `AppTitleBar` 的 `tabBarExtraContent` 里、`WindowControls` 之前。mini 档的 `tabBarExtraContent` 是 `null`，所以 chip 不渲染；不要改成用 CSS 隐藏。它是更新状态唯一的常驻入口：没有下载卡片，也没有“关闭 chip”的语义。

四态（normal 带文字，compact 只显示图标）：

| 状态   | 内容                                 | 行为                                     |
| ------ | ------------------------------------ | ---------------------------------------- |
| 可用   | `☁ 更新` / `☁`                       | 按钮，打开更新说明                       |
| 下载中 | `○ 42% · 2.1 MB/s` / `○`             | 状态，不可点；Hint 里有数据量/ETA/版本   |
| 已下载 | `✓ 重启更新` / `✓`                   | 按钮，打开安装确认                       |
| 失败   | `! 重试` / `!`                       | 按钮，下载重试；安装失败也先打开安装确认 |

- 自动下载（默认开启）会让 chip 在说明弹窗出现后立刻进入「下载中」；说明弹窗跨 `available → downloading → downloaded` 保持打开，关闭只收起。自动下载时弹窗没有「下载」按钮。手动下载时点击弹窗的「下载」在开始下载的同时关闭弹窗，进度留给标题栏 chip。`dialogOpen` 是 store 里所有非 idle 状态共有的字段，不要放回 `available` 分支。

- 已下载和安装失败的重试都先弹 `feedback.confirm`（warning），提醒重启会中断专注、未确认的番茄不保存；确认后才 `installUpdate()`，取消则停在原状态。确认框的打开状态是 store 的 `confirmOpen`，不要再加第二个“正在安装”弹窗。
- 22px 高、999 圆角、淡主色底；normal 字号 11.5px，内边距 `0 8px`、gap 4px；compact 是 28×22 短胶囊（内边距与 gap 归零、内容居中）——紧凑标题栏宽 370px，页签与窗口控制按钮已占 256px，带文字的 chip 会把可拖动空白压到几乎为零。下载中是药丸状态，不用按钮的 hover 反色，但保留 `pointer-events` 以便 Hint。
- 下载中的进度环是 12–14px 的 SVG，track 用 `--pl-border`、进度用 `--pl-primary`；小面积可以用 `color-mix()` 调淡主色底，满窗口平面不行。
- 可用态用 `cloud-download` 图标；`up` 是看板排序按钮的图标，不要复用。
- 下载中只放百分比 + 速度；数据量、ETA、版本进 `Hint`。四态 `Hint` 都是 `kind="live"`（悬停立即显示），不要退回 `static`：紧凑模式只有图标，提示是状态的唯一说明；普通模式的提示内容也随版本、进度和错误变化。
- 格式化规则：百分比 `Math.floor`；速度 ≥ 1 MB/s 写 `x.x MB/s`，否则 `max(1, round(KB/s)) KB/s`，0 显示 `—`；数据量不足 1 MB 用 KB；ETA 取整到秒、未知显示 `—`；`total` 未知时 chip 写「下载中 · 速度」，不显示百分比。
- `progress.total` 是**本次实际要下载的字节数**：electron-updater 默认走差分下载，只取变化的块，所以它远小于可用态 Hint 里的 `info.size`（完整安装包）。不知道总量、或 `total < info.size` 时，Hint 给 `x/y MB` 加「本次更新包」前缀；只有确认是完整安装包（`info.size` 已发布且 `total >= info.size`，也覆盖差分失败后的回退）才保留裸 `x/y MB`。两个数字并排比较会被当成下漏了。
- 下载中是 `role="status"` + `aria-live="off"`：可见文本只在 normal 渲染，compact 只有进度环；`aria-label` 在两种模式下都给出「版本 + 进度」。`aria-live="off"` 让每秒变化的进度不自动播报，不要改成 live。可用/已下载/失败是真实 `<button>`，`aria-label` 含版本和动作。
- 阶段变化靠一个视觉隐藏的 `role="status"` 播报（主要给「更新已下载」）；下载本身不逐百分比播报，否则读屏会被每秒刷屏。
- 下载中 normal 宽度随文字自适应，左右 `padding` 各 8px，所有文案完整显示（含 `Downloading · 2.1 MB/s`），`tabular-nums` 只减少数字变化的抖动；代价是百分比/速度位数变化时 chip 左边缘会伸缩，不要改回固定宽度。compact 是 28px 短胶囊图标态，没有数字宽度变化。进度环不挂 transition；状态最多约 1Hz 更新一次（见 `process-ipc.md`）。100% 到完成事件之间显示“正在完成…”，compact 下写在 `aria-label` 与 Hint 里。

**开发预览**：`src/renderer/updatePreview.ts` 在 `NODE_ENV === 'development'` 时把 `__plUpdatePreview` 挂到 `window`。`available()` 走 `components/updateFlow.ts` 的 `handleUpdateAvailable`——和主进程事件同一个函数：缓存说明、每版首次弹窗、按当前自动下载设置开始模拟下载；`pending()` 只停在可用态（改 chip 布局用），`download()` 默认模拟差分包，`download({ full: true })` 模拟完整安装包，`progress(percent, speed, total)` 手动指定本次下载总量。还能驱动下载失败、安装失败、写入更新说明缓存、发系统通知外观。下载与安装命令走 `components/updateCommands.ts` 的拦截器，预览接管后不会打到主进程（未打包构建没有 feed，真实 `downloadUpdate` 只会把预览状态换成一条真实错误）；安装确认在开发环境不会重启，停在 `installing`，用 `reset()` 回来。生产构建不挂，也不注册拦截器。真实更新链路需要打包与 release，开发时看不到 chip，这个钩子是唯一的视觉验证方式，改 chip 后先用它看各档位。

## 标签栏文字与焦点环

标题栏里的页名是界面文字，不是正文：`TitleBar` 对 `.ant-tabs-nav` 关了 `user-select`，按住拖动不会选中页名。

整页 tabpanel 也不画 antd 的焦点环（`AppTitleBar.tsx` 里的 `&& .ant-tabs-content:focus-visible { outline: none }`），并且它不占 Tab 顺序：rc-tabs 默认给当前面板 `tabIndex=0`，`AppTitleBar` 在每次切页后把 `role="tabpanel"` 的 `tabIndex` 改回 `-1`，所以顺序 Tab 不会停在这个不可操作的盒子上；点页面空白仍会聚焦它，此时 `:focus-visible` 不匹配。面板本身不可操作、也不滚动（滚动都在各页面自己的容器里），环只指向一个非控件；页面内部的可聚焦元素照旧由 `GlobalStyle` 画环，所以这是「焦点必须可见」的唯一例外，不要再给这里补回 outline。

标题栏的页签、窗口控制按钮和更新 chip 也必须显示焦点环：antd 页签的默认 outline 画在按钮外侧，会被 `.ant-tabs-nav-wrap` 的 `overflow: hidden` 裁掉，所以 `TitleBar` 改成内缩 2px 画在 `.ant-tabs-tab-btn` 上；原生 `<button>`（窗口控制、更新 chip）挂 `data-pressable` 走 `GlobalStyle` 的统一焦点环，窗口控制再把 `outline-offset` 改成 `-2px`，避免贴着窗口边缘被 `Main` 裁掉。

## 共享组件库

`src/components/**` 是共享的可视化/小部件库（`Visualization/*`、`common/*`），渲染层用相对路径引用它——它不是渲染层自己的组件树。

### 条形图的尺寸测量

`Bar`（`src/components/Visualization/Bar`）的层数由自身高度决定，必须用 `ResizeObserver` 测量，并且**忽略 0 高度**。

页签隐藏或布局未完成时挂载会读到 0，`maxItemInCol` 变成 1，每个列表只剩一块 60% 高的色块；`<svg>` 没有原生 `resize` 事件，旧实现无法自愈，只能重启应用。读到 0 时保留上一次的好值，等真实尺寸。测试环境里也恒为 0（happy-dom 的 SVG 布局值由 `test/happy-dom-compat.js` 的垫片对齐为零，见 ADR 0002），此时从 `height` prop 推出来的层数才是对的。

### 看板配色

`src/components/Visualization/boardColors.ts` 是「看板名 → 颜色」的唯一来源：按 `boards` 的 `createdTime` 升序（名字破平手）依次取 `tokens.treemapColors` 的槽位，新增看板只追加到队尾，所以屏幕上的颜色不会因为某个看板涨了时长就挪位。

`TimeTreemap` 的看板面板和 `BoardTimeline` 都从这里取色。不要退回用 `levels.color` 按 data 顺序上色：同一个看板换个排名就会换颜色，还会和旁边引用它的图对不上。没有传 `boards` 时树图仍走 `levels` 兜底。

看板界面与统计图共用槽位分配规则（按 `createdTime` 占位，手选色仍占槽），但颜色改写分成两套：统计图用 `createBoardColorOf` / `adaptBoardColor(color, tokens)`（以 `tokens.text` 4.5:1 与 `tokens.bgElevated` 1.5:1 为准，派生槽位原样）；看板标识（总览卡片、表格、页头、选择器、计时侧栏、编辑器预览与列表柱状图）用 `createBoardMarkColorOf(boards, tokens, surface)` / `adaptBoardMarkColor(color, surface)`，把源色（手选色或派生槽位色）与标识实际所在表面的对比度夹在 3:1 ~ 7:1。各界面传自己的表面：卡片/编辑器/`BoardPicker` 未选中项 `bgElevated`，`BoardPicker` 选中项 `accent`，表格与页头 `bg`，计时侧栏 `bgSunken`。图标与色条直接用有效颜色；色条/淡底/边框只由 `boardMarkSurfaceStyle` 提供给总览卡片和 `BoardPicker`。设置 `chartUsesBoardColors` 关闭时，两个图表传 `useManualBoardColors={false}`（对应 `createBoardColorOf` 的 `useManualColors: false`），只用派生色板；看板界面自己的颜色不受开关影响。

卡片标识走同一套有效颜色与样式规则（`Kanban/cardMark.ts` 的 `resolveCardMark` / `resolveCardMarkColor`）：源色优先级为手选色 > 图标 `defaultColor` > 固定兜底 `#0079bf`，经 `adaptBoardMarkColor` 按表面解析到 3:1 ~ 7:1，并复用 `resolveBoardMarkVisual` / `boardMarkSurfaceStyle` 的视觉常量；卡片不使用看板的派生槽位色，也不受 `chartUsesBoardColors` 影响。卡片正面、编辑器预览与 `CardPicker` 未选中项用 `bgElevated`，选中项用 `accent`。详见 `kanban.md`「卡片标识」。

### 当日时间轴

`BoardTimeline`（同目录）是历史页与计时页「今日统计」共用的 24 小时时间轴，横轴固定 0–24，用百分比定位、自己量宽度，标签步长按实测宽度取 2h 或 3h（最窄按 670px 设计）。

它有两种模式，和下面的图保持同一个范围：**选中日期**时每个番茄一块（`<button data-pressable>`，点击走 `chooseRecord`，与番茄圆点同一个入口）；**未选日期**时画筛选范围的时段分布——`aggHistory` 返回的 `timeOfDay` 是每 30 分钟一个桶的专注小时数，按阶梯面积画（`histogramAreaPath`），不要退回按番茄个数统计：25+5 的节奏会让它每半小时出现一次尖峰。

两种模式共用同一个盒子，且没有数据时只留 `aria-hidden` 的空盒子，所以选日期、加载、切到空日都不会移动下面的图——历史页无条件挂载它。

数据出现时绘图区从轴上长出来（`transform: scaleY(0)→none`，150ms，原点在底边）：轴、刻度、时间标签是参照系，瞬间就位，动的是块和面积。这和番茄圆点行的展开同一个办法——只改 transform，不改布局，所以盒子高度不变、下面的图不跳。收起是瞬时的（隐藏态不带 transition），因为切换日期时记录会先被清空，让收起跟着那段加载一起发生，比让它慢慢卷起来更干净。空态仍然挂载着这个图层（只是没有可见内容），否则下一状态会从 `scaleY(1)` 直接出现，没有过渡可播。

块右边缘是 `startTime + spentTimeInHour`（名义专注时长），不是墙钟跨度——会话记录里没有结束时间，暂停过的番茄会显得比实际占用短。这与树图、圆点旁的小时数同一口径，改口径要三处一起改。

跨午夜的番茄只在**绘制**时裁到 24:00：`segment.endHour` 保留真实值（可大于 24），提示里的结束时刻与时长按它算并折算成次日（`23:50–00:15 · 25 分钟`，`formatClock` 负责 24.25 → `00:15`）。先裁再算会把跨午夜那段说成「10 分钟」。

命中区跟语义走，两种模式不同：日期模式的按钮**就是色块本身**（只在纵向上下各留 5px 方便点中），两个番茄之间的空档不响应悬停和点击；范围模式的每个非空半小时是**整列**可命中（从轴到绘图区顶部），因为柱子表达的是一个时间类别的数值，类别带本来就是整列。

轴、刻度、箭头与当前时刻线都画在绘图区之上，所以一律 `pointer-events: none`——否则 1px 宽的刻度会吞掉指针正下方那个色块或桶列该有的悬停，扫过整点时时提示会闪一下。

## 悬停提示

所有悬停提示走 `src/components/common/Hint`。应用里没有单独使用的 antd `Tooltip`，也没有把提示写在 SVG `<title>` 或 HTML `title` 上——原生 `title` 要等约一秒，样式也由系统决定。仍然保留的 `title` 属性都是对话框、`Statistic`、notification 的标题，不是提示。

### 两类提示

`kind` 决定打开时机，默认 `static`：

| kind     | 何时出现                                | 用在哪                                                                   |
| -------- | --------------------------------------- | ------------------------------------------------------------------------ |
| `static` | 指针停留 `HINT_STATIC_DELAY_MS`（0.4s） | 按钮动作的说明：开始、停止、添加、设置                                   |
| `live`   | 指针进入的那一帧                        | 跟着数据变的标签：卡片标题、看板名、番茄的时间与效率、计数、迷你窗计时盘 |

判断标准只有一条：**这段文字下次悬停时会不会变，而且变过之后屏幕上有没有别的线索。** 不变就是 `static`——看一次就记住，指针扫过一排图标时立刻弹出一串标签只是噪音；会变又没有别的线索就必须 `live`，否则用户要多等 0.4s 才能读到已经变过的内容。迷你窗计时盘的盘面颜色只能区分专注、休息、暂停，标签里的今日番茄数没有别的线索。

### 为什么不用 antd 的延迟

antd 的 `mouseEnterDelay` 也能做延迟，但 `Hint` 把它关掉了（`trigger={[]}`）：延迟为 0 时它仍要经过一次 `setTimeout`，再挂载 portal、测量定位，比在同一个事件里 `setState` 晚一到两帧；而 `live` 的手感基准是树图和日历那种「指针一进就出来」。所以 `Hint` 自己监听 `mouseenter` / `mouseleave`，延迟、提前移出时取消、卸载清理都在内部，`live` 直接跳过定时器。

### 窗口失焦或隐藏

窗口失焦（`window` 的 `blur`）或文档进入 `hidden` 时，标题栏按钮的悬停高亮立即清掉，所有 `Hint` 关闭并取消待打开的定时器；两处共用 `src/components/common/useWindowInactive.ts`。点击最小化 / 关闭后指针仍停在标题栏按钮上，窗口消失时 Chromium 不会补发 `mouseleave`，`:hover` 和 `Hint` 的悬停状态都会残留到恢复后，直到指针重新进入窗口才被悬停链更新清掉。因此标题栏控制按钮用 JS 状态和 `.is-hovered` 类画悬停高亮，不写 CSS `:hover`。

窗口即将最小化 / 关闭时（标题栏按钮的 `minimize` / `maximize` 与 `requestClose`，含 `Alt+F4`）要在窗口还可见时调用 `announceWindowInactive()`：它用 `flushSync` 同步提交，等 `blur` / `visibilitychange` 到达或 React 异步提交时窗口已经在消失，系统为下次恢复保留的那一帧仍带着提示或高亮。

`Hint` 的 `Tooltip` 传空 `motionName` 跳过 rc-motion 动画，`open` 变 `false` 的同一提交里就加 `ant-tooltip-hidden`（`display: none`）。只把 CSS 动画压成 0s 不够：rc-motion 仍要等 `animationend`，窗口隐藏时离开过渡被挂起，恢复后 `animationend` 才到，提示会先残留再瞬间消失。

恢复窗口时 Chromium 不会给隐藏前指针所在的元素补发 `mouseenter`（悬停链还认为指针没离开过），所以标题栏按钮与 `Hint` 的触发器另外从 `mousemove` 重新同步：按钮在指针移动时恢复高亮，`Hint` 在未打开且没有待开定时器时按进入处理（`live` 立即打开，`static` 重新计时），不依赖「移开再移入」。

### 外观与层级

表面由 `GlobalStyle` 统一：背景 `--pl-bg-elevated`、文字 `--pl-text`、阴影 `--pl-shadow`，箭头跟随。`Hint` 的提示在 `Hint.tsx` 里用空 `motionName` 跳过动画；`GlobalStyle` 只把 Popover 的 `zoom-big` 动画时长压成 0。不要在调用点另写颜色或动画。

全窗口浮层的层级走 `layers.ts`：`LAYER.tooltip`（1070）是默认值，会话结束遮罩（1100）内的提示必须传 `zIndex={LAYER.sessionMaskTooltip}`（1110），否则会被遮罩盖住。`PomodoroNumView` 为此有一个 `hintZIndex`。

antd v6 会给 Modal 自动分配 `zIndexPopupBase + 100`，从另一个 Modal 里打开时再 +100。因此要压在桑基图（`fullscreenView`）和选择器（`picker`）下面的弹窗必须显式传 `zIndex={LAYER.modal}`——卡片编辑器和会话编辑器都这样做，未挂卡面板经 `SessionEditor` 继承；漏传时从卡片编辑器打开的会话弹窗会落在 1100，盖住桑基图。不需要 pin 的只有从不同屏弹出的对话框（移动卡片、插入链接、feedback 的确认）：它们不与图表或选择器共存。

### 不该加的提示

文字已经完整显示的元素不需要提示：图标旁就有页面名的标签栏（普通模式）、显示文件名的声音路径、名称就在按钮里的主题选择。提示只回答「这个图标是什么」，不重复屏幕上已有的文字。

迷你窗的看板名也不加提示，原因不是内容重复：整条迷你窗是窗口的拖拽区域（`-webkit-app-region: drag`），Chromium 不会给拖拽区域派发鼠标事件，提示收不到 `mouseenter`；把文字退出拖拽区又会让这个 200×90 的窗口失去主要拖动位置，而浮层本身在 90px 高的视口里也没有地方放。名字被截断时靠展开窗口查看。

日历格子的浮层是例外：它保留 `GridCalendar` 自己的共享气泡，因为 53 周 × 7 天逐个包 `Hint` 会多出 371 个组件实例；只把颜色、字号、圆角、阴影换成与 `Hint` 相同的变量。

### 可访问性

提示不提供可访问名称。只有图标或符号的触发元素必须自己带 `aria-label`，内容随状态变时（播放/暂停、显示/隐藏）要一起变。非 `<button>` 的可点击元素必须展开 `components/common/pressable.ts` 的 `pressable()`：它给出 `role`、`tabIndex` 与 Enter/Space 转发；浏览器只对真实 `<button>` 合成这两个键的 click，不展开的话键盘用户点不动。

复合控件按状态切换语义，不要一直挂按钮角色：`Search` 收起时整条是一个不可聚焦的 `div`，键盘用户只能靠 Ctrl+F；现在收起态挂 `pressable()` 与 `aria-label`，展开后立刻撤掉 `role` / `tabIndex` / 按键转发，否则按钮的 Enter/Space 处理会在输入框里 `preventDefault()`，空格打不出来。

输入控件的名称来自 `aria-label` 或关联的 `label`，`placeholder` 不算（输入后它就不见了）。不移动焦点的结果变化要让屏幕阅读器感知：空结果、加载完成用 `role="status"`，失败走 `alert`。

弹窗与全窗口浮层不要手写裸遮罩：`AppModal` 与 feedback 层已经带 dialog 语义、焦点管理和 Esc。新增交互至少手动用 Tab + Enter/Space 走一遍；测试按 role 与可访问名称查询（见 `docs/testing_standards.md`）。

焦点环由 `GlobalStyle` 统一提供（`data-pressable` 是它的挂点，`outline: 2px solid var(--pl-primary)`、`outline-offset: 2px`）；antd 按钮自带的 4px 浅色 outline 被 `GlobalStyle` 里同色同宽同偏移的规则覆盖，tabs 的页签环也改成同色同宽的内缩环。没有自身圆角的焦点控件通过零特异性的 `:where([data-pressable]:focus-visible)` 拿 4px 默认圆角，已有圆角的控件（胶囊、卡片、antd 按钮等）保持自己的圆角。不要在组件里写 `outline: none` 而不留替代：为了去掉原生边框而关掉它时，用 `:focus-visible` 或 `:focus-within` 给一个可见替代，且颜色走主题变量——主题切换后焦点必须仍然看得见。

已知限制：`disabled` 元素不派发鼠标事件，`Hint` 不会出现，而原生 `title` 会。未分配面板里的链接按钮属于这种情况；按钮本身有可见文字，可以接受。

## 主题

`src/renderer/theme`（tokens + `applyTheme`，CSS 自定义属性 `--pl-*`）通过 `ThemeController` 应用。

首次绘制的主题经 `additionalArguments` → `window.api.initialTheme` 跨进程边界传递，这样渲染层不会闪一下错误的主题；动启动主题时两侧都要同步改。同一份参数还带着启动时生效配色的 `splashBackground`，preload 用 `webFrame.insertCSS` 写入 `--pl-splash-bg`，让 `public/index.html` 的启动画面直接使用当前主题的 `bg`（`prefers-color-scheme` 下的 `#ffffff` / `#141414` 只是没有桥接时的兜底）。启动动画 `animlogo.gif` 自带不透明白底，浅色下用 `multiply` 融进主题底色，深色下用反相 + `screen`。

### 内置配色

`BUILTIN_THEMES` 提供五套浅色、五套深色配色；设置页的模式仍为三态（跟随系统 / 浅色 / 深色），下方「浅色主题」「深色主题」两栏分别选择对应 base 的配色：

| id | 名称 | base | 配色来源 |
| --- | --- | --- | --- |
| `light` | Radix Light | light | Radix Colors：Slate + Blue（primary 取 blue 11 保证对比度） |
| `dark` | Radix Dark | dark | Radix Colors：Slate + Indigo |
| `github-dark` | GitHub Dark | dark | GitHub Primer Soft Dark（dark_dimmed）：`#212830` 画布、`#262c36` 下沉、`#2a313c` 抬升 |
| `catppuccin-latte` | Catppuccin Latte | light | Catppuccin（MIT） |
| `rose-pine-dawn` | Rosé Pine Dawn | light | Rosé Pine（MIT） |
| `rose-pine-main` | Rosé Pine Main | dark | Rosé Pine（MIT） |
| `radix-pink-light` | Radix Pink Light | light | Radix Colors：Pink 表面/主色 + Mauve 文字（MIT） |
| `radix-pink-dark` | Radix Pink Dark | dark | Radix Colors：Pink 表面/主色 + Mauve 文字（MIT） |
| `everforest-light` | Everforest Light | light | Everforest（MIT） |
| `everforest-dark` | Everforest Dark | dark | Everforest（MIT） |

- 已移除的 `github-light` / `catppuccin-mocha` / `gruvbox-light` / `gruvbox-dark` 由 `normalizeThemeId` 分别回落到 `light` / `dark`。
- 浅色/深色两栏都是 5 个主题，`ThemeOptions` 的宽度要保证一行放得下 5 张卡（当前 640px + `minmax(118px, 1fr)`），不要在常规窗口宽度下折成两行。

- 浅色与深色栏的选择分别存 `lightThemeId` / `darkThemeId`；模式为「浅色 / 深色」时 `themeId` 是当前生效的那套，切模式取对应栏保存的值；「跟随系统」按系统明暗取对应栏。点选任一行里的主题会立即应用该主题并关闭「跟随系统」。
- 主题选项用等宽的迷你界面预览（`ThemePreviewMock`）：一格里同时画出 `bg`、`bgSunken`、`bgElevated`、`text/textSecondary`、`border`、`primary/onPrimary`、`accent`，不靠三块色条猜外观；名称直接用 `ThemeDefinition.name`（品牌原名），不走 i18n，避免中英混排。
- 卡片/面板描边走 `--pl-border`；各配色的 border 取色阶里较淡的一档（深色尤其不能用 step 6 / surface1 / highlight-med 这类高对比边），否则设置页整页卡片描边会发亮。
- 树图、桑基图、词云的 `treemapColors` 保持原样：所有浅色主题共用 `LIGHT_TREEMAP_COLORS`，深色主题共用 `DARK_TREEMAP_COLORS`。
- 深色主题的 pastel primary（GitHub Dark 的 blue、Rosé Pine Main 的 iris、Radix Pink Dark 的 pink、Everforest Dark 的 green）配 `onPrimary` 深色文字，经 antd 的 `colorTextLightSolid` 与 `--pl-on-primary` 生效；不要在没有 `onPrimary` 的地方给它们直接写白字。选中的列表/卡片行用 `--pl-on-accent`（各主题的 `onAccent`）而不是固定白色，否则浅色 accent 上会看不清。
- 设置页开关（`Setting/SettingSwitch`）跟随主题：打开态轨道用 `--pl-primary`、圆点用 `--pl-on-primary`；关闭态轨道是 `--pl-text` 与 `--pl-bg-elevated` 的 `color-mix` 中性色，不再写死平台灰变量。
- `applyTheme` 同时把当前 token 发布给 `useThemeTokens`（canvas/SVG/antd 用）：切换两个同 base 的主题时 `data-theme` 不变，不能只靠它判断更新。
- 计时页的快捷切换先看当前实际显示的 base（跟随系统时按系统明暗，否则按 `themeBaseOf(themeId)`）再取相反栏保存的偏好（`lightThemeId` / `darkThemeId`），不要只看 `themeId` 或回到固定的 Radix 两套。
- 主进程的 `nativeTheme.themeSource` 按 `themeBaseOf(themeId)` 决定，不能假设只有 id 为 `dark` 的才是深色主题；初始主题 IPC 同时带 `lightThemeId` / `darkThemeId`，避免首屏先画默认 Radix 再跳到保存的配色。

## 样式

样式一律用 styled-components，主题变量走上一节的 `theme/`；源码里没有独立的 CSS / SCSS 文件，也不要新增。

## 渲染性能：三条硬约束

整个应用默认禁用硬件加速（`src/main/main.ts`）。下面三条都是在 CPU 光栅化下量出来的，换硬件加速也不会好转。

### 占满窗口的平面必须保持纯 `background-color`

实时 resize 每帧都会重绘整个窗口，在那里用 `color-mix()`（把 `themeBackgroundOpacity` 折进颜色最直觉的写法）每次重绘要吃掉四个核里约 10 个点；纯色填充 + 元素自身的 `opacity` 是同样的算术。

在 1440×960 窗口上实测 45% → 33%，开不开硬件加速都一样。

见 `Application.tsx` 里的图层表。

### resize 期间去掉圆角与高亮圈

窗口裁剪容器（`Main`）上的圆角 1px 高亮圈会让每帧多一次全窗口合成 pass，所以渲染层在窗口 resize 期间把圆角和高亮圈都去掉（`WindowEventName.ResizingChanged`，由 `init.ts` 在 120 ms 空闲计时后发出）：软件渲染下，每个呈现帧 8.8 ms → 6.5 ms，3.33 Mpx 下 55 → 37 个 quad。

高亮圈画在 Content 之上的专用覆盖层 `WindowRing`（inset box-shadow，z-index 3）而不是真实 border：border 占布局空间，拖拽松手恢复时会把内容整体往内挤 1px；而画在 Main 本体上的 inset shadow 会被 `::before` / `::after` 背景色带盖住（Main 的这两个伪元素已被 3a4526c 的背景色带占用）。

没有这个处理，大窗口做不到每个鼠标事件呈现一帧，会明显跟不上光标——也就是关掉硬件加速时那个「拉大卡顿」的报告。

**触发器是 `resize` 事件而不是 `will-resize`**（后者只对用户手势触发，脚本无法验证），代价是程序性 resize 也会触发；一次性 resize 的两步边框变化没有人手拖动遮着，会被看成窗口跳一下（v1.4.0 没有这套机制、不跳）。

所以模式切换（`MinimizeWindow` / `CompactWindow`）和最大化按钮在 resize 前先调 `init.ts` 的 `suppressResizingNotification()`（300 ms 抑制窗），这几条路径上圆角全程不动。

因此只有用户拖动期间圆角是方的。没在 trace 里量过 `Display::DrawAndSwap` 之前，不要给那个元素加回真实圆角边框或换成占布局的画法，也不要让新的程序性 resize 路径漏掉抑制调用。

### 每秒都会变的属性上不要挂 `transition`

窗口是透明 frameless（`src/main/init.ts` 的 `transparent: true`），默认又关了硬件加速（`src/main/main.ts`），所以每一帧的混合与合成都在 CPU 上做完再交给桌面，成本与窗口像素数成正比。一个挂在每秒变化属性上的过渡，等于把「一次更新」放大成「十几帧 × 整窗面积」。

`PomodoroNumView` 的追逐高亮每秒切一次 `$active`，原来带 `opacity 0.15s` 过渡：1440×960 窗口下倒计时期间整机 CPU 9.2%（renderer 5.8 + gpu 2.3），同步把窗口拉到 360×480 只剩 1.7%；去掉 opacity 过渡（只留 `transform`，它移动的是已有位图）后大窗口回到 2.3%，与暂停时 0% 之间只剩每秒一次更新本身的成本。给该点加 `will-change: opacity` 提升合成层也有用（2.8%），但每颗点一个合成层，不划算。

新加动画前先问：这个属性是不是每秒（或更频繁）都会变？是的话不要过渡；确需柔和感，把时长压到几十毫秒以内，或者把它放进独立合成层。面积相关的开销在小窗口里看不出来，在普通窗口上却是一整个数量级。

## 进度档位：托盘扇形与主计时盘

两个盘都不画精确百分比，而是把进度吸附到固定的档位上。理由不同：托盘是像素不够，主盘是时间间隔太长。

### 托盘扇形

托盘图标是 16 逻辑 px 的正方形（`iconMaker.ts` 的 `TRAY_LOGICAL_SIZE`），扇形从圆心填充、中心又被两位数字盖住，所以**能看见的只有外圈那一条边**。半径 8px 时，一档转过的圆周位移是 `2π × 8 / 档数`——30 档约 1.68px，明显高于「看不出在转」的那一像素，也就能落在 12° 这种整角度上。取 30 而不是更细，是因为 25 分钟正好 50 秒一档、5 分钟正好 10 秒一档，档位边界不会切在一个显示秒的中间。更细的档位每次照样要光栅化画布、`toDataURL` 再走一次 IPC，而边缘位移不到一个像素。

因此 `Timer` 按 `trayProgressSteps` 分档重绘（`sessionState.ts`）：

- 档数上限 30，且每档至少 2 秒**墙钟**——后者按墙钟而不是名义时间算，因为它约束的是 IPC 频率（开发时钟把墙钟压缩 120 倍）。40 秒以下的会话因此由这个下限决定档数。
- 重绘条件是「显示的分钟变了」**或**「档位变了」。只留分钟条件的话，任何时长的会话都是 60 秒跳一次，只有每跳的幅度随时长变化——5 分钟休息一次跳 72°，25 分钟专注一次跳 14.4°，观感上「速度不随时长变化」。
- `paintedTrayMinutes` / `paintedTrayProgress` 记录上一次真正画出去的值，暂停/继续直接复用它重绘。不要改回 `state.percent`：它按主盘的档位提交，暂停时扇形会往回缩一点。

窗口收进托盘后 Chromium 会把 `setInterval` 节流到每分钟一次；比较「上一次画的值」而不是「上一个 tick」，漏 tick 只会少画一次，不会跳过一档。

### 主计时盘

普通窗的环直径 300px、紧凑窗 240px（`Timer.tsx` 的 `width`），环宽是容器直径的 8%（antd `strokeWidth` 默认值），环中线周长约 867px / 694px。按 `ringProgress` 固定 **60 档**（`sessionState.ts`）：

- 1/60 圈在普通窗上是 14.4px（紧凑 11.6px），任何时长都看得清；60 也是「1 分钟会话每秒走一档」所需的最粗档数。
- 固定档数的代价在长会话：25 分钟每 25 秒一档、90 分钟每 90 秒一档。这是有意的取舍——一场会话里环形只会收到 60 次新值，而 antd 的 `stroke-dashoffset` 过渡约 0.3s；若按会话时长动态取档（`min(300, max(60, floor(wallSeconds)))`），5 分钟会话会每秒换一次值，过渡几乎跑满全程。
- `state.percent` 存的就是吸附后的值，比较「吸附值是否变了」即可，不需要另一个记录字段。迷你窗的 18 段直接消费这个值（`(i / 18) * 100 < percentage`），于是它的点亮时刻落在档位网格上，而不是像以前那样卡在 2% 的网格中间、每段间隔在 4%~6% 之间摆动。
- 不要改回「精确百分比 + `> 2%` 节流」：那会让 25 分钟又变成 30 秒一跳，且 1 分钟会话的档距随实现浮动。

两条曲线都必须保证最后一档在会话结束时才到 100%（`snapToSteps` 的 `floor`），否则进度会在还剩一段时就看起来走完了。

`components/Kanban/ColorPalette.tsx` 是标签调色板与看板调色板共用的槽位圆点/取色面板：`slotForColor`、`ColorDots`、`getNestedPopupContainer` 都从这里导入。两处调色板的存储各自独立（`Setting.labelColors` / `Setting.boardColorPalette`），改动都只作为所属编辑器的草稿，点保存时才提交。
