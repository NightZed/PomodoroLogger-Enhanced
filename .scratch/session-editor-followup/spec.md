# 会话管理的分页状态机合并

状态：待做（2026-12-05）

`useCardSessions` 与 `useUnassignedSessions` 现在是两套同构的分页状态机：

- `loadedFor` 记住列表属于哪张卡 / 哪块板，不匹配时不显示上一份数据；
- `requestRef` 丢弃被替换的响应；
- `loadMore` 用 `rows.length` 作为 offset 追加；
- `hasMore` 由 `rows.length < total` 推出；
- 首屏加载态与「加载更多」分开表达。

差别只有查询函数、页大小、摘要类型，以及未挂卡多一个 `failed`。合并成
`usePagedSessions(fetchPage, { pageSize, enabled })`，两个 hook 变成薄包装。

## 要一并修的

- 卡片会话首屏失败仍会停在加载态（`loadedFor` 不更新）；合并时统一按未挂卡的
  策略：首屏失败落错误态，加载更多失败保留现有行。
- 卡片会话没有「记录读取失败」的提示，`SessionEditor` 的 `onRecordMissing`
  只有未挂卡传。合并 hook 时决定是否把它下沉成默认行为。

## 不做

UI 层的合并已完成：未挂卡面板现在是 `SessionEditor` 的薄包装，见
`docs/architecture/kanban-data.md`。这次只动数据层，不改行、草稿与弹窗。

## 其它已登记

- `SessionEditor` 的调用方差异开关（`showFilters` / `wideTime` / `initialLoading` /
  `onRecordMissing`）会继续增加；下一次新增变体前先考虑拆成变体或把行配置收进
  一个对象，不要继续加 flag。
- `UnassignedSessionSummary` 与 `SessionSummary` 字段重复（前者多 `appCount`、
  少 `efficiency`），可复用后者。
- `UnassignedPanel` 与 `ProjectlessSessionsPanel` 的 `applyEdits` 都用空函数兜底，
  漏接时会「保存成功但不更新 store」；应改成必填，测试补一个 `jest.fn()`。
- 三份分页 hook 结构接近但门控不同：卡片会话与未挂卡用 `loadedFor`，无项目用
  `enabled` 加布尔 `loaded`。合并成 `usePagedSessions` 前先统一门控语义。
- 保存后 `applyEdits` 的 revision bump 与 `onSaved` 各查一次首页；`applyEdits`
  改成必填后可以删掉 `onSaved` 省这一次。
