# 03: findSync 限制与现有调用迁移

**What to build:** 会话落库中唯一的 `findSync` 重复检查改为只查 `_id` 的读取，重复 `_id` 仍被拒绝；主进程源码调用 `findSync` 时 lint 以 `error` 失败，错误信息指向 `idsSync` / `findFieldsSync` 与数据层文档。

**Blocked by:** 01（ESLint 规则自测接缝与 antd 导入限制升级）

**Status:** ready-for-agent

- [ ] 会话落库的重复 `_id` 检查改为只查 id 的读取（`idsSync`），重复 `_id` 仍被拒绝，正常写入与看板 / 卡片记账行为不变
- [ ] 主进程源码调用 `findSync` 报 `error`，错误信息指向 `idsSync` / `findFieldsSync` 与数据层文档
- [ ] 规则自测：`findSync` 调用报 `error`，`idsSync` / `findFieldsSync` 不报错
- [ ] 会话落库现有测试通过，`pnpm lint` 通过
