# 卡片番茄钟会话管理

状态：已实现（2026-12-05），待归档到 `docs/architecture/`

## 背景

卡片编辑器里的「实际用时」可以手动修改，但手动改只影响卡片自己的显示，不参与任何统计。
该字段本身（`spentTimeInHour.actual`）由会话累计维护：番茄结束、会话改挂、卡片跨板移动都会重算，
卡片正面的「已用 / 剩余」也靠它，因此**只删除手动编辑入口，不删除字段**。

把这一列替换成「番茄钟数量 + 已用时间 + 管理入口」，管理入口打开一个会话列表，
可以查看、改卡、取消挂卡、改项目、删除会话。

三处会话管理的能力统一：

| 入口       | 范围             | 项目列 | 卡片列 | 删除 | 加载方式        |
| ---------- | ---------------- | ------ | ------ | ---- | --------------- |
| 历史页     | 某一天的会话     | 有     | 有     | 有   | 一次性（一天）  |
| 卡片会话   | 某张卡片的会话   | 有     | 有     | 有   | 100 条 + 加载更多 |
| 未挂卡面板 | 某看板未挂卡的会话 | 有（新增） | 有 | 有 | 100 条 + 加载更多 |

## 数据与 IPC

### 摘要模型

```ts
interface SessionSummary {
    _id: string;
    startTime: number;
    spentTimeInHour: number;
    efficiency?: number;
    boardId?: string;
}
```

列表只用摘要（`apps` 明细不参与列表）。Sankey 需要完整记录时按 id 读，
与未挂卡面板现有做法一致。

### `listCardSessions`

```
input:  { cardId: string; offset?: number; limit?: number }
output: { total: number; sessions: SessionSummary[] }
```

- 读卡片 `sessionIds`（去重），按 id 批量查会话摘要；
- 跳过已经不存在于 `sessionDB` 的悬空 id（数据修复负责清理，查询不崩）；
- 按 `startTime` 倒序（最近的在前），`total` 是实际存在的会话数；
- 默认 `limit = 100`，上限与未挂卡查询一致。

### `listUnassignedSessions` 增加 `offset`

现有实现是「全量计算 + 切片」，加 `offset` 只改切片起点，`total` 语义不变。
渲染层每批 100 条，累计追加。

## 组件结构

```
components/SessionEditor/SessionEditor.tsx     通用列表：行、草稿、筛选、选择器、保存、加载更多
History/SessionDayEditor.tsx                   包装：connect + 日期标题 + records
Kanban/CardSessions/CardSessionsDialog.tsx     包装：connect + useCardSessions + 卡片标题
Kanban/Board/UnassignedPanel.tsx               保留自己的操作模型，补项目列与加载更多
```

`SessionEditor` 的 props：

```ts
{
    open: boolean;
    title: string;
    sessions: SessionSummary[];      // 只增不减：加载更多时追加
    boards: KanbanBoardState;
    cards: CardsState;
    applyEdits: (result: SessionEditsResult) => void;
    chooseRecord: (record: PomodoroRecord) => void;
    loadRecord?: (id: string) => Promise<PomodoroRecord | undefined>;
    hasMore?: boolean;
    loadingMore?: boolean;
    remaining?: number;
    onLoadMore?: () => void;
    onClose: () => void;
    onSaved: () => void;
}
```

- 草稿按 id 合并：`sessions` 追加时只补新行，已有行的勾选/改卡/删除状态保留；
  弹窗每次打开时重建。
- 点圆点：`loadRecord` 存在时按需读，否则用 `sessions` 里已有的完整记录（历史页）。
- 底部：`hasMore` 时显示「加载更多（还有 N 条）」，点击追加。
- 改项目跨板时清空 `cardId`（沿用现有规则）。

## 交互

### 卡片编辑器第二列

```
实际用时   ● 12   01h 30m   [管理图标]
```

- `PomodoroDot num={card.sessionIds.length}`；
- `formatTime(card.spentTimeInHour.actual)`，与卡片正面 / 总览项目卡同一格式化函数；
- 图标按钮打开会话弹窗（`aria-label` + `Hint`），创建卡片时整列不显示（保持现状）；
- 删除：`actualTime` 表单字段、锁按钮、`isEditingActualTime`、保存时的 `setActualTime`；
- 删除 `Card/action.ts` 的 `setActualTime`（action + reducer + 测试）；
- 初始化 effect 改为只在弹窗打开时写表单：会话保存会更新 store 里的卡片，
  现在以 `card` 为依赖会把用户正在编辑的标题/内容重置。

### 卡片会话弹窗

- 标题：`番茄钟会话 · <卡片名>`；
- 能力：勾选、批量改卡（同看板）、取消挂卡（选「无卡片」）、批量改项目、删除、Sankey；
- 保存走 `applySessionEdits`，成功后刷新卡片（`sessionIds`/`actual`）与未挂卡计数。

### 未挂卡面板

- 行网格增加项目列（当前看板名，点开 `ProjectPicker`）；
- 草稿行记录 `boardId`；跨板改项目后 `cardId` 清空；
- 保存的编辑里带上 `boardId`；保存后该行从当前看板的未挂卡列表消失；
- 列表改为每批 100 条 + 底部「加载更多」，累计追加，草稿不丢；
- 全选只作用于已列出的行。

## 文案

新增：

- `kanban.cardEditor.manageSessions`：管理番茄钟会话
- `kanban.cardSessions.title`：番茄钟会话 · {card}
- `history.sessionEditor.loadMore`：加载更多
- `history.sessionEditor.loadMoreRemaining`：加载更多（还有 {count} 条）

删除：`kanban.cardEditor.toggleActualTime`、`kanban.cardEditor.actualTime`。
保留：`kanban.cardEditor.actualSpentTime`（label 不变）。

## 测试

- 主进程：`listCardSessions` 的排序、分页、`total`、悬空 id；`listUnassignedSessions` 的 `offset`。
- `SessionEditor`：加载更多追加且保留草稿、改项目清卡、取消挂卡、删除提交。
- 历史页：现有 `SessionDayEditor.test.tsx` 必须全部继续通过（包装层不改变行为）。
- 卡片编辑器：第二列显示数量与耗时、没有可编辑输入、按钮打开弹窗、会话保存后表单不重置。
- 未挂卡：项目列、改项目后保存带 `boardId`、加载更多。

## 不做

- 不删除 `spentTimeInHour.actual` 字段，不改主进程的累计逻辑。
- 不改历史页「按天」的范围与一次性加载。
- 不引入虚拟列表；列表上限按批次控制。
