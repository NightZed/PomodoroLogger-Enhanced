# 测试存量清理

既有测试按 `testing.md` 整改过的记录。
它不是规范，是工作账本：每个文件一行，说明这份测试已经按判据重写过——避免后来者以为整份文件都合规，或者重复整改。

这里是**已完成**的一半。待清理的条目按测试文件记在 `.scratch/test-compliance/spec.md`（单文件，不拆票；没有待办时该目录删除）。
修完后把一行移进下面的「已清理」，再从 scratch 删掉那一节；清空即删目录。
不要顺手重写：行为改动和测试重构要能分开评审。

## 已清理

- `src/renderer/components/Kanban/Card/LabelEditor.test.tsx`（2026-12-04）：编辑面板、建议下拉、选项与「Add」按钮改按 role 与可访问名称查询；「选项列表落在 chip 云 CSS 容器里」一条是 antd 内部类名断言，已删除（CSS 选择器的原因留在 `LabelSuggestDropdownStyle` 的注释里）。为让输入框有可访问名称，两个名字输入补了 `aria-label`。

- `src/renderer/components/SessionEditor/SessionEditor.test.tsx`（2026-12-06）：feedback、两个选择器与 `PomodoroNumView` 的替身全部删除，改跑真实连接组件与真实反馈层（新增 `SessionEditor.testSupport.tsx`：`AntdApp` + `FeedbackContextBridge` + 只带 `kanban` 切片的 store，另提供按标题取**打开中**弹窗的 `dialogTitled`）。桑基图用例改点带可访问名称的圆点；「记录读不到」改为断言真实 notice 的文案，这一条和「项目为空先开项目选择器」都是从 `UnassignedPanel.test` 移过来的——两者属于共享组件的行为，未挂卡列表的行又总带着看板，在那里测不到。为让圆点的可访问名称与点击目标重合，`PomodoroNumView` 的 `onClick` 从 `<circle>` 挪到 `<svg>` 根并补一条点击用例。
- `src/renderer/components/Kanban/Board/UnassignedPanel.test.tsx`（2026-12-06）：同一套内部 mock 删除；保存与放弃确认改点真实弹窗的按钮，toast 改断言可见文案；批量设卡、改项目用例改在选择器里点 `option`。
- `src/renderer/components/Kanban/Board/ProjectlessSessionsPanel.test.tsx`（2026-12-06）：同上，项目选择与保存走真实弹窗。

- `src/renderer/components/Timer/Timer.test.tsx`（2026-11-28）：monitor、sessionManager、iconMaker 三个替身删除，今日列表接内存库，托盘断言读 IPC payload。（2026-11-24：删圆点组件 mock；提示音用例改用 `justExpired()`。）
- `src/renderer/components/Setting/Setting.test.tsx`（2026-11-28）：`dbs` 与 `sessionManager` 替身删除，三个对话框真实渲染，`feedback` 文案不再手抄。（2026-11-25：滑块桩去掉 `data-testid`，数据检查断言文案与原因。）
- `src/renderer/components/Kanban/List/List.test.tsx`（2026-11-26）：窗口用例改比较隐藏前后的可见卡片数量，预览用例改读三张卡片标题。
- `src/renderer/components/Kanban/Card/Card.test.tsx`（2026-11-26）：悬停几何提成 `Card/hover.ts` 的纯函数，标签点击按文本定位。
- `src/renderer/components/Kanban/Kanban.test.tsx`（2026-11-26）：9 个内部 mock 删除，改真实 reducer + Provider，断言换成 role、可见文本与 dispatch 的 action。（2026-12-06：`fetchBoards` 的调用次数改为「被派发」，次数是实现。）
- `src/renderer/components/Setting/PreviewSlider.test.tsx`（2026-11-25）：`onPreview` 改断言收到的值序列。
- `src/renderer/components/Timer/SessionEndingMask.test.tsx`（2026-11-24）：删圆点组件 mock，夹具换成完整的记录工厂。
- `src/components/Visualization/TimeTreemap/TimeTreemap.test.tsx`（2026-11-23）：删调参值与 `levels` 结构断言，只留面板身份与调色板一致性。
- `src/components/common/Search/Search.test.tsx`（2026-11-23）：展开与输入框改按 role 查询。
- `src/renderer/components/Application.test.tsx`（2026-11-22）：窗口按钮与 DOM 内部细节改按 role 与图层顺序。
- `src/components/common/Mini/MiniLogger.smoke.test.tsx`（2026-11-22）：图标改按 `aria-label`，秒针角度提成 `secondHand.ts`。
- `src/renderer/components/Kanban/Board/BoardBrief.test.tsx`（2026-11-21）：17 条用例改跑真实组件与真实存储。
- `src/components/Visualization/Badge/Badge.test.tsx`（2026-11-21）：改断言纯函数与 hook 状态，不再读 `clipPath` 的 transform。
