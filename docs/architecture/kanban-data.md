# 看板数据：删除、隐藏、会话归属与修复

> `AGENTS.md` 的「看板数据」区域详情。改删除、隐藏、会话归属、卡片移动或「检查并修复数据」前先读这里；渲染与窗口化在 `kanban.md`，「一番茄一卡」和今日列表缓存在 `session.md`。

## 引用方向

- `board.lists[] → list.cards[] → card.sessionIds[] → sessions._id`
- `moves` 记录卡片在列表之间的历史位置（`fromListId` / `toListId`），用于旧卡片完成时间回填与日志计数；导入合并的位置由用户在冲突弹窗选择，不再靠 `move` 链自动放回。
- 设置页有两个入口：「导入数据」用所选文件**替换**当前全部数据；「合并数据」先预览冲突，有冲突时由用户选择后再写入，无冲突时跳过冲突弹窗直接按默认选择写入。合并模式只增整体实体（本地独有保留），仅导入侧存在的看板/列表/卡片/番茄按组默认并入；有冲突打开弹窗时可整组跳过，无冲突时全部按默认并入。
- 卡片**没有** `boardId`，看板归属来自 `list.cards → board.lists`；会话自己有 `boardId`（看板），卡片归属则由 `sessionIds` 反向引用。
- 删除、合并、导入、修复都以这张图为约束：删一行不收回引用就会留下孤儿，而孤儿正是每次导入都要重播的警告来源。

## 删除：级联、单事务

`deleteKanbanItems({ cards?, lists?, boards? })`（`src/main/db/kanbanDeletion.ts`）在一次 `runInTransaction` 里展开净集合（板 → 列表 → 卡片），删除卡片、列表、看板与相关 `move` 行，把删掉的 id 从存活列表的 `cards` 和存活看板的 `lists` 里摘掉，返回受影响行的终态，渲染层用 `applyKanbanDeletion` 一次覆盖三个 slice。

**`sessions` 不动，看板汇总也不动。** `spentHours` / `relatedSessions` 是这个看板的全部会话，删卡只让会话失去卡片归属（变成「未挂卡」）。不要按被删卡片的 `actual` 扣减、也不要把「只被这张卡引用」的会话从 `relatedSessions` 摘掉——那会让看板总时长比历史页少，删一次卡数字就变一次。

删看板会让它的会话 `boardId` 悬空，历史页显示 `Unknown board`；在意历史就用隐藏。删当前聚焦的看板要清 `timer.boardId`，计时中提示「本次会话将记为无看板」。

`focused` / `done` 列表仍然不能删。

## 隐藏：可逆的软删除

`KanbanBoard.hidden`（默认 `false`）。`schema.ts` 用补列逻辑加一列，旧库自动升级；读取一律 `!!hidden` 归一化，不校验类型（错类型最多退化成可见，不值得拒绝整个导入文件）。

导出/导入随 `doc` 列自动携带；合并时**已存在的看板保留本地的 `hidden`**，本地没有的看板才采用文件里的值——隐藏是本地视图偏好，不该被一次导入重置。

生效点：

- 看板总览按「活跃 / 已隐藏」两档筛选，**不混排**；隐藏板在自己的组内参与排序，`pin` 仍置顶。
- `FocusSelector` 过滤隐藏板；当前 `timer.boardId` 指向刚隐藏的板时清空并 toast。
- 历史页的看板筛选保留隐藏板并标「已隐藏」，看板名解析仍然认它，不会变成 `Unknown board`。

编辑弹窗里的「隐藏 / 显示」是草稿：点击只改本地值，保存才写库，取消丢弃。按钮用默认描边而不是 `danger`——它不是破坏性操作。

## 会话的两种归属

| 状态           | 条件                                             | 界面                                                      |
| -------------- | ------------------------------------------------ | --------------------------------------------------------- |
| 正常           | `boardId` 有效，且至少一张卡的 `sessionIds` 含它 | 无提示                                                    |
| 有看板、未挂卡 | `boardId` 有效，但不在任何 `card.sessionIds`     | 历史按天弹窗的「未挂卡」筛选、看板页「未挂卡的番茄」      |
| 无看板         | `boardId` 缺失或悬空                             | 历史页 `Unknown board`；总览的 inbox 入口；导入报告的「无看板的番茄」 |

看板总览卡的「已花时间」读 `board.spentHours`（会话级汇总），不是卡片 `actual` 之和；剩余估算仍按卡片求和，因为估算写在卡上。两个口径不同是故意的：未挂卡的番茄仍然属于这个看板，只是在卡片上找不到。

## 事后改归属

`applySessionEdits`（`src/main/db/sessionEdits.ts`）一条事务，顺序固定：删除 → 解绑（改看板或 `cardId: null`）→ 改 `boardId` → 挂卡 → 扣减/累加卡片 `actual` → 重算受影响看板。任一条校验失败整批回滚，弹窗保持打开。

- 目标卡必须与会话最终的 `boardId` 同看板；无看板的会话要先改看板才能挂卡。
- **唯一归属**：挂到目标卡之前，先从其他所有卡的 `sessionIds` 移除，并按 `spentTimeInHour` 扣减那些卡的 `actual`。
- 看板汇总按**会话**迁移：只换卡不动汇总；改看板、删除记录要旧板移除并扣减、新板加上。
- 返回受影响卡片与看板的终态，渲染层 `applySessionEditsResult` 整体覆盖；保存后必须失效 History 聚合与 Timer 今日列表（`applySessionEditsAndRefresh` → `refreshSessionDerivedViews`），否则删掉的记录还留在日历和今日圆点上。
- 同一张卡上的重复引用按出现次数扣减；清空看板用 `$unset` 而不写 `boardId: null`——历史与聚合都按「字段不存在」判断，`null` 是半合法值。
- 存量脏数据里一条会话可能被多张卡引用；这里只保证**新数据**不再产生重复，存量不会自动收敛。

## 卡片跨看板移动

卡片没有 `boardId`，看板归属来自列表；卡片里的每条会话却各自带 `boardId`。只改列表引用会得到「卡片在新看板、番茄仍算旧看板」，所以移动卡片要连会话一起迁移。

`moveCardToBoard(cardId, targetListId)`：

1. 校验源/目标列表与看板；目标列表不能等于源列表。
2. 从源列表移除、追加到目标列表末尾；写一条 `move`，保留卡片移动历史（合并位置不依赖它自动裁决）。
3. 目标列表是该板的 `doneList` 时盖 `completedTime`，移出保留原值。
4. 对卡片里的每条会话：先从其他卡片解绑并扣减 `actual`，再改写 `boardId`。
5. 跨板时按**会话**把时长和 id 从源板汇总移到目标板，不按卡片重算。
6. 返回终态，渲染层 `applyCardMove` 覆盖。

UI 是两步（选看板 → 选列表）共用一个 `AppModal`（`BoardListPicker`）。**不要做成两个弹窗接力**：两次 `open` 变化落在同一次 commit，旧遮罩还没卸载、新遮罩已经完全不透明，背景会先变深再落回来。两个 body 同高（`DIALOG_BODY_HEIGHT`），按钮行放进 body 自己渲染——第二步要读 body 内的选中列表，交给 Modal footer 就得把选中态提升出去，父子两边各推一次默认值。

跨板移动同样要 `refreshSessionDerivedViews`（`moveCardToBoardAndRefresh`）：它会改写会话的 `boardId`。

## 拖动事务化

跨列表拖动走 `moveCardInBoard`（`src/main/db/cardDrag.ts`），一个事务写源列表、目标列表和 `move`。三次独立写在崩溃时会留下既不在源列表也不在目标列表的卡片。

- 同列表只重排：不写 `move`、不盖 `completedTime`。
- 目标列表是 `doneList` 时盖 `completedTime`，移出保留原值。
- 两个列表必须同板；只有一方能解析到看板时（旧数据）放行，避免拖不动。
- 渲染层先乐观更新，成功后用事务返回的行整体覆盖；失败重新拉取并 toast，不做反向拼接。
- `resolveDragIndexes` 由 reducer 与 thunk 共用：搜索过滤下的可见索引只换算一次。`toIndex` 是「移除后插入位置」，越界收敛到 `[0, length]`。

## 导入合并（冲突选择）

### 两个入口

- **导入数据**（`IpcEventName.ImportData`）：校验文件后直接替换五张表，写之前仍生成备份；不走合并器，也不产生合并冲突。
- **合并数据**（`PreviewMergeData` → 冲突弹窗 → `ApplyMergeData` / `CancelMergeData`）：预览阶段只读不写库；预览没有冲突时不打开冲突弹窗，直接按默认选择（导入文件独有的数据组全部并入）调用 `ApplyMergeData` 写库；有冲突时由用户确认所有冲突后主进程才按选择生成最终数据并整库写入。

### 合并规则

- 整体实体：本地独有的保留、不删除；仅导入侧独有的按看板/列表/卡片/番茄四组默认并入；有冲突打开弹窗时用户可整组跳过（卡片跳过会从列表移除，列表跳过会从看板移除，番茄跳过不让新卡片引用）；无冲突时不弹窗，全部按默认并入。
- 两边都有的实体，所有可见差异都是冲突，由用户逐项选本地或导入侧：
  - 卡片位置（含未放入列表）；
  - 卡片字段 `title` / `content` / `estimated` / `labels` / `createdTime` / `completedTime`；
  - 番茄挂卡归属（含一边未挂卡）；
  - 已有番茄除 `_id` / `boardId` 外的字段；
  - 未挂卡番茄的 `boardId`；
  - 列表标题、两边共有卡片的列表内顺序；
  - 看板 `name` / `description` / `doneList` / `focusedList` / `cardView` / `pin` / `distractionList`。
- 看板 `createdTime` 取较早值、`lastVisitTime` 取较大值、`hidden` 保留本地；看板 `lists` 取并集并按用户选择过滤被跳过的列表。
- 合并结果中一个番茄最多归属一张卡（新合并产生的引用按用户选择唯一归属）；卡片 `spentTimeInHour.actual` 按最终 `sessionIds` 与合并后会话记录重新求和。
- 跨看板移动卡片（或用户在位置冲突中选择了另一看板的列表）后，卡片上仍存在的会话 `boardId` 跟随卡片最终所在看板；最后 `setBoardInfo` 按最终会话记录重算每个看板的 `spentHours` / `relatedSessions`。
- `move` 行按 `cardId + fromListId + toListId + time` 整行去重取并集，按时间升序（同时刻用固定字典序），不再做链式丢弃；不再自动产生 `rehomed`（保留字段为兼容报告显示）。
- 渲染层冲突弹窗按类别显示，每条冲突提供本地/导入文件单选与类别批量按钮；未决定完所有必选冲突前确认按钮禁用，取消调用 `CancelMergeData` 且不改数据。

## 按天管理、未挂卡面板与选择器

**按天管理**（`History/SessionDayEditor.tsx`）是 `components/SessionEditor` 的包装层：草稿 + 保存，删除是标记（行灰化 + 删除线，可取消）。改看板会清空该行卡片；批量设置卡片要求选中记录同属一个看板。有未保存改动时关闭要 `feedback.confirm`。保存成功后 History 与 Timer 一起刷新。行不是本地数组，而是由 `sessions` + 草稿差量派生：列表被替换（换卡片、重新加载）时旧行不会残留，加载下一页时草稿不丢；`listKey` 变化会清空草稿。

**卡片会话**（`Kanban/CardSessions/`）从卡片编辑器的「实际用时」列打开：列内显示番茄圆点数量与已用时间，按钮进入该卡片的会话列表。数据来自 `listCardSessions({ cardId, offset, limit })`：读卡片 `session_ids`、投影列表需要的摘要（`apps` 不进列表，桑基图按 id 再读）、按 `startTime` 倒序，会话表里已不存在的悬空 id 跳过。每批 100 条，底部「加载更多」。列表已限定在一张卡内，所以不显示「全部 / 未挂卡 / 无看板」筛选；首屏未返回时显示加载占位，不把「这张卡片还没有番茄」先亮出来；首屏读取失败显示读取失败文案。

**看板页「未挂卡的番茄」**（`Board/UnassignedPanel.tsx`）是同一个 `SessionEditor` 的薄包装，不再自带草稿与行实现：只把数据、标题、`formatDayTime` 与空态文案交给它，其余行为（草稿、看板/卡片选择器、放弃确认、保存后关闭）与另外两处一致。看板列可改（跨板会清空卡片），批量设置卡片跟随草稿里的看板，不再固定在当前看板。数据来自 `listUnassignedSessions({ boardId, offset, limit })`：用 `cards.session_ids` 建集合、查 `sessions WHERE board_id`、做差集；总数单独返回，列表每批 100 条，超出时底部「加载更多」。摘要要带 `boardId`：草稿靠它判断看板是否真的改了，缺了它「改回原看板」会被当成一次修改。**`boardId` 必须进 `findHistory` 的字段列表**：它在最后会用内存匹配器再过一遍投影后的文档，没选中的查询字段会让所有行被过滤掉。

**无看板的番茄**（`Board/BoardlessSessionsPanel.tsx`；界面上一条会话叫「番茄」，这里指 `boardId` 缺失或悬空的会话）从看板总览右上角的 inbox 按钮打开：同一个 `SessionEditor`，列出 `boardId` 缺失或指向已删除看板的会话。数据来自 `listBoardlessSessions({ offset, limit })`：读全部会话、排除仍被卡片计数的、保留没有有效看板的，按时间倒序，每批 100 条。给一行选一个看板后保存，会话进入那个看板的未挂卡列表；这是这些会话唯一的跨天入口。按钮计数只在总览查询，选中任一板时 `enabled` 为 false。

**分页**统一走 `SessionEditor/usePagedSessions`：三个 hook（卡片会话、未挂卡、无看板）只是它的薄包装，行、`total`、`loading`、`failed`、`hasMore` 都按 `listKey` 门控——换卡/换板/关闭时不会先闪上一份数据，首屏未返回时也不会显示空态。首屏失败落错误态；加载更多失败保留已加载的行（清空会连带丢掉草稿）；第一页（含 revision 刷新）还没落地时「加载更多」不发请求，否则会带着旧 offset 顶掉那次刷新。revision 刷新失败也按首屏失败处理（行会被清空），因为刷新替换的第一页已经不可信。保存后不再额外重查：`applyEdits` 必填，事务结果进 store 时 `unassignedRevision` 递增，hook 据此重读第一页。三处列表的行都是 `SessionSummary`；摘要的完整记录（含 `apps`）在点开桑基图时按 id 读，读不到时 `SessionEditor` 自己写 `data.log`（context 里带 `list` 说明来源）并提示，不再由调用点各传一份。

**选择器**：看板、卡片、列表都是弹窗而不是下拉（要承载搜索、排序与隐藏标记）。宽高走 `components/dialogLayout.ts` 的共享常量（`DAY_EDITOR_WIDTH` / `DIALOG_BODY_HEIGHT` / `DIALOG_BODY_MAX_HEIGHT`）——它们与按天弹窗只隔一次点击，尺寸不同会被读成窗口在跳。测试不要断言像素：jsdom 没有布局，写死 `860px` 只会钉住今天的设计。

看板选择器默认不提供「无看板」，只有会话编辑器在开发构建（`__DEV__`）里打开它：生产用户把一个会话放进没有看板的状态后，只能从总览的 inbox 入口或历史页把它找回来。

桑基图是全屏覆盖层（层序在 `components/layers.ts` 的 `LAYER` 里定，高于 `AppModal`）。Esc 用 document 捕获阶段处理并 `stopPropagation`，否则一次 Esc 既关图、又落到 rc-dialog 上触发弹窗的未保存确认。

## 检查与修复数据

设置 → 系统 → 数据管理 →「检查并修复数据」。**扫描与修复是两次独立调用**（`scanDataIssues()` / `repairData(payload)`）：中间隔着弹窗，期间新结束的番茄可能已经挂到卡片上，用扫描时的旧快照去删就会误删。

检查项：

- 应用时长不一致（只提示，不在此弹窗修复）：计数为 `appHours.over + under`（不含校准弹窗展示的 `missing`），固定在检查清单开头；`> 0` 时保留说明句与「去校准」按钮。
- 卡片，分「来自已删除的看板 / 列表」（被孤儿列表引用，默认勾选）与「不属于任何列表」（默认不勾，主要靠恢复）；
- 列表：没有任何 `board.lists` 引用的列表，默认勾选；
- 移动记录：`cardId` 或两个端点列表已不存在，按当前状态显示、按处理后的存活集合 `$nin` 删除；
- 悬空引用：`board.lists` / `list.cards` / `card.sessionIds` 里的死 id 与重复 id，按 owner 聚合，重复出现合并成 `id ×N`。
- 看板无效的番茄：`sessions.boardId` 缺失、为空或指向不存在的看板，且仍被某张卡片引用的会话（即导入报告的 `invalidBoard`）。弹窗按开始时间升序、每番茄一行显示：`id 时间 → 看板名 看板 id`。
  - 可自动修复：引用它的卡片中，位于活列表的卡片所属看板唯一时，把 `boardId` 对齐到该看板，同时把会话加入目标看板 `relatedSessions` 并累加 `spentHours`（幂等，已有记录不重复加；不改卡片，也不改番茄自身时长）。默认勾选，按番茄计数。
  - 需先处理卡片：卡片不在任何有效列表里、或同属不同看板时只读列出原因（来自已删除的看板 / 列表、不属于任何列表、多张卡片属于不同看板），出路是同一弹窗里的卡片组（恢复时经 `moveCardToBoard` 顺带对齐；删除后会话变为无看板，由看板总览处理）。
  - `boardId` 有效但与卡片所在看板不同的跨板错配不在此列，本轮不处理。
- 弹窗始终展示全部检查项：计数为 0 的组只显示 `标题（计数）`，不带说明、复选框或操作按钮；全部检查项全为 0 时在清单顶部显示「没有需要处理的问题」（`role="status"`），`intro` 只在卡片、列表、移动记录、悬空引用任一 `> 0` 时显示。「看板无效的番茄」为 0 时只显示区域标题，有内容时固定显示「可自动修复」「需先处理卡片」两个子组标题（子组为 0 只留标题）。

约束：

- 「被引用」只算**处理后仍存活**的列表；孤儿列表里的卡片不算引用。
- 不复用 `deleteKanbanItems`：它的级联是「删列表必删卡」，而这里删孤儿列表不能连带删掉同时被有效列表引用的卡片。
- 删卡要从所有列表移除它，删列表要从所有看板移除它，否则当场制造一条新的悬空引用。
- `moves` 表没有 `_id`，清理条件只能用 `cardId` / 端点列表的 `$nin` 存活集合。
- 修复只移除引用，不删卡片、列表或会话；删除不动看板汇总。看板无效番茄的对齐是例外：它只改这些会话的 `boardId` 并同步目标看板的 `relatedSessions` / `spentHours`，不触碰卡片与番茄时长；修复时会重新按当前卡片树校验可推断性（并排除同一次请求里要删除的卡片与列表），失效的 id 直接忽略。
- 恢复走 `moveCardToBoard`（会话的 `boardId` 要一起迁），不要往 `list.cards` 里塞 id。
- 「处理」一律弹确认窗口，只给分类计数；每组最多渲染 50 条，全选与处理始终作用于全部。

扫描只读需要的列（`idsSync` / `findFieldsSync`），原因见 `data.md`：2 万条会话上 `findSync` 一次约 1 秒，表现是点一下界面卡住、弹窗里的结果迟迟不出现。

## 已知取舍

- 删除不可恢复，没有回收站。
- 删看板让历史变 `Unknown board`，这正是隐藏存在的理由。
- 存量多卡引用会让卡片时长虚高；看板汇总按会话，不受影响。
- 旧版导入不是事务（先清表再并发插入），中途崩溃会留下「卡片有 `sessionIds`、会话表却是空的」；现在的导入与番茄落库都是单事务，见 `diagnostics.md` 与 `session.md`。
