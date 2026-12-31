# 看板：窗口化、拖拽与卡片渲染

> `AGENTS.md` 的「看板」区域详情。改动 `components/Kanban/**` 前先读这里；删除、隐藏、会话归属与数据修复在 `kanban-data.md`。改完回 `AGENTS.md` 核对硬约束。

## 为什么窗口化

真实数据下，一列 500 张卡时，拖拽开始（lift）约 1 秒，落位结束还会再卡 0.8–1.2 秒。

原因不在卡片样式或 Redux：

- `@hello-pangea/dnd` 在 `onBeforeDragStart → onDragStart` 之间，对**每个已注册的 `Draggable`** 调 `getBoundingClientRect` + `getComputedStyle`，500 个同步跑完；
- 落位动画结束时，`transitionend` 里的 `flushSync(dropAnimationFinishedAction)` 让这 500 个 `Draggable` 一起同步重渲染。

实测（同一台机器、同一看板）：

| 配置                       | 挂载 DOM | 注册的 Draggable | lift   |
| -------------------------- | -------- | ---------------- | ------ |
| 原始                       | 500      | 500              | 1020ms |
| 只裁剪注册（保留全部 DOM） | 500      | ~30              | 300ms  |
| 窗口化（40 张）            | 40       | 40               | ~50ms  |

关键结论：**lift 跟随 DOM 数量**。只减少注册数量不够，因为测量一个元素会强制整个滚动容器重新布局，500 张卡的布局成本躲不掉。所以必须减少同时挂载的 DOM。

所以窗口是**拖拽性能约束**，不是首屏优化——首个 DOM 提交早就不是瓶颈了。

不引入 `react-window` / `react-virtualized`；不使用 `Droppable mode="virtual"`（它要求 `renderClone` 且不能有 placeholder，对本项目的收益不足以抵消状态机风险，窗口冻结 + 标准模式已经稳定）；不改变数据层、`moveCard` / `moveList` 的索引语义。

## 窗口

`components/Kanban/List/List.tsx`：

```ts
WINDOW_SIZE = 40; // 一次至少挂 40 张
WINDOW_OVERSCAN = 800; // 视口上下各 800px
ESTIMATED_CARD_HEIGHT = 140; // 未测量卡片的兜底高度
```

- `offsets[i]` 是第 i 张卡的顶部像素位置，由高度累加得到。
- 起点 / 终点在 `offsets` 上二分查找 `scrollTop ± 800px`。
- `start` 至少保证 `start + WINDOW_SIZE <= total` 的窗口长度。
- 顶部 spacer 高 `offsets[start]`，底部 spacer 高 `totalHeight - offsets[end]`。

`Cards` 的 `onScroll` 更新 `scrollTop` / `viewportHeight`，只在窗口移动时重新渲染。滚动容器仍然是 `Cards`（`overflow-y: overlay`），不是外部容器。

## 高度测量与估算

每张卡在 `CardContainer` 上带 `data-card-id`。窗口渲染后：

```ts
height = element.getBoundingClientRect().height + 8; // 8px 是 CardContainer 的 margin-top
```

- 实测值存进 `heightsRef: Map<cardId, height>`；
- 阈值 0.5px，子像素差异不触发更新；
- 只有窗口或数据变化时测量（依赖 `[start, end, filteredCards]`），滚动不每帧测量；
- 从未渲染过的卡片用 `ESTIMATED_CARD_HEIGHT` 兜底。
- **容器没有布局高度时整段跳过**（页面在非激活 tab 后面、迷你窗口）。此时每张卡都量到 0，把 8px 边距当成测量值写进缓存会让 `offsets` 变短、窗口扩张到更多卡片、再量还是 0，这条链会撞上 React 的嵌套更新上限（`Maximum update depth exceeded`，#185），整页被错误边界替换。跳过不丢信息：缓存里留的是可见时测到的真实高度。
- 一次手势最多连锁 `MAX_MEASURE_PASSES`（8）次测量更新。正常一两轮收敛；上限只是保证病态布局不会把嵌套更新推到 React 的 50 次。

因此 `offsets` 是「实测 + 估算」混算。**没滚动过的区域是估算的**：滚进去时实测值替换估算，`offsets` 会修正一次，可能看到轻微跳动。这不是渲染错误，是可变高度虚拟化的固有代价。

### 估算与三态视图

看板右上角的 `CardView` 有三态（`Kanban.tsx` 的 `CARD_VIEW_OPTIONS`）：

| 视图      | 卡片高度       | 说明                                    |
| --------- | -------------- | --------------------------------------- |
| `title`   | 最矮、最稳定   | 只显示标题、时间、标签和 badges         |
| `preview` | 中等、有上限   | markdown 容器 `maxHeight: 250px`        |
| `full`    | 最高、差异最大 | markdown 不限高，长内容会把卡片拉得很长 |

长列表滚动时通常切到 `title` 或 `preview`，估算更准。调整 `ESTIMATED_CARD_HEIGHT` 要按实际常用的视图来，**不要拿 `full` 视图的平均高度当基准**，否则切到 `title` 后窗口会持续偏大、spacer 偏高。

## dnd 集成

- 窗口内每张卡都注册（`Card` 的 `inWindow`），因为窗口已经是「用户正在看的一段」。
- `alwaysDraggable` 给首尾卡片当哨兵：dnd 用「它认识的最后一张 draggable」推导「插到末尾」的 index。窗口包含首/尾时，index 是真实的 0 或 `length - 1`。
- **限制**：窗口停在列表中间时，首尾两张没有 DOM，哨兵不存在。此时 dnd 认为列表只有窗口这一段。要拖到远端，先把目标区域滚进窗口。

### 拖拽期间冻结窗口

`components/Kanban/dragActivity.ts`：

```ts
export const dragActivity = { dragging: false };
```

- `Board.tsx` 的 `onDragStart` / `onDragEnd` 设置它；
- `List.tsx` 的 `onWindowScroll` 在 `dragging` 时直接 return，窗口不移动。

原因：窗口移动会卸载窗口外的卡片；如果卸载的是正在拖的源卡片，dnd 会抛 `Cannot find draggable entry`。

用模块级可变对象而不是 React state/context，是因为 `setDragging(true)` 会让 500 个 `Card` 重渲染一次，本身就是几百毫秒的卡顿。

页面被切走（切标签、迷你窗口、托盘）会隐藏 `TabPane`，dnd 拿不到落点，`onDragEnd` 不会跑，它注入的 `pointer-events: none` 会一直留在卡片上——回来时卡片既拖不动，光标也退回默认箭头。`Kanban` 因此在 `currentTab` 离开看板而 `dragging` 仍为 true 时调用 `dragActivity.reset()` 并递增 `Board` 的 key，下一次进入看板时 `DragDropContext` 是新建的。

窗口化之后不再按视口给卡片禁用位移过渡。窗口只有 40 张，混用两种过渡长度会让同一批被挤开的卡片速度不一致：视口内的走 200ms，视口外的瞬移，跨边界时还会中途切换，表现成相邻两张卡一前一后、互相覆盖。

## 顶部 / 底部淡出

列表顶部和底部各有一条 `0.6rem` 的渐变遮罩，颜色是列表体背景 `--pl-bg-sunken`。

**这些位置约束都不是审美选择，换了会坏功能：**

- **不能用 `mask-image`**：它会在滚动容器上创建包含块，dnd 的 `position: fixed` 拖拽层改为相对 `Cards` 定位并被裁剪，表现是拖拽中的卡片掉到列表和看板面板下面。
- **遮罩不能放在 `Cards` 里**：滚动容器的绝对定位子元素会随内容滚走，滚动后遮罩不在顶部。
- 顶部遮罩放在不滚动的 `ListBody`（`position: relative`）里，`position: absolute; top: 0`，`z-index: 1`。它不占 `Cards` 的内容盒，dnd 的测量不受影响。
- 不能用 `sticky` 做顶部：`Cards` 的 `padding-top`（为空列表落位保留的 19.6px）会把 sticky 的 content box 起点推下，遮罩最上只能到 17.6px，在卡片上留下一条背景色带。
- 底部 `AfterPlaceHolder` 仍在 `Cards` 内：底部没有 padding 干扰，`position: sticky; bottom: -2px` 可以正确贴底。

## 内容分批

`inWindow` 只决定「是否注册给 dnd」，markdown 解析另走 `contentLimit`：

```ts
CONTENT_INITIAL = 8; // 首帧完整解析的卡片数
CONTENT_BATCH = 8; // 之后每帧追加
```

- 打开看板时首帧只解析 8 份 markdown，其余显示 `CardPreview`；
- 每帧 +8，40 张在 5 帧内补齐（约 80ms）；
- 列表或搜索切换时重置；
- 窗口滚动到新区域时不重置——那时 `contentLimit` 已经是 40，新卡片直接完整渲染。

两者不能合并成一个开关：合并后打开看板会一次解析 40 份 markdown，用户看到的就是一次明显顿挫。

## 卡片搜索

搜索框的两种模式共用 `search.ts` 的 `compileCardSearch`：

- 默认是字面量：查询里的正则元字符先 `escapeRegExp`，`(` 只找含左括号的卡片，`^` 只找含 `^` 的卡片。
- 点搜索框里的 `.*` 打开正则模式，查询按 `gimsu` 编译；编译失败时 `invalid: true`，列表为空、搜索框描边变红，并通过 `role="status"` 播报——不要退回「编译失败就当没过滤」，那会让人以为整块看板都匹配。

高亮不能用 `RegExp.prototype.exec` 手写循环：零长度匹配（`^`、`a*`）不会推进 `lastIndex`，循环永不结束，窗口卡死。`highlightMatches` 用 `matchAll`（规范会按码点推进）并跳过空匹配。

看板总览的搜索走 `filterBoardsByKeyword` 的 `includes`，不是这套编译逻辑，也没有 `.*` 开关。

## 卡片悬停高亮

悬停高亮是 React state（`Card.tsx` 的 `hovered` + `data-hover-lock`），**不要改回 `:hover`**。

### 为什么不能用 `:hover`

dnd 的落位动画期间卡片会在指针下方移动约 0.1s，浏览器会把 `:hover` 摘掉，而它只在鼠标移动时恢复，表现就是「松手后高亮消失、动一下鼠标才回来」。

拖拽中到落位结束一直挂着 `data-hover-lock`，`pointerleave` 在这段时间是空操作。

### 为什么是叠加色而不是阴影

高亮是叠加在卡片底色上的一层半透明色（`background-image: linear-gradient(var(--pl-card-hover), var(--pl-card-hover))`），**不要换回模糊阴影**：

- 整个应用禁用硬件加速（`src/main/main.ts` 的 `disableHardwareAcceleration`），18px 模糊在 CPU 光栅化下是这一列里最贵的一次绘制；
- 而且 `--pl-shadow` 是纯黑（暗 0.45 / 亮 0.15），在两套主题的卡片底色上都几乎看不见。

颜色只有一个旋钮 `--pl-card-hover`，定义在 `theme/globalStyle.ts` 的 `:root`（暗）和 `html[data-theme='light']`（亮）。用 `background-image` 叠而不是改 `background-color`，卡片底色才不会被透明色替换掉。

### 落位后的自检

跨列表落位后目标列表里的卡片是**新实例**，`pointerenter` 要等鼠标移动才会来：`Card` 在挂载后的 500 ms 内用 `dragActivity.pointer`（`Board` 的 passive pointermove 只负责记录坐标）加 `document.elementsFromPoint` 自检一次，命中就立即点亮。

用 `elementsFromPoint` 而不是 `elementFromPoint`，因为落位动画期间 dnd 的 fixed 卡片还压在指针上。

`pointerleave` 在整个拖拽期间被忽略，所以拖到列表外松手后卡片收不到新的 leave：`pointerup` 后 150 ms 用同一次坐标再校正一次，指针不在卡片上就关掉。

但 `pointerleave` 本身也不可靠：落位动画期间源卡片的 fixed 克隆压在指针上，浏览器不会把目标卡片放进 hover 链，短暂悬停后离开收不到 leave。所以亮着的卡片还会在 window 上监听 `pointermove`，用自己 `getBoundingClientRect()` 判断指针是否还在里面；只在 `hovered` 时挂载，最多一张卡。

侧栏预览卡片（`preview`）同样有悬停高亮，只是不可拖。

## 预览视图的渐隐带

预览视图正文上下各有一条 sticky 渐隐带（`style/Markdown`），各占 0.4rem 的**流内**高度。

卡片用 `--pl-card-fade-height` 在正文不溢出时把它压成 0：否则从 `full` 切到 `preview` 会凭空高约 13px。

渐隐的实色端用 `--pl-card-fade` 并跟随卡片实际底色：普通卡片未悬停用 `--pl-bg-elevated`、悬停用 `--pl-card-hover-solid`；淡色底卡片用自身的 tint 背景，悬停或拖拽 hover-lock 期间用 `cardTintHoverSolid` 按 `--pl-card-hover` 的同一透明度合成（透明度常量 `CARD_HOVER_WASH_ALPHA`）。否则提亮或染色后会在卡片上留下两条旧底色的色带。

溢出判定在 `Card.tsx` 的 effect 里读 `scrollHeight > clientHeight`，只在 `content` / `cardView` / `shouldRenderContent` 变化时重测。

## 标签胶囊的配色

三处标签共用一套配色：卡片正面的 `.card-label`、卡片编辑器里已选标签的胶囊、建议下拉里的胶囊。配色都在 `Card/labelPalette.ts` 里算，组件只把结果当内联 `style` 用。尺寸以卡片正面为准：字号 0.85em、行高 1.5、内边距 1px 0.6em、`max-width` 110px；编辑器胶囊只多了内嵌的 ×，三处的高度必须一致，不要各自定一套数值。

- 底色是标签色按 25% 叠在 `--pl-bg-elevated` 上（卡片、编辑器弹窗、下拉都是这个表面）。
- 文字取同一色相，朝黑（浅表面）或朝白（深表面）混到 4.5:1。
- 胶囊不画描边：1px 同色边在圆角上抗锯齿明显，边缘看上去发脏；轮廓交给底色本身。
- 混色方向取黑/白中对比度上限更高的一侧：浅色主题是浅底深字；深色主题是深底，文字多为原色、不够时向白提亮。用亮度阈值分方向会在中灰表面选错边（黑能到 4.5:1、白不能），所以按上限判断。色相两向都保持不变，标签仍然认得出是哪一个。
- `LabelPaletteProvider` 挂在 `Application` 上，用 `tokens.bgElevated` 建一张按颜色缓存的解析表，主题切换时重建；同一 Provider 还把 `surface` / `base` / `accent` 放进 `CardThemeContext`（`useCardTheme`），卡片与 `CardPicker` 从这里读取标识所需的表面色，不要在每张卡里调 `useThemeTokens`：那会为每张卡注册一个 `applyTheme` 订阅。计算只读传入的表面色，所以接入自定义主题时不需要另写分支（`useThemeTokens` 直接发布当前 token，同 base 换配色也会更新）。
- 悬停用 `brightness(0.94)` 变暗而不是变亮：胶囊现在是浅底深字，提亮会把刚算出的 4.5:1 又压回去。
- 不要退回「原色填充 + 白字」：白字在 `#f2d600` 上只有 1.5:1，在 `#51e898` 上 1.6:1，这正是这层要修的问题。

## 可编辑调色板

标签编辑器里的颜色圆点是一个全局调色板，不是固定的 `LABEL_COLORS`。

- 值存在 `Setting.labelColors`（`Timer/action.ts`），默认值来自 `createDefaultSettings()` 的 `normalizeLabelColors(undefined)`，落盘在 `settings` 表，跨看板共享。`LABEL_COLORS` 只是前 10 个槽的出厂默认，不要再让组件直接读它当色板。
- 固定 15 个槽：前 10 个是默认色，后 5 个初始为空（`null`）。空槽画成虚线圆环 + 加号，不是颜色，所以不参与选中态；点击直接打开取色面板，填充后变成普通圆点。上限就是 15，不追加槽位。
- 槽位身份是**位置**，不是颜色：两个槽可以同色，选中态和 React `key` 都按索引，不按 hex。`normalizeLabelColors()` 逐槽归一：前 10 个非法/缺失回落到同索引的出厂色，后 5 个非法/缺失保持 `null`；长度不足逐槽补齐（从头追加会让槽位整体错位），超长截断到 15。
- 标签仍然存 hex：改色位**不追溯**已有标签，也不改标签的存储模型。要改某张卡片上的标签颜色，打开它选另一个槽即可；保存时走既有的「同板同名标签颜色同步」（`CardEditor.tsx`）。
- 交互：点未选中的圆点 = 选该槽的颜色；点已选中的圆点 = 打开该槽的编辑面板。面板就是 antd `ColorPicker`（`format="hex"`、`disabledAlpha`、`disabledFormat`），按钮通过 `panelRender` 挂在同一块表面上：默认槽是「恢复默认」，新增槽是「清空颜色」。新增槽清空后回到空槽并关闭面板。`aria-pressed` 与随状态切换的 `aria-label` 表达选中态，Enter/Space 走 `pressable()`。
- 编辑面板必须挂在标签编辑 Popover 内部（复用 `getNestedPopupContainer`），否则点击面板会被外层 rc-trigger 判成 outside click，把整个标签编辑关掉。Esc 在面板包装层 `stopPropagation` 后关闭，并把焦点还给打开它的圆点。
- 当前选中槽被改色或清空时，待保存色由 effect 跟着变（`newSlot` / `editSlot` 的不变式），否则保存会写回旧 hex；选中槽被清空时槽位回到 `null`，不会再高亮。不要在 effect 里置 `colorTouched` / `editColorTouched`：启动加载和全局重置不是用户显式选色，误标会让建议标签的自动配色失效。
- 不要换回原生 `<input type="color">`：它只能唤起系统取色器，面板里还要再点一次才看到选色器，而用户要的是「打开面板就能选色 + 重置」。
- 拖动性能是上游实现决定的，**已实测并接受，不要再尝试优化**。`@rc-component/color-picker` 每个 `mousemove` 都重渲染整块面板，`updateOffset` 每次调两次 `getBoundingClientRect`，handle 用 `left/top` 定位，每次移动都要重绘色板。最小窗口实测：60Hz 拖动约 34%（renderer 9.5 + gpu 24.7），250Hz 约 49%；缩窗口、开硬件加速、生产构建都不改变。`3.2.2` 仍未缓存 rect 或合并事件。CSS 的 `contain` / `will-change` 只能影响 paint 面积，消除不了每个事件的 React 重渲染；真要降只能换成自建面板并把指针事件合并到 20-30fps。

## 编辑器打开时的焦点

卡片编辑器和看板编辑器都 `forceRender`：关闭时字段已经挂载，所以输入框的 `autoFocus` 只在首次挂载时生效，打开时不会触发。rc-dialog 也不会帮忙——打开的那次提交里 wrap 仍是 `display: none`（它在自己的 passive effect 里晚一帧才清除），当帧调用 `.focus()` 是空操作。两个编辑器因此都在面板可见后聚焦：先试一次，没拿到焦点就 `requestAnimationFrame` 重试，最多 8 帧。

- 新建卡片 → 标题输入框；编辑卡片 → 描述输入框（光标放在正文末尾）。描述在 Tabs 的 Edit 页里，上一次可能停在 Preview，而隐藏的 pane 接不了焦点，所以 `CardEditor` 用 `pendingFocusRef` 等 `showMarkdownPreview` 变回 false 后再开始聚焦。
- 看板编辑器（总览里的新建/编辑看板）→ 始终是名称输入框。

不要把这些改回输入框的 `autoFocus`：在 `forceRender` 下它对之后的每次打开都没有作用。

## 每次打开都是新的编辑会话

两个编辑器都 `forceRender`，关闭只是隐藏，字段和组件内部 state 会一直活到下一次打开。草稿和校验错误都属于一次编辑会话，不能在两次打开之间残留：

- `CardEditor` 在关闭时清掉 `title` 的 errors（`setFields`）。`setFieldsValue` 不会清：antd 只在种子值与当前值不同时才顺带丢掉旧 errors，所以「空标题报错 → 关闭 → 打开另一张空标题的卡/新建卡」会把红字带过去。清在关闭而不是打开，是为了不干扰打开时落在标题/描述上的焦点。
- 关闭时递增 `labelEditorSession`，它作为 `LabelEditor` 的 `key`：半截标签名、待选颜色和打开的编辑面板都是这次会话的草稿，重挂载是丢弃它们最省事的方式。两件事都在关闭分支、由 `initializedOpen` 门控，保证一次会话只清理一次。
- 看板编辑器在 `showConfigById` 里先 `boardForm.resetFields()` 再 `setFieldsValue`，否则「请输入看板名称」会跟到下一块看板（包括新建）。

## 预计用时的单位

编辑器里的预计用时可以按小时、分钟或番茄填写，但只有这一层知道单位：表单字段 `estimatedMinutes` 存分钟，落库时 `÷60` 写回 `spentTimeInHour.estimated`（小时）。数据库、卡片徽标、看板概览和列表表头都不变。

- 番茄固定 25 分钟（`Card/estimatedTime.ts` 的 `POMODORO_MINUTES`），不读设置里的专注时长：估时是计划，改计时器不该改写已经写下的估时。
- 圆形的单位按钮按 番茄 → 分钟 → 小时 循环。点击**只换单位，不改值、不写库**：0.5 小时在番茄下显示 1.2，切回来仍是 0.5 小时。
- 显示值按单位精度取整（小时 2 位、分钟 1 位、番茄 1 位），只有用户输入时才把显示值换算回分钟并对齐到该单位精度，避免屏幕显示 1.3 而库里存 31.25 分钟。
- 显示格式由 `formatEstimate` 负责：一旦传入 `formatter`，rc-input-number 就不再用 `precision` 的 `toFixed` 补零（`precision` 只用于提交时取整），字段因此读作 30 而不是 30.0。它在 `userTyping` 时原样返回 `info.input`，否则每次受控更新都会重写输入框，输入 "1.0" 的中间就被压成 "1"。
- 输入框和单位按钮放在 `FieldRow`（`display: flex; align-items: center`）里。行内布局按基线对齐，而按钮的基线随内容变（字母有文字基线、番茄是替换元素），切单位时输入框会上下跳 3px。
- 预计用时、实际用时、最近完成时间同占一行（`Col span={8}`）。数字输入框固定 120px 而不是撑满列宽：撑满时输入框会顶着相邻列的控件，三列放同一行显得挤。日期框保持 200px。
- 单位选择存在模块级变量里，本次运行有效、不落盘：重启回到番茄。

## 总览卡的预估准确度

总览卡底部一行是「番茄点数 · 耗时/剩余 · 准确度」。准确度是**等级字母**，不是百分比：

| 平均误差 | 等级  |
| -------- | ----- |
| < 5%     | `SSS` |
| < 10%    | `S`   |
| < 20%    | `A+`  |
| < 30%    | `A`   |
| 其余     | `A-`  |

- 单色斜体，字号、字重、颜色与左边 TimeBadge 里的小时数一致（`var(--pl-text)` / 12px / 600 / italic）；文字颜色不随等级变化。
- 外圈是 2px `#e53935` 的规则椭圆（`AccuracyGrade::after`，绝对定位，不参与布局），所有等级都画，像试卷上用红笔圈出等级。
- 它吃掉番茄点与 TimeBadge 之后的剩余宽度（约 54px）并在其中居中；`BadgeHolder` 因此必须是 `flex` + `nowrap`，否则整行会被挤到第二行。
- tooltip 只有「预估准确度」/「Estimate accuracy」；没有可评级的卡时不渲染、不占位。等级字母是评分刻度，不进 i18n catalog。

数值必须与表格「平均误差」列同源：`Board/accuracy.ts` 提供 `cardPercentageError` / `formatPercentageError` / `accuracyGrade`，`tableAggregation.ts` 与 `BoardBrief.tsx` 都调它。两边曾经各写一份，卡片四舍五入带 `±`、表格两位小数，同一张看板给出两个数。

**分子分母不一致是既有口径**：分母 `n` 是 Done 列表的全部卡片，分子只累加「预估和实际都填了」的已完成卡，没填预估的卡按 0 误差摊进平均，所以百分比偏乐观。卡片跟随表格；改口径要改共享函数本身，只动一处会让两边再次分叉。

## 已知限制

以下都是当前实现接受的代价，不是待修 bug：

| 项                             | 表现                           | 若真要改                                                                    |
| ------------------------------ | ------------------------------ | --------------------------------------------------------------------------- |
| 未渲染区域高度是估算的         | 滚进新区域时可能跳动           | 用 `ResizeObserver` 持续更新高度；offsets 修正时做滚动锚点补偿              |
| 内容编辑后高度变化             | 只在下一次窗口变化时重测       | 同上                                                                        |
| 拖拽中不能自动滚动到未渲染区域 | 窗口冻结，落点钳制到已注册卡片 | 拖拽期间允许窗口「只增不减」地扩展                                          |
| 跨长距离拖拽                   | 需要先滚过去                   | 与上一条同源                                                                |
| 滚动/测量的自动化测试          | jsdom 没有布局，只能手动验证   | 在 jsdom 里 mock `getBoundingClientRect` 覆盖窗口算术；真实滚动用端到端测试 |

**实际操作建议**：卡片很多时，直接拖到目标列表的远端位置是不可行的（窗口外的卡片没有 DOM）。实际用法是先把卡片拖到另一个短列表，滚动原列表找到插入点，再把卡片从短列表拖回去。

不要为了省这一步把 `WINDOW_SIZE` 调大——那只是把 50ms 换回 1s。

## 验收

拖拽启动的耗时（`onBeforeDragStart → onDragStart`，dnd 测量每个已注册的 draggable 并首次 publish）用 DevTools Performance 录制一次拖拽查看：拖拽最初的那一段主线程占用应在几十毫秒内，而不是随列长度增长。

代码里不保留计时探针，避免常态控制台输出。`Board.tsx` 的 `onDragStart` / `onDragEnd` 只负责设置 `dragActivity.dragging`。

窗口算术的自动化测试在 `List.test.tsx`（含 `getBoundingClientRect` mock）；真实滚动只能手动验证，见上面的已知限制。

## 看板标识：图标、颜色与颜色样式

每块看板可以带三个可选字段：`icon`（内置图标 key）、`color`（不透明 `#rrggbb`）和 `colorStyle`（`stripe` / `tint` / `border`）。缺省表示沿用旧外观：无法识别的图标 key、非法颜色和非法样式在解析时统一降级为无图标 / 派生色 / 无样式，不会导致看板不可用，也不会拒绝导入文件。清除标识字段时从文档中删除该键（`$unset`），不要写 `undefined` 或空字符串占位。

- 图标注册表、颜色校验、样式解析与淡色底/边框混色比例在 `components/Kanban/boardMarks.tsx`（颜色工具来自 `components/Kanban/Card/labelPalette.ts`）；图标条目带 `section` 与可选 `defaultColor` 元数据，`BoardIconGrid` 按 `BOARD_ICON_SECTIONS` 顺序按版块渲染（当前只有一个「通用」版块，外观与平铺 6 列网格一致），卡片标识复用同一注册表与面板。十五槽圆点、槽位取色器与 `slotForColor` 抽到 `components/Kanban/ColorPalette.tsx`，供标签编辑器、看板颜色面板与卡片标识面板共用，不要在 `BoardMarkPanel` 再写一套。图标是装饰性元素（`aria-hidden`），不替代看板名称的可访问名称；无样式时只要选了图标仍会显示并按有效颜色着色。
- **有效颜色（看板标识）**：合法的手选 `color` 与没有手选色时按 `createdTime` 从 `tokens.treemapColors` 派生的槽位色，都经 `boardColors.ts` 的 `adaptBoardMarkColor(color, surface)` 按**标识实际所在表面**（`surface`）解析后再显示：只在亮度方向与黑/白混色（保持色相），使结果与 `surface` 的 WCAG 对比度落在 **3:1 ~ 7:1** 区间内——浅色表面偏深、深色表面偏浅；源色已在区间内原样返回，纯黑/纯白等极端色会被夹回区间。`createBoardMarkColorOf(boards, tokens, surface)` 仍按既有规则排序和占用槽位（同名不占位、手选色仍占槽）。数据库里存的始终是用户选的原始 hex，切主题不会写库。
- **基准表面**：看板总览卡片（含卡片内列表柱状图）与编辑器触发按钮/面板预览用 `tokens.bgElevated`；看板总览表格与看板页头用 `tokens.bg`；看板选择器未选中项用 `tokens.bgElevated`、选中项用 `tokens.accent`；计时侧栏看板入口用 `tokens.bgSunken`。各组件按实际表面调用 `createBoardMarkColorOf`，不要把表面统一成一个。
- 有效颜色是看板侧的显示色：用于看板标识（图标、色条、淡色底/边框的混色基色、编辑器预览）与总览卡片列表柱状图（仅手选色时）。图标和左侧色条直接使用有效颜色，不要再对所在表面做二次对比度改写；淡色底按表面浅色 32% / 深色 20% 混色；淡色边框按表面 50% 混色、1.5px 内描边；左侧色条 5px 内描边。样式一律用内联 `backgroundColor` / `boxShadow`，不改变盒子尺寸、圆角或现有悬停逻辑（旧看板无样式时输出空样式，外观逐像素一致）。颜色面板的槽位圆点仍显示调色板原始 hex；「默认」预览按新规则解析默认槽位色。
- **树图 / 时间轴**仍用 `boardColors.ts` 的树图规则：手选色经 `adaptBoardColor(color, tokens)`（与 `tokens.text` 4.5:1 为第一目标，尽量与 `tokens.bgElevated` 1.5:1 为第二目标），无手选色的槽位色原样使用。两套规则不要合并：树图以文字可读为主，看板标识以标识自身可辨为主。
- **样式作用范围**：应用色条/淡底/边框的只有看板总览卡片（`BoardBrief`）和看板选择器（`BoardPicker`，选中态保持主色反白底）。看板总览表格行、看板页头标题区域、计时侧栏看板入口只显示着色图标，不加色条、淡底、边框或背景/内边距变化。
- **列表柱状图**（`renderer/components/Visualization/Bar.tsx` 的 `ListsCountBar`）：看板没有合法手选色时保持原来的 `SIGNAL_RED` 红色，不跟随派生色；有手选色时整条柱状图统一使用该看板按 `tokens.bgElevated` 解析的有效颜色，并随主题切换重新解析。底层 `components/Visualization/Bar/Bar.tsx` 按 `colors` 逐列取色，缺省为红色。
- **编辑器**：名称输入框左侧放一个 34px 标识按钮（`[标识按钮] [名称输入框]`），点开唯一面板：图标网格（24 个 antd 图标 +「无图标」）、颜色（「默认」+ 共享 `ColorDots` 的十五个槽位圆点）、样式（无样式 / 左侧色条 / 淡色底 / 淡色边框）。面板内点选不关闭，点外部或按 Esc 关闭；Esc 把焦点还给触发按钮。图标、颜色、样式都是表单草稿，保存/创建才落库，取消丢弃。
- **看板调色板**：`boardColorPalette` 是独立于 `labelColors` 的全局十五槽设置（前 10 槽为 `LABEL_COLORS` 出厂色，后 5 槽默认空）。交互照搬标签编辑器：点未选中的有色槽选色；点当前选中槽或空槽打开取色面板；填一个空槽后自动选中该颜色并高亮该槽；前 10 槽可恢复出厂色、后 5 槽可清空；清空当前选中的自定义槽时保留原颜色值、只去掉槽高亮。槽位编辑只进入当前编辑器的草稿（不改全局设置），看板编辑器保存/创建时才提交 `setBoardColorPalette`，取消/关闭/删除丢弃；未在本地改动时跟随外部 store 的变化。标签编辑器的 `labelColors` 同样按草稿语义由卡片编辑器保存时提交。
- 统计图（`TimeTreemap` / `BoardTimeline`）只受设置 `chartUsesBoardColors`（默认开）控制：开时手选色经 `adaptBoardColor` 作为看板身份色，关时全部回到派生色板；树图/时间轴自身的取色与文字方案不改。看板的颜色样式永远不影响统计图。重置设置只重置该开关和调色板等设置项，不触碰看板标识数据。

## 卡片标识：图标、颜色与颜色样式

卡片与看板共用同一套标识模型：每张卡片可选 `icon`（共享图标 key）、`color`（不透明 `#rrggbb`）与 `colorStyle`（`stripe` / `tint` / `border`）。卡片没有 `priority` 或四象限语义字段；重要度只是以后新增图标版块的一类图标。卡片表对应列为 `icon` / `color` / `color_style`，与 `doc` 同步；已有数据库由现有自动补列机制升级，不提升 `SCHEMA_VERSION`。没有这三个字段的旧卡片外观不变。

- **三字段独立**：`icon` / `color` / `colorStyle` 各自校验、各自清除。无图标保存只 `$unset icon`；颜色由「默认」清除（删除 `color`），样式由「无样式」清除（删除 `colorStyle`）；一律 `$unset`，不写 `undefined` 或空字符串。无图标不影响颜色与样式的保存、解析与呈现（`colorStyle` 存在即应用，即使没有图标）。非法值字段独立降级：无法识别的图标只忽略图标，非法颜色回用默认色，非法样式视为无样式，不丢弃其它合法字段；读取时归一化，不改数据库，清理留给「检查并修复数据」。
- **图标注册表与版块**：共享 `BOARD_ICON_OPTIONS`（`components/Kanban/boardMarks.tsx`）的每个条目带 `section` 与可选 `defaultColor` 元数据，`BOARD_ICON_SECTIONS` 定义版块顺序；当前 24 个图标都在唯一的「通用」版块。`BoardIconGrid` 在只有一个版块时保持平铺 6 列网格，多版块时按版块标题分组渲染。以后追加「重要度」或 emoji 版块只需在注册表与 i18n 中补充条目，不改存储字段、迁移已有数据或面板主体。看板与卡片共用同一份图标、颜色与样式控件（`BoardMarkPanel` / `ColorPalette` / `MarkField`）。
- **默认色与有效颜色**：卡片源色优先级为合法手选 `color` > 图标元数据 `defaultColor`（当前 24 个图标均未声明，为后续版块预留）> 固定兜底色 `CARD_MARK_FALLBACK_COLOR = '#0079bf'`。兜底色是常量，不是 `boardColorPalette` 的槽位，不随用户编辑调色板而变；卡片不使用看板按创建顺序派生的槽位色。`cardMark.ts` 的 `resolveCardMarkColor(mark, surface)` 复用 `adaptBoardMarkColor` 把源色按所在表面解析到 3:1 ~ 7:1（浅色表面偏深、深色表面偏浅），`resolveCardMark` 再复用 `resolveBoardMarkVisual` / `boardMarkSurfaceStyle`，与看板共用左侧色条 5px、淡色底浅色 32% / 深色 20%、淡色边框 1.5px 与 50% 混色的视觉常量。数据库始终存用户选的原始 hex，切主题只重算显示色。
- **基准表面与作用范围**：卡片正面（`Card`，含计时侧栏 `preview`）、卡片编辑器触发按钮与面板预览、`CardPicker` 未选中项用 `tokens.bgElevated`；`CardPicker` 选中项用 `tokens.accent`。只有卡片正面与 `CardPicker` 呈现图标与颜色样式：`CardPicker` 未选中项按卡片样式呈现，选中项保留主色（accent）底与反色文字、只显示按 accent 解析的图标，不叠加色条或边框。会话结束遮罩、历史会话编辑器字段文本、数据修复清单、迷你窗、通知、看板总览与统计图表都不显示卡片标识。搜索与拖拽排序不读取标识，也不会自动重排、移动卡片。
- **卡片正面**：三种视图（仅标题 / 预览 / 完整内容）都在标题左侧显示约 16px 图标，与标题第一行对齐；长标题在剩余空间换行或截断，图标保持固定宽度、不改变卡片默认高度。图标是 `aria-hidden` 的装饰性节点，没有 `Hint` 悬停提示与独立可访问名称，读屏名称由卡片标题或选择器选项文字承担；无图标时不渲染图标节点。样式用内联 `backgroundColor` / `boxShadow`（内阴影）绘制，不改变盒子尺寸、圆角与 dnd 测量；悬停高亮仍是叠加的半透明 `background-image`，不能被样式替换掉。淡色底卡片的预览渐隐跟随实际底色，悬停或拖拽 hover-lock 时用 `cardTintHoverSolid` 按 `CARD_HOVER_WASH_ALPHA` 合成高亮色。
- **主题读取**：`Card` 与 `CardPicker` 通过 `useCardTheme()`（`Card/labelPaletteContext.tsx`，由 `Application` 的 `LabelPaletteProvider` 提供 `surface` / `base` / `accent`）读取表面色与主题基底，不要每张卡片自己调 `useThemeTokens`（会为每张卡注册主题订阅）。`CARD_HOVER_WASH_ALPHA` 定义在 `theme/tokens.ts`，`globalStyle.ts` 的 `--pl-card-hover` 与 `cardTintHoverSolid` 共用同一常量。
- **编辑器**：标题输入框左侧 34×34 的触发按钮（未设置显示 `+`，已设置显示当前图标，按 `bgElevated` 有效颜色着色；可访问名称来自 `kanban.cardMarks.trigger` / `triggerWithIcon`）打开与看板共用的 `BoardMarkPanel`（`panelLabel` 为卡片标识）：按版块图标网格 +「无图标」、颜色「默认」+ 十五槽共享 `boardColorPalette` + 槽位取色面板、四种样式。没有 2×2 象限区或「重要度」选项。图标、颜色、样式与调色板槽位（含 `boardColorPalette` 草稿）都只属于本次编辑会话的草稿：保存 / 创建时写入卡片并提交有改动的调色板草稿（`addCard(..., mark)` / `setCardMark`，有槽位草稿时 `setBoardColorPalette`），取消 / 关闭 / 删除丢弃；`boardColorPalette` 与 `labelColors` 互相隔离。面板内点选不关闭，点外部或按 Esc 关闭；Esc 只关面板并把焦点还给触发按钮，打开时面板聚焦，窗口较矮时面板内部滚动。触发按钮与表单行由 `MarkField.tsx` 的 `MarkTrigger` / `MarkField` 提供，看板编辑器同样使用。
- **导入、复制与合并**：`icon` / `color` / `colorStyle` 随导出导入往返保留；卡片跨看板移动、数据修复、会话编辑、整份复制都保留这三个字段。合并字段清单含三者并参与冲突（见 `kanban-data.md`），冲突弹窗对看板与卡片的这三个字段显示图标 / 色块 / 样式预览并保留可读文字，空值显示「（无）」，非法值回退原文字。导入校验不因可选标识值非法而拒绝整个文件；导入只搬运、不打扫。
