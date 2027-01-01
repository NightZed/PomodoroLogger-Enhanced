# 06: 同步 CODING_STANDARDS.md 并完成全量验证

**What to build:** 全部自动检查落地后，更新 `CODING_STANDARDS.md`：把已自动化的条目从「机械类约束候选」移除，并在「已有自动化」逐条登记对应检查与执行位置；确认文档、ESLint 规则、自测与配置测试一一对应，再完成全量验证。

**Blocked by:** 01（ESLint 规则自测接缝与 antd 导入限制升级）、02（渲染层运行时边界规则与共享常量整理）、03（findSync 限制与现有调用迁移）、04（可访问性 jsx-a11y 最小规则集）、05（构建工具链契约测试）

**Status:** ready-for-agent

- [ ] `CODING_STANDARDS.md` 的「机械类约束候选」中已自动化条目全部移除，「已有自动化」逐条列出检查与执行位置
- [ ] 文档条目与 ESLint 规则 / 自测 / 配置测试一一对应，不存在文档列出但未实现或已实现未登记的检查
- [ ] 不把实现细节复制进 `AGENTS.md`；约束的原因与细节仍只在 `docs/architecture/` 单一来源
- [ ] 运行 `pnpm lint`、`pnpm typecheck`、相关配置测试与受影响测试均通过；按 `docs/testing.md` 的要求在实现收尾时跑全量 `pnpm test`
- [ ] 工作区没有与本次无关的改动
