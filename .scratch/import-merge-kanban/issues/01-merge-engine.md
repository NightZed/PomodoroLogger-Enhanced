# 01 合并引擎：冲突检测与按选择应用

Status: done

## 接缝

- 公共 API：`src/shared/dataMerger/dataMerger.ts` 导出的 `previewMerge(local, imported)` 与 `mergeWithChoices(local, imported, choices)`（名称可按实现微调，但必须保持纯函数、可序列化冲突、可单测）。
- 测试：`src/shared/dataMerger/__test__/dataMerger.test.ts`，用真实 `SourceData` 对象，不 mock 内部。

## 必做行为

1. **冲突检测**返回可序列化列表：`id`、`kind`、`entityId`、`label`、`field?`、`local`、`import`（字符串展示值），以及按类型统计的仅导入侧实体组 `optional: { id, kind, count }`。顺序稳定、不得依赖对象 key 的偶然顺序。
   - `card-position:<cardId>`：两边都有的卡片所在列表不同（含未放入任何列表）。
   - `card-field:<cardId>:<field>`：两边都有的卡片字段不同：`title`、`content`、`estimated`、`labels`、`createdTime`、`completedTime`。
   - `session-binding:<sessionId>`：两边都有的会话挂卡归属不同（含一边未挂卡）。
   - `session-field:<sessionId>`：两边都有的会话除 `_id`、`boardId` 外字段不同（整条记录选择）。
   - `session-board:<sessionId>`：两边都有且均未挂卡的会话 `boardId` 不同。
   - `list-title:<listId>`：两边都有的列表标题不同。
   - `list-order:<listId>`：两边都有的列表，共有卡片的相对顺序不同。
   - `board-field:<boardId>:<field>`：`name`、`description`、`doneList`、`focusedList`、`cardView`、`pin`、`distractionList` 不同。
   - `optional:boards|lists|cards|records`：仅导入侧存在的实体计数。
2. **按选择应用**：
   - `choices[id] = 'local' | 'import'`；缺省按 `'local'` 安全处理（UI 层保证必填）；optional 组缺省导入，`'local'` 表示跳过该组。
   - 仅本地实体保留；仅导入实体默认加入（按 optional 选择过滤）。
   - 卡片位置/列表顺序/挂卡按上述 spec「数据语义」重建；`card.spentTimeInHour.actual` 按最终引用重算。
   - 两边都有且未挂卡的会话项目按 `session-board` 选择；挂卡会话 `boardId` 跟随卡片最终所在看板。
   - 看板字段按冲突选择；`createdTime` 取较早、`lastVisitTime` 取较大、`hidden` 本地优先、`lists` 并集；看板汇总最后由会话重算（`roundHours`）。
   - `move` 行按整行身份去重并集，按 time 升序（同时刻用固定字典序），不再做链式丢弃；`rehomed` 为 `[]`。
3. 保留 `travelCards`；不再使用的 `DataMerger` / `MergeStats` / `getStats` 兼容壳移除，测试调用点改走 `mergeWithChoices`。
4. 现有 `case0..case3` 期望按新语义和新 API 更新；旧测试覆盖的 createdTime/completedTime/cardView/placement stats 改成对应的冲突/自动规则测试。

## 验收/回归测试

- 两边并发移动同一张卡：产生 `card-position` 冲突；选 local 落在本地列表，选 import 落在导入列表，另一侧位置不残留。
- 本地独有列表中的卡不被导入侧目标列表重复添加：两边位置冲突由选择决定，最终恰好在一个列表。
- 列表顺序冲突：共有卡顺序不同产生 `list-order`；选择导入顺序后共有卡按导入顺序，新增卡追加。
- 本地卡引用 s、导入侧 s 在另一张卡：产生 `session-binding`；选本地 s 只在本地卡，选导入只在导入卡，另一卡 `actual` 不含 s。
- 跨看板移动卡片（选导入位置）后会话 `boardId` 跟随目标看板，源看板 `spentHours` 减少、目标增加；选本地位置则仍留源看板。
- 会话字段不同产生 `session-field`；未挂卡项目不同产生 `session-board`；列表/看板字段冲突按选择覆盖。
- 仅导入侧四类实体计数正确；取消 optional 组后不写入对应实体且不破坏其余引用（卡片跳过会从列表移除、列表跳过从看板移除）。
- 同毫秒不同卡/重复 move 保留正确去重（整行身份键）。
- 每个不显然回归用例带 `// Regression:` 注释，写明防的事故。
