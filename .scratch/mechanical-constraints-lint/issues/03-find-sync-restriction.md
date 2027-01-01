# 03: findSync 限制与现有调用迁移

**What to build:** 会话落库中用于重复检查的 `findSync` 改为只查 `_id` 的读取，重复 `_id` 仍被拒绝；对会话 repository 做缺少 `_id` 条件的 `findSync` 扫描时 lint 以 `error` 失败，错误信息指向 `idsSync` / `findFieldsSync` 与数据层文档。按 `_id` 精确或批量读取完整文档，以及非会话 repository 的 `findSync`，不受该规则限制。

**Blocked by:** 01（ESLint 规则自测接缝与 antd 导入限制升级）

**Status:** ready-for-agent

- [ ] 会话落库的重复 `_id` 检查改为只查 id 的读取（`idsSync`），重复 `_id` 仍被拒绝，正常写入与看板 / 卡片记账行为不变
- [ ] 会话 repository 缺少查询参数、空查询或不含 `_id` 条件的 `findSync` 调用报 `error`，错误信息指向 `idsSync` / `findFieldsSync` 与数据层文档
- [ ] 按 `_id` 精确 / 批量读取完整文档（现有数据编辑与时长校准调用）不报错；`idsSync` / `findFieldsSync` 与非会话 repository 的 `findSync` 不报错
- [ ] 规则自测覆盖以上正反样例，并断言严重级别为 `error`
- [ ] 会话落库现有测试通过，`pnpm lint` 通过
