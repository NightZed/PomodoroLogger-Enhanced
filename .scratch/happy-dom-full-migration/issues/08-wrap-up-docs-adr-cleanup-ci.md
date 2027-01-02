# 08: 文档、ADR、清理与 CI 验收

**What to build:** 把 happy-dom 全量切换的决策、垫片语义与维护边界沉淀到 ADR 和测试规范，清理旧评估目录，并在推送 / PR 后完成 CI 验收：CI 全量通过且 `Test` 步骤相对迁移前约 177 秒基线有可观测下降。

**Blocked by:** 07 切换默认测试环境并全量验证

**Status:** ready-for-agent

- [ ] 新增 ADR：记录全量切换到 happy-dom 的决策、4 个测试环境级垫片及原因、对第三方内部行为（happy-dom、`@rc-component/motion`、styled-components 等）的依赖、已知差异与任何 jsdom 例外、升级回归要求、与 `jsdom-compat` 的关系
- [ ] 更新测试规范：默认测试环境、垫片与自测的位置 / 含义、新增测试按 happy-dom 编写的约定、遇到环境差异的排查路径（先定位是环境差异 / 写法问题 / 需要补垫片，再决定是否提例外）、例外记录规则、升级 happy-dom / antd / `@rc-component/motion` 的回归清单、重新评估触发条件与本次实测数据
- [ ] 检查并更新文档中仍以 jsdom 为默认 / 唯一测试环境的描述；保留历史评估记录的数据但不让当前状态表述过时
- [ ] 删除 `.scratch/happy-dom-evaluation/` 与 `.scratch/happy-dom-migration-evaluation/` 两个旧评估目录（其他目录不动）；把本 spec 标为 resolved 并补 Outcome
- [ ] `pnpm typecheck && pnpm lint` 通过；如文档 / 清理涉及测试支撑调整，按影响面复跑相应测试或全量
- [ ] 推送 / PR 后 CI（ubuntu-latest + Node.js 26.x）全量 `pnpm test --ci` 通过，且 `Test` 步骤时长相对迁移前约 177 秒基线有可观测下降；记录迁移前后 CI 数据（若 CI 失败，按迁移规则修复或记录例外 / 回退；此项由推送后的人工验收 / 主流程确认）
