# 测试存量清理

既有测试按 `docs/testing_standards.md` 整改过的记录。
它不是标准，是工作账本：每个文件一行，说明这份测试已经按判据重写过——避免后来者以为整份文件都合规，或者重复整改。

这里是**已完成**的一半。新发现的待修复条目按测试文件记在 `.scratch/test-compliance/spec.md`（单文件，不拆票；修完清空即删目录），目前没有待办。
修完后把一行移进下面的「已清理」，再从 scratch 删掉那一节；清空即删目录。
不要顺手重写：行为改动和测试重构要能分开评审。

## 已清理

- `src/renderer/components/History/History.test.tsx`（2026-12-25）：`drops the month filter and greys the picker out under All time` 删除 `className` 断言，禁用状态由已有的 `disabled` 断言覆盖。
- `src/renderer/components/Kanban/Board/useBoardlessSessions.test.tsx`（2026-12-25）：`keeps the count at zero while a board is open` 删除 `window.api.listBoardlessSessions` spy 与调用断言，改为有未归属会话时断言禁用态界面计数为 0；读取门控本身没有用户可见副作用，不再用 mock 调用次数断言。
- `src/renderer/components/Visualization/BoardTrend.test.tsx`（2026-12-25）：删除 `../../workers` 的模块 mock 与调用次数/参数断言，改为真实内存 SQLite（`main/db` 的 `DBs.sessionDB`）写入会话并断言渲染出的 sparkline 路径：窗口外与未来记录不改变图形、重挂载直接复用缓存、并发挂载都显示结果、`sessionCount` 变化后刷新、跨午夜重新分桶。

- `src/main/ipc/ipc.test.ts`（2026-12-17）：`setTrayMenu` 用例删除——handler 只是把校验过的条目转交给主进程的 `setMenuItems`，mock 内部模块并断言它被调用是代理断言；payload 校验由 `validate.test.ts` 的 `assertTrayMenuItems` 覆盖，条目的生成与下发分别由 `Timer/sessionState.test.ts` 的 `trayMenuItems` 和 `Timer.test.tsx` 覆盖。
- `src/renderer/components/History/SessionDayEditor.test.tsx`（2026-12-13）：`feedback` 与 `PomodoroNumView` 两个内部 mock 删除，改挂 `AntdApp` + `FeedbackContextBridge`；桑基图用例点真实的 `role="img"` 圆点（按开始时间命名），保存与丢弃都点真实弹窗的按钮并断言可见文案，失败提示断言 alert 弹窗（标题带错误详情）。`window.api` 在用例里替换后按原对象还原。
- `src/renderer/components/Setting/DataRepairDialog.test.tsx`（2026-12-13）：`feedback`、`RestoreCardsDialog` 两个内部 mock 删除，改挂真实反馈层与带 `thunk` 的 store；确认弹窗点真实「Apply」按钮，成功 toast 与失败 alert 断言可见文案；「恢复单张卡片」改为在真实看板/列表选择器里走到 `moveCardToBoard`，断言被移动的卡片 id。`window.api` 同样按原对象还原。（2026-12-25：删除两处 `getAllByRole('separator')` 数量断言，分组可见性由已有的标题与空状态断言覆盖。）
- `src/renderer/components/Kanban/BoardEditor.test.tsx`、`Kanban.form.test.tsx`、`Kanban.overview.test.tsx`、`Kanban.shortcuts.test.tsx`（2026-12-13）：四处 `antd/lib/input/TextArea` 的 `default: () => null` 替身删除，描述文本域改真实渲染。根因是 jsdom 把 CSS-in-JS 规则里的 `padding` / `border-width` 简写报告为空长属性，rc-component 的自适应高度把它们解析成 `NaN`；`test/jsdom-compat.js` 为 `<textarea>` 的计算样式补上 0 兜底，不再需要整组件的替身；表单补一条描述输入后落进 `editBoard` 的断言。（2026-12-13 续：`BoardEditor.test.tsx` 的 `../feedback` mock 也删除，删除确认改点真实弹窗的 OK 并断言标题与正文。）

- `src/renderer/components/Kanban/Card/LabelEditor.test.tsx`（2026-12-04）：编辑面板、建议下拉、选项与「Add」按钮改按 role 与可访问名称查询；「选项列表落在 chip 云 CSS 容器里」一条是 antd 内部类名断言，已删除（CSS 选择器的原因留在 `LabelSuggestDropdownStyle` 的注释里）。为让输入框有可访问名称，两个名字输入补了 `aria-label`。

- `src/renderer/components/SessionEditor/SessionEditor.test.tsx`（2026-12-06）：feedback、两个选择器与 `PomodoroNumView` 的替身全部删除，改跑真实连接组件与真实反馈层（新增 `SessionEditor.testSupport.tsx`：`AntdApp` + `FeedbackContextBridge` + 只带 `kanban` 切片的 store，另提供按标题取**打开中**弹窗的 `dialogTitled`）。桑基图用例改点带可访问名称的圆点；「记录读不到」改为断言真实 notice 的文案，这一条和「看板为空先开看板选择器」都是从 `UnassignedPanel.test` 移过来的——两者属于共享组件的行为，未挂卡列表的行又总带着看板，在那里测不到。为让圆点的可访问名称与点击目标重合，`PomodoroNumView` 的 `onClick` 从 `<circle>` 挪到 `<svg>` 根并补一条点击用例。
- `src/renderer/components/Kanban/Board/UnassignedPanel.test.tsx`（2026-12-06）：同一套内部 mock 删除；保存与放弃确认改点真实弹窗的按钮，toast 改断言可见文案；批量设卡、改看板用例改在选择器里点 `option`。
- `src/renderer/components/Kanban/Board/BoardlessSessionsPanel.test.tsx`（2026-12-06）：同上，看板选择与保存走真实弹窗。

- `src/renderer/components/Timer/Timer.test.tsx`（2026-11-28）：monitor、sessionManager、iconMaker 三个替身删除，今日列表接内存库，托盘断言读 IPC payload。（2026-11-24：删圆点组件 mock；提示音用例改用 `justExpired()`。2026-12-13：模块级 `feedback` / `FEEDBACK_MESSAGES` mock 删除，`TimerHarness` 挂真实反馈层；停止确认改点真实弹窗的 Stop / Cancel 与「Don't remind me again」复选框，模式切换、提前结束、提示音与无看板启动的提示改断言可见文案。2026-12-13 续：Hotkeys、Board、PomodoroTimeTreemap、AsyncWordCloud 四个内部替身也删除；Board 真实渲染并补 `Kanban.testSupport` 的布局测量，图表只剩第三方 `echarts-for-react` 一个替身（进度环的 antd ESM 边界另计），统计面板改按「Time Spent / Word Cloud」标题判断开合。）
- `src/renderer/components/Setting/Setting.test.tsx`（2026-11-28）：`dbs` 与 `sessionManager` 替身删除，三个对话框真实渲染，`feedback` 文案不再手抄。（2026-11-25：滑块桩去掉 `data-testid`，数据检查断言文案与原因。）（2026-12-27：删除 `../Kanban/RestoreCardsDialog` 的 `() => null` 替身，给 Setting 挂真实 store（一个看板与一个列表）的 `Provider`；新增在「Check & Repair Data」弹窗里经真实看板选择器恢复卡片并触发重扫的用例，断言 `moveCardToBoard` 的 IPC payload 与重扫后的可见状态（`Nothing to fix`）。）
- `src/renderer/components/Kanban/List/List.test.tsx`（2026-11-26）：窗口用例改比较隐藏前后的可见卡片数量，预览用例改读三张卡片标题。
- `src/renderer/components/Kanban/Card/Card.test.tsx`（2026-11-26）：悬停几何提成 `Card/hover.ts` 的纯函数，标签点击按文本定位。
- `src/renderer/components/Kanban/Kanban.test.tsx`（2026-11-26）：9 个内部 mock 删除，改真实 reducer + Provider，断言换成 role、可见文本与 dispatch 的 action。（2026-12-06：`fetchBoards` 的调用次数改为「被派发」，次数是实现。2026-12-13：`antd/lib/input/TextArea` 的 `default: () => null` 替身删除，描述文本域改真实渲染，测量值的兜底修在 `test/jsdom-compat.js`。）
- `src/renderer/components/Setting/PreviewSlider.test.tsx`（2026-11-25）：`onPreview` 改断言收到的值序列。
- `src/renderer/components/Timer/SessionEndingMask.test.tsx`（2026-11-24）：删圆点组件 mock，夹具换成完整的记录工厂。
- `src/components/Visualization/TimeTreemap/TimeTreemap.test.tsx`（2026-11-23）：删调参值与 `levels` 结构断言，只留面板身份与调色板一致性。
- `src/components/common/Search/Search.test.tsx`（2026-11-23）：展开与输入框改按 role 查询。
- `src/renderer/components/Application.test.tsx`（2026-11-22）：窗口按钮与 DOM 内部细节改按 role 与图层顺序。
- `src/components/common/Mini/MiniLogger.smoke.test.tsx`（2026-11-22）：图标改按 `aria-label`，秒针角度提成 `secondHand.ts`。
- `src/renderer/components/Kanban/Board/BoardBrief.test.tsx`（2026-11-21）：17 条用例改跑真实组件与真实存储。
- `src/components/Visualization/Badge/Badge.test.tsx`（2026-11-21）：改断言纯函数与 hook 状态，不再读 `clipPath` 的 transform。
