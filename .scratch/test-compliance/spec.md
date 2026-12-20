# 测试合规

## 待修复

- `src/renderer/components/History/History.test.tsx`：`drops the month filter and greys the picker out under All time` 断言 `pickers(container)[1].className` 为 `history-month-filter`，是在检查实现（`className` 不算行为，见 `docs/testing.md`），应删除或改为可观察的禁用状态（同行已有 `disabled` 断言）。2026-12-20 改项目筛选时发现，属存量，未在本次改动里重写。
