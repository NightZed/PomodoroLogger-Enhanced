# 07: 切换默认测试环境并全量验证

**What to build:** 把全库测试的默认 DOM 环境从 jsdom 切到 happy-dom，并证明既有测试语义不变：全量 `pnpm test` 通过、无删除 / 跳过用例、无放宽断言、无未记录例外；记录迁移后本地耗时以对比迁移前基线。

**Blocked by:** 02 修复 markdown / DOMPurify 清洗差异, 03 修复内联 style 颜色序列化差异, 04 修复动态样式 / 主题变量计算样式差异, 05 修复可访问树按钮角色缺失差异, 06 修复 Storage.prototype spy 差异

**Status:** ready-for-agent

- [ ] Jest 默认测试环境改为 `@happy-dom/jest-environment`；验证 `testEnvironmentOptions.customExportConditions` 在 happy-dom 下是否仍有必要，保留或删去并在反馈 / 注释中说明
- [ ] 确认现有测试环境支撑（`setup-env` 的 MessageChannel / ResizeObserver 兼容、`jsdom-compat` 的 `getComputedStyle` 包装）在 happy-dom 下正常，必要时条件化并保持 jsdom 例外套件可用
- [ ] 本地全量 `pnpm test` 在 happy-dom 下全部通过（记录套件与用例数；目标 0 个 jsdom 例外；如需例外，只能来自 02–06 发现且经用户同意的结论，并在文件顶部用 `@jest-environment jsdom` 标注原因）
- [ ] 不改全局 `testTimeout`（30 秒）、不新增文件级大超时、不删除 / 跳过用例、不放宽断言、不把查询改成 class / test id、不 mock 应用内部
- [ ] 记录本地全量墙钟、JUnit 最重用例耗时（确认 <30 秒）与迁移前基线对比（本地历史基线 300.7 秒、CI 基线约 177 秒）
- [ ] `pnpm typecheck && pnpm lint` 通过；在反馈中列出迁移后套件 / 用例数、耗时数据与任何例外
