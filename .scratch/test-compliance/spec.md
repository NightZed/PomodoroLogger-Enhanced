# 测试合规待修复

- `src/renderer/components/Setting/Setting.test.tsx:47`（2026-12-26 发现）：`jest.mock('../Kanban/RestoreCardsDialog', () => ({ RestoreCardsDialog: () => null }))` 替身应用内组件，违反「mock 只停在边界」。后续按 `DataRepairDialog.test.tsx` 的做法挂真实 store 与反馈层，删除这个 mock 并确认恢复流程的页面编排断言仍成立。
