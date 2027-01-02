# 08: 文档、ADR、清理与 CI 验收

**What to build:** 把 happy-dom 全量切换的决策、垫片语义与维护边界沉淀到 ADR 和测试规范，清理旧评估目录，并在推送 / PR 后完成 CI 验收：CI 全量通过且 `Test` 步骤相对迁移前约 177 秒基线有可观测下降。

**Blocked by:** 07 切换默认测试环境并全量验证

**Status:** resolved

- [x] 新增 ADR：记录全量切换到 happy-dom 的决策、测试环境级垫片及原因（实施后为 11 个）、对第三方内部行为（happy-dom、`@rc-component/motion`、styled-components、DOMPurify、`@testing-library/dom` 等）的依赖、已知差异与例外（0 个）、升级回归要求、与 `jsdom-compat` / `setup-env` 的关系
- [x] 更新测试规范：默认测试环境、垫片与自测的位置 / 含义、新增测试按 happy-dom 编写的约定、遇到环境差异的排查路径（先定位是环境差异 / 写法问题 / 需要补垫片，再决定是否提例外）、例外记录规则、升级 happy-dom / antd / `@rc-component/motion` 等的回归清单、重新评估触发条件与本次实测数据
- [x] 检查并更新文档中仍以 jsdom 为默认 / 唯一测试环境的描述；保留历史评估记录的数据但不让当前状态表述过时
- [x] 删除 `.scratch/happy-dom-evaluation/` 与 `.scratch/happy-dom-migration-evaluation/` 两个旧评估目录（其他目录不动；两个目录已删除）；把本 spec 标为 resolved 并补 Outcome
- [x] `pnpm typecheck && pnpm lint` 通过（本票不涉及测试支撑改动，未复跑全量；跑了 `pnpm test test/happyDomCompat.test.ts` 快速 sanity）
- [ ] 推送 / PR 后 CI（ubuntu-latest + Node.js 26.x）全量 `pnpm test --ci` 通过，且 `Test` 步骤时长相对迁移前约 177 秒基线有可观测下降；记录迁移前后 CI 数据（若 CI 失败，按迁移规则修复或记录例外 / 回退；此项由推送后的人工验收 / 主流程确认）——**待推送后 CI 确认，尚未验证**

## Comments

2027-01-02（实现，提交见本分支实现提交）：

- 新增 `docs/adr/0002-happy-dom-test-environment.md`：背景（两轮评估数据与决策转换）、决策与 Considered Options、11 个测试环境级垫片清单（每个含原因、依赖的第三方 / 引擎内部行为与维护风险；对应 `test/happy-dom-compat.js` 第 1–11 段）、已知差异与 0 例外及例外流程、升级回归要求（按 `happy-dom` / `@happy-dom/jest-environment`、`antd` / `@rc-component/motion`、`styled-components`、`DOMPurify`、`@hello-pangea/dnd`、`@testing-library/dom`、主题入口、`jsdom-compat` / `setup-env` / `jest.config.js` 列出需回归的套件）、与 `jsdom-compat.js` / `setup-env.js` 的关系、原始评估记录的提交追溯（`517c085c`、`a96f19eb`、`1280669b`、`c09ddfc5`）与迁移实现提交（`7c11c8e0`、`e23ba74c`、`74f6a87a`、`40081796`、`41a75614`、`501c973d`、`873619d1`）。
- 更新 `docs/testing.md`：
  - 「重交互测试与查询成本」重组为现行说明 + 迁移前 jsdom 历史基线（保留单跑 / 全量表格与两轮评估数据，删除对 `.scratch/happy-dom-evaluation/`、`.scratch/happy-dom-migration-evaluation/` 的悬空引用，改为可用 `git log` / `git show <hash>` 追溯）+「全量切换到 happy-dom（现状）」（2027-01-02 本机单次观测：185 套件 / 1,818 用例、0 失败 / 0 跳过 / 0 例外、Jest 114.047 s、墙钟约 116 s、最重用例 3.147 s、最重套件 32.702 s；CI 数据待推送后确认）+「重新评估的触发条件」（按迁移后基线校准：CI `Test` 持续超过 3 分钟或单次超过 5 分钟、固定 4 核机器全量墙钟持续超过 180 秒、单用例达到 15 秒以上、测试数量明显增长；说明测量口径与阈值为基于本地单次观测的暂定值）。
  - 「测试运行环境」重写：默认 `@happy-dom/jest-environment`、`customExportConditions` 已删；列出 `test/happy-dom-compat.js`（11 个垫片）、`test/happyDomCompat.test.ts`（13 用例自测）、`test/jsdom-compat.js`（保留并叠在外层）、`test/setup-env.js` 等的位置与作用；新增「新增 / 迁移套件的约定」（默认按 happy-dom 写、失败先区分环境差异 / 写法问题 / 需补垫片再决定例外，不默默加 docblock）与「例外登记规则」（文件顶部 `/** @jest-environment jsdom */` + 原因 / 移除条件 + 登记表；当前 0 例外）。升级回归清单压缩为要点并指向 ADR 0002，不复制 ADR 全文。
  - 历史日期按实际提交与 `date +%F` 记为 2027-01-02（任务描述中提到的「2027-01-03 切换」与提交时间 `873619d1` 2027-01-02 19:10 +0800 不符，以实际为准）。
- 同步更新 `docs/architecture/kanban.md`、`kanban-data.md`、`renderer.md` 中仍以 jsdom 为唯一测试环境的表述（测试环境无布局；SVG 零布局由 happy-dom 垫片对齐）。
- 清理：`git rm -r .scratch/happy-dom-evaluation .scratch/happy-dom-migration-evaluation`；其他 `.scratch` 目录未动。仓库内 `docs/`、`src/`、`test/` 不再引用这两个目录；`.scratch/screenshot-retirement/spec.md`（既有 Out of Scope 历史记录）原仍提及这两个旧目录，后续审阅修复已在该 spec 中标注目录已删除并指向 `docs/testing.md` 与 ADR 0002。
- 验证：`pnpm typecheck`、`pnpm lint` 通过；`pnpm test test/happyDomCompat.test.ts` 通过（快速 sanity）。本票未改测试支撑与产品代码，按 `docs/testing.md`「本地验证范围」未复跑全量。
- 未做的验证：CI 验收（推送 / PR 后 `pnpm test --ci` 与 `Test` 步骤耗时对比）**待推送后 CI 确认**，尚未验证。
