# 测试规范待修复

按 `docs/testing.md` 的判据，碰到的存量测试需要修复。修完后把条目移进
`docs/testing-cleanup.md` 的「已清理」。

## 待修复

- `src/renderer/components/Kanban/Board/UnassignedPanel.test.tsx`：mock 了应用内部模块（`../../feedback`、`../CardPicker`、`../ProjectPicker`、`../../Timer/PomodoroNumView`），并对 `feedback` 的调用使用 `toHaveBeenCalledWith`。2026-12-05 重写时把次数断言换成了参数/可见结果断言，mock 仍保留，等一次单独的测试重构换成真实连接组件。
- `src/renderer/components/Kanban/Board/ProjectlessSessionsPanel.test.tsx`：新写时沿用了同一套内部 mock（`feedback` / `CardPicker` / `ProjectPicker` / `PomodoroNumView`），随上面的会话测试重构一起换成真实组件。
- `src/renderer/components/Kanban/Kanban.test.tsx`：`fetches boards, shows the overview and toggles its sort direction` 断言 `actions.fetchBoards` 的调用次数。（2026-12-05 修改该文件时发现）
- `src/renderer/components/SessionEditor/SessionEditor.test.tsx`：mock 了应用内部模块（`../feedback`、`../Kanban/CardPicker`、`../Kanban/ProjectPicker`、`../Timer/PomodoroNumView`），并有 `toHaveBeenCalledWith` 断言。（2026-12-05 修改该文件时发现）
