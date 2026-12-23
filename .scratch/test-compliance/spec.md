# 测试合规

## 待修复

- `src/renderer/components/History/History.test.tsx`：`drops the month filter and greys the picker out under All time` 断言 `pickers(container)[1].className` 为 `history-month-filter`，是在检查实现（`className` 不算行为，见 `docs/testing.md`），应删除或改为可观察的禁用状态（同行已有 `disabled` 断言）。2026-12-20 改项目筛选时发现，属存量，未在本次改动里重写。
- `src/renderer/components/Kanban/Board/useBoardlessSessions.test.tsx`：`does not read while a board is open` 用 `jest.spyOn(window.api, 'listBoardlessSessions')` 断言 `not.toHaveBeenCalled()`，是在断言内部 mock 的调用而不是可观察结果（见 `docs/testing.md` 的 `mock 只停在边界`），应改为只断言界面读到的数量。2026-12-23 术语统一审阅时发现，属存量，未在本次改动里重写。
- `src/renderer/components/Visualization/BoardTrend.test.tsx`：mock 了内部模块 `../../workers` 的 `workers.dbWorkers.sessionDB.find`，并大量断言 `toHaveBeenCalledTimes` 与调用参数，属于越界 mock 与断言 mock 调用（见 `docs/testing.md`），应改为走真实内存库或只断言渲染结果。2026-12-23 术语统一审阅时发现，属存量，未在本次改动里重写。
- `src/renderer/components/Setting/DataRepairDialog.test.tsx`：`points at the app-hours calibration when only that is wrong` 与 `shows the summary and every checked group when the rescan finds nothing` 断言 `getAllByRole('separator')` 的精确数量，钉住检查清单里分割线的数量（DOM 结构，见 `docs/testing.md`），应改为验证用户可见的区域内容或删除。2026-12-23 新增看板无效番茄检查项时因数量变化更新了期望数字，属存量，未在本次改动里重写。
