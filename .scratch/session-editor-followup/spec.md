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
