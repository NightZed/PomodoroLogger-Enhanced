# 01: 记录优化前的测试耗时基线

**What to build:** 在改动任何测试结构之前，采集并记录当前重交互测试的耗时基线：四个带文件级 90 秒超时的看板编辑器相关套件（`CardEditor.labels`、`CardEditor.marks`、`BoardEditor.marks`、`Kanban.form`）各用例耗时与套件总耗时、全量测试墙钟时间，以及当前注入的 CSS 规则规模等上下文。基线落在本次 spec 目录下，供后续每张优化票对比收益与判断是否触发评估条件。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] 在 `.scratch/test-suite-performance/baseline.md` 记录基线：采集日期、本地机器与命令（现有 JUnit 输出与本地并行运行）
- [ ] 列出四个重套件每个用例的耗时（中位数与最大值）与套件总耗时
- [ ] 记录全量 `pnpm test` 的墙钟时间，并注明与 spec 中 2026-12-31 数据是否一致
- [ ] 记录当前注入的 CSS 规则数与体积量级（用于解释带名称角色查询的成本）
- [ ] 确认带 90 秒文件级超时的套件清单为四个（若实际更多，一并记入）
- [ ] 不修改任何测试、产品代码或全局超时配置
