# 03 设置页按钮与合并冲突选择弹窗

Status: done
Blocked by: 02

## 范围

- `src/renderer/components/Setting/Setting.tsx`
- 新增 `src/renderer/components/Setting/MergeConflictDialog.tsx`（使用 `AppModal`）
- `src/shared/i18n/zh.ts`、`en.ts`（key 两语言同步，`catalog.test.ts` 必须通过）
- 测试：`Setting.test.tsx` 更新导入用例并新增合并流程；新弹窗组件测试（role/可见文本/禁用状态，不断言 className）。

## 行为

1. 数据管理按钮行：保留「导入数据」，旁边新增「合并数据」（zh/en 文案）。
2. 点击「导入数据」：
   - 确认弹窗标题/内容明确改为替换语义（例如标题“替换当前数据？”、内容“将用所选文件替换当前全部数据，现有数据不会保留。”）；确认按钮仍为导入；`kind` 使用警示/错误级别以体现破坏性；
   - 确认后走现有 busy（“正在导入数据…”）+ 错误/无效/成功报告流程；成功后刷新 store，按现有 needsAttention 规则打开报告或 toast。
3. 点击「合并数据」：
   - busy overlay（文案可为“正在准备合并…”或复用导入中）等待 `previewMergeData`；
   - cancelled 无提示；invalid 复用现有无效文件弹窗；异常复用导入失败弹窗；
   - ready 打开 `MergeConflictDialog`，传入 preview；
   - 弹窗内：
     - 宽 900px，冲突内容左右并列对比（本地 / 导入文件卡片，选中项高亮）；冲突标题格式为 `<看板名>：<具体内容>`（英文用 `: `），便于区分同名卡片/列表；
     - 按类别分组显示冲突，每条显示实体/字段标签与两侧值，提供两个单选按钮（本地 / 导入文件），以及每类“全部用本地 / 全部用导入”批量操作；
     - 每条冲突默认选中导入文件，确认按钮默认可用（只有存在未决定项时禁用并显示剩余数量）；
     - 底部取消按钮左侧提供全局「全部用本地」/「全部用导入」按钮，额外切换可选“仅导入侧存在”组勾选（全部用本地 -> 取消勾选，全部用导入 -> 勾选）；
     - 可选“仅导入侧存在”组（看板/列表/卡片/番茄）显示数量与复选框，默认勾选（导入），可取消跳过；
     - 没有未决定必需冲突时确认按钮可用；存在未决定冲突时禁用并显示剩余数量；
     - 确认调用 `applyMergeData({ token, choices })`，期间弹窗/按钮进入进行中（不要用 antd loading 转圈，用 `feedback.busy` 阻塞遮罩或静态文字，符合 AGENTS 设置页约束）；成功后关闭弹窗、刷新 store并走现有导入报告/toast；
     - 取消/关闭（X、Esc、取消按钮）调用 `cancelMergeData({ token })` 且不改数据库；应用失败用现有 `feedback.alert` 失败弹窗（保留日志按钮），弹窗可关闭。
4. 弹窗无障碍：使用 `AppModal`，每条选择使用真实 radio/按钮带可访问名称（含类别/实体/字段与“本地/导入文件”）；批量按钮可键盘操作；确保 Tab 顺序合理。
5. 更新 `Setting.test.tsx`：
   - 现有导入测试适配替换确认文案与确认流程；
   - 新增：按钮存在/文案、点击合并出现 busy 再出现冲突弹窗、未选完禁用确认、批量选择后可确认、取消调用 cancel、确认传入 choices 并刷新 store、仅导入组默认勾选与取消后传入对应 choices、invalid/失败路径。

## 验收

- 页面无控制台报错；i18n key 完整；
- 测试按 role 与可访问名称查询，不依赖 className / data-testid；
- 阻塞遮罩期间不产生 antd loading 旋转；Esc/关闭不能绕过未完成 busy。
