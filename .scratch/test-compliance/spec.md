# 测试规范待修复

按 `docs/testing.md` 的判据，碰到的存量测试需要修复。修完后把条目移进
`docs/testing-cleanup.md` 的「已清理」。

## 待修复

- `src/renderer/components/History/SessionDayEditor.test.tsx`：mock 了应用内部模块（`../feedback`、`../Timer/PomodoroNumView`），桑基图用例靠替身按钮绕开真实圆点；`feedback.confirm` / `feedback.alert` 用 `toHaveBeenCalledTimes` 断言（`:225`、`:260`）；`window.api` 在 `:126` 整体替换后没有还原。按 `docs/testing.md` 应改成真实反馈层与真实圆点，确认弹窗点按钮、失败提示断言可见文案。（2026-12-06 审阅「会话弹窗测试整改」时发现；那次没有改这个文件，按约定单独立账。）
- `src/renderer/components/Setting/DataRepairDialog.test.tsx`：mock 了应用内部模块（`../feedback` 的 `toast` / `confirm`、`../Kanban/RestoreCardsDialog`），并用 `toHaveBeenCalledTimes` 断言反馈层被调用（`:139`、`:175`、`:197`）。应改成真实反馈层：`toast` 断言可见文案，确认弹窗点真实按钮。（2026-12-06 统一文案时改过该文件第 137 行，顺带发现。）
- `src/renderer/components/Timer/Timer.test.tsx`：模块级 mock 了应用内部模块 `../feedback`（`:14`），新增的停止确认用例沿用同一接缝，用 `toHaveBeenCalledTimes` 和 `mock.calls[0][0]` 读取弹窗选项（`:700` 起的 stop 用例）。应按 `docs/testing.md` 挂载真实反馈层、点真实按钮断言可见文案。（2026-12-08 「停止前确认」审阅时确认：该 mock 早于本次改动，新用例只是继承，单独立账。）
- `antd/lib/input/TextArea` 的深路径 mock（`default: () => null`）：`Kanban.test.tsx:39`、`Kanban.form.test.tsx:36`、`Kanban.overview.test.tsx:30`、`Kanban.shortcuts.test.tsx:39`、`BoardEditor.test.tsx:7`。理由是 rc-textarea 在 jsdom 里没有行高，看板的首次强制渲染会写入 `height: NaN`；代价是这几页的文本域完全不渲染，输入与校验没有任何覆盖。整改方向：给 jsdom 补 rc-textarea 依赖的测量值（行高、`scrollHeight`），而不是把组件换成 `null`；只保留确实跑不起来的第三方库替身（如 `@hello-pangea/dnd`）。（2026-12-06 审阅「会话弹窗测试整改」时发现。）
