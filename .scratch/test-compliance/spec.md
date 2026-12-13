# 测试规范待修复

按 `docs/testing.md` 的判据，碰到的存量测试需要修复。修完后把条目移进
`docs/testing-cleanup.md` 的「已清理」。

## 待修复

- `src/renderer/components/Kanban/BoardEditor.test.tsx`：模块级 mock 了应用内部模块 `../feedback`，并用 `toHaveBeenCalledTimes` / `mock.calls[0][0].onOk` 读取确认弹窗。应挂真实反馈层、点真实按钮断言可见文案。（2026-12-13 审阅「测试规范待修复」整改时发现；本轮只删了同文件的 TextArea 替身，按约定单独立账。）
- `src/renderer/components/Timer/Timer.test.tsx`：已删掉 `../feedback` 的模块级 mock，但 `../Hotkeys`（替身还带 `data-testid`）、`../Kanban/Board`、`../Visualization/PomodoroTimeTreemap`、`../Visualization/WordCloud` 仍是应用内部替身，不属于「确实跑不起来的第三方库」这一例外。`./Progress` 是 antd ESM 边界，保留。整改时优先给看板布局补 `Kanban.testSupport` 的测量值，让 Board 真实渲染。（2026-12-13 同一轮审阅发现。）
