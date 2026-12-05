# 测试规范待修复

按 `docs/testing.md` 的判据，碰到的存量测试需要修复。修完后把条目移进
`docs/testing-cleanup.md` 的「已清理」。

## 待修复

- `src/renderer/components/History/SessionDayEditor.test.tsx`：mock 了应用内部模块（`../feedback`、`../Timer/PomodoroNumView`），桑基图用例靠替身按钮绕开真实圆点；`feedback.confirm` / `feedback.alert` 用 `toHaveBeenCalledTimes` 断言（`:225`、`:260`）；`window.api` 在 `:126` 整体替换后没有还原。按 `docs/testing.md` 应改成真实反馈层与真实圆点，确认弹窗点按钮、失败提示断言可见文案。（2026-12-06 审阅「会话弹窗测试整改」时发现；那次没有改这个文件，按约定单独立账。）
