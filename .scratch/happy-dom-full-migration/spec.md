# happy-dom 全量切换

Status: resolved

## Problem Statement

测试环境的耗时问题已经确认（`docs/testing.md`「重交互测试与查询成本」）：jsdom 下带可访问名称的角色查询会对每个候选重算样式级联，2027-01-02 本地全量 `pnpm test` 约 300.7 秒（4 核满载）、CI `Test` 步骤约 3 分钟。

两轮受控评估（原报告 `.scratch/happy-dom-evaluation/report.md`、`.scratch/happy-dom-migration-evaluation/report.md` 已随迁移收尾删除，可从 git 历史提交 `517c085c`、`1280669b` 等追溯，关键数据见 `docs/testing.md`「重交互测试与查询成本」）证明 happy-dom 能大幅降低这部分成本：在当时的 4 个测试环境级垫片下，17 个 DOM 较重候选套件 306 用例全部通过，套件耗时之和 833.1 秒 → 211.4 秒（约 3.9 倍）；全量 dry-run 180 / 187 套件通过，本机墙钟约 116.6 秒。

但评估结论只是「部分迁移可行」，没有直接迁移。截图功能退役（`screenshot` 套件及其 `HTMLMediaElement.srcObject` 差异）与 CI / 本地 Node.js 26 统一已先行合入（`9e12ad43`、`0624cf19`、`616a7c08`），全量 dry-run 中剩余 5 类差异待解决：

- markdown / DOMPurify 清洗结果与 jsdom 不同（`formatMarkdown` 5 个用例、`Card` 10 个用例失败；安全相关，根因未查）
- 内联 `style` 颜色序列化（`BoardTimeline` 1 个用例）
- 动态样式 / 主题变量计算样式（`WindowControls` 1 个用例）
- 可访问树中按钮角色缺失（`Search` 4 个用例）
- `Storage.prototype` spy 不生效（`UserGuide/actions` 1 个用例）

用户希望测试默认只维护一个 DOM 环境，即把所有测试从 jsdom 切换到 happy-dom，而不是长期保留两套环境的混合状态。

## Solution

把全库测试的默认 DOM 环境从 jsdom 切换为 happy-dom：

1. 先调查并解决评估中剩余 5 类差异的根因；每项差异都必须在不改产品代码、不放宽或删除断言、不 mock 应用内部的前提下解决。若某项无法满足，停下来回到用户重议，不擅自改测试语义。
2. 把初始 4 个测试环境级垫片整理为共享测试支撑（差异修复阶段再新增 7 个，最终 11 个，清单见 ADR 0002），并加一份语义自测（守护垫片行为，类似现有测试环境自测的做法），在测试规范的「重交互测试与查询成本」与 ADR 中记录垫片原因及对第三方内部行为的依赖。
3. 将 Jest 默认测试环境切到 happy-dom；确有无法无损迁移的套件时，在文件顶部以 `@jest-environment jsdom` 标注为例外并记录原因，目标例外数为 0。
4. 更新测试规范与 ADR，清理旧的评估参考目录。
5. 推送 / PR 后在 CI（ubuntu-latest + Node.js 26.x）全量验证；CI 全绿且 `Test` 步骤相对迁移前基线约 177 秒（2027-01-02 master 运行 53280873869）有可观测下降，才算迁移完成。若 CI 出现失败，修复或把对应套件退回 jsdom 并记录。

前置条件已完成：CI 测试、构建与发布工作流及本地开发已统一使用 Node.js 26.x（提交 `616a7c08`）；截图功能的退役已合入（提交 `9e12ad43`、`0624cf19`），`screenshot` 套件与相关差异已移出范围。

## User Stories

1. 作为维护者，我希望全库测试默认只使用一个 DOM 环境（happy-dom），以便不必长期维护 jsdom 与 happy-dom 两套环境的差异。
2. 作为维护者，我希望本地全量测试和 CI `Test` 步骤因 happy-dom 明显变快，以便缩短本地反馈和 PR 等待时间。
3. 作为实现子代理，我希望在改默认环境之前先拿到剩余 5 类差异的根因与修复方案，以便判断每一类能否无损解决。
4. 作为审阅者，我希望修复差异时不改产品代码、不放宽断言、不删除或跳过用例、不 mock 应用内部模块，以便测试判别力不退化。
5. 作为审阅者，我希望看到「全量切换不改变既有测试语义」的证据（如故意写错的断言仍会失败），以便确认 happy-dom 没有把断言变弱或变恒真。
6. 作为维护者，我希望测试环境级垫片（初始 4 个基础垫片 + 差异修复新增 7 个，最终 11 个）集中在一个共享测试支撑中，并被一份自测守护，以便知道它们当前提供了什么语义保证。
7. 作为未来的贡献者，我希望文档与 ADR 说明为什么隐藏 `AnimationEvent` / `TransitionEvent`、为什么补 doctype、为什么让 SVG 布局属性返回 0、为什么对 `getComputedStyle` 的颜色做归一化，以便升级依赖时知道风险在哪里。
8. 作为未来的贡献者，我希望文档说明这些垫片依赖 happy-dom、`@rc-component/motion`、styled-components 的哪些内部行为，以及升级时要回归哪些测试，以便安全升级。
9. 作为维护者，我希望某个套件若确实无法迁到 happy-dom，可以在文件顶部显式标注 `@jest-environment jsdom` 并说明原因，以便例外可追踪且可逐步清除。
10. 作为贡献者，我希望测试规范写明默认环境为 happy-dom、垫片含义、例外登记规则与重新评估触发条件，以便新增测试默认按新环境编写。
11. 作为贡献者，我希望新增测试在无法通过时能按清晰的排查路径处理（是 happy-dom 差异、测试写法问题还是需要补环境垫片），而不是默默加一个 docblock 回到 jsdom。
12. 作为 CI 维护者，我希望在 PR 上由 CI 验证 Node.js 26.x + ubuntu-latest 下的全量测试，而不是只在本地 Windows 验证，以便确认环境差异已经收敛。
13. 作为 CI 维护者，我希望迁移完成后 CI 的 `Test` 步骤时长有可复核的对比记录（迁移前后同口径），以便确认收益真实存在。
14. 作为维护者，我希望 `happy-dom` 与 `@happy-dom/jest-environment` 只作为开发依赖加入并固定到评估版本附近（lockfile 锁定），以便生产构建不受影响。
15. 作为维护者，我希望旧的评估参考目录在迁移落地后被删除，而关键数据已写入测试规范与 ADR，且可用 git 历史追溯原始报告，以便 `.scratch` 保持整洁。
16. 作为审阅者，我希望迁移不修改全局 `testTimeout`（仍为 30 秒），以便超时约束不被悄悄放宽。
17. 作为维护者，我希望 `screenshot` 套件及其 `srcObject` 差异已随截图功能退役移除，而不是为它写环境垫片，以便不为已删除的功能保留兼容代码。
18. 作为贡献者，我希望 `test/jsdom-compat.js` 等现有测试支撑在 happy-dom 下继续生效或按需调整，且其修改有测试或说明，以便现有 jsdom 例外套件仍能通过。

## Implementation Decisions

- **依赖**：`happy-dom` 与 `@happy-dom/jest-environment` 加入 `devDependencies`，版本写法 `^21.0.4`（实际解析版本由 `pnpm-lock.yaml` 锁定，与仓库其他 devDependencies 的 `^` 风格一致）；不加入生产依赖。评估版本为 `21.0.4`。
- **默认环境**：Jest 配置的 `testEnvironment` 由 `jsdom` 改为 `@happy-dom/jest-environment`；`testEnvironmentOptions` 中 `customExportConditions` 在 happy-dom 下是否仍有意义，实现时验证后决定保留或删除并在文档说明。
- **例外策略**：目标例外为 0。若某套件经调查确认无法在不改产品代码、不放宽断言的前提下通过，在该测试文件顶部使用 `@jest-environment jsdom` 标注，并在测试规范或注释中记录原因；每次例外都要在 spec/实现票的反馈中说明。
- **共享垫片（初始 4 项基础垫片；差异修复阶段按剩余 5 类差异新增 7 个，最终 11 个，完整清单见 ADR 0002；均为测试环境级，不涉及产品代码与断言）**：
  1. 从 `window` 及其原型链隐藏或移除 `AnimationEvent` / `TransitionEvent` 构造器，让 `@rc-component/motion` 按与 jsdom 相同的方式把 CSS 动效视为不支持、动效同步完成。
  2. 文档缺少 doctype 时补入 HTML5 `<!DOCTYPE html>`，保持与浏览器 / jsdom 一致的文档模式（`@hello-pangea/dnd` 依赖该检查）。
  3. 为 `SVGElement.prototype` 的布局相关属性（`clientWidth` / `clientHeight` / `offsetWidth` / `offsetHeight` / `scrollWidth` / `scrollHeight`）在缺失时提供返回 0 的 getter（jsdom 布局为零值，happy-dom 返回 `undefined` 导致尺寸计算出 `NaN`）。
  4. 包装 `getComputedStyle`，把颜色属性的 hex 规范化为 `rgb()` / `rgba()`，与 jsdom / 浏览器的计算样式颜色序列化一致。

  后续差异修复新增的第 5–11 项（`Node.prototype.nodeName`、`NodeIterator`、`IntersectionObserver`、内联样式颜色、主题 CSS 变量、选择器缓存失效、`Storage` 原型对齐）及原因见 ADR 0002。
- **垫片归属**：初始 4 个垫片与后续新增的 7 个垫片集中到一个共享测试环境支撑文件中加载（最终 11 个）；讨论过垫片在 jsdom 例外套件下是否生效，实现时需保证在 jsdom 下行为等价、无副作用（jsdom 本身即无动画事件、有 doctype、零布局、rgb 序列化；部分垫片在 jsdom 下仍会包装同名原型但值等价透传），如有冲突再按环境条件化。
- **垫片自测**：新增一份测试环境支撑自测，验证垫片的可观察语义（初始 4 个：动画事件构造器不可用、doctype 存在、SVG 布局为 0、`getComputedStyle` 颜色返回 `rgb()` 形式；后续差异修复的 7 个：清洗相关行为、内联样式颜色、主题变量、缓存失效、Storage 等），并避免把垫片行为绑定到过细实现。
- **剩余差异的调查与修复范围**：
  - markdown / DOMPurify 清洗差异（安全相关）：必须先查清根因，确认是 happy-dom 的 DOM 行为差异还是 DOMPurify 的能力检测差异；修复方案不得放宽清洗断言、不得跳过这些安全用例。
  - 内联 `style` 颜色序列化：确定是扩展颜色归一化到内联样式，还是通过其他测试环境兼容方式解决。
  - 动态样式 / 主题变量计算样式：查清是动态类、CSS 变量还是选择器匹配差异。
  - 可访问树按钮角色缺失：查清是可见性 / 样式计算差异还是可访问性实现差异。
  - `Storage.prototype` spy 不生效：查清 happy-dom 的 Storage 实现与 `jest.spyOn` 目标的差异，优先通过对齐宿主对象行为或测试环境兼容处理，不改应用代码。
  - 每项的调查结论（根因、修复方式、是否引入新垫片、对断言/产品的风险）先记录到实现票反馈或评估报告补充记录中，再落地修复。
- **既有测试支撑**：`test/jsdom-compat.js`、`test/setup-env.js` 等继续保留；确认其 polyfill 在 happy-dom 下不冲突或多余（例如 `setup-env.js` 的 `MessageChannel` / `ResizeObserver` polyfill 是否在 happy-dom 下跳过），必要时按环境条件化并补说明。
- **测试超时**：不改全局 `testTimeout = 30000`，不改现有固定 30 秒的测试超时；不新增文件级大超时。
- **文档与 ADR**：新增一份 ADR，记录：全量切换到 happy-dom 的决策、测试环境级垫片（最终 11 个）及其原因、垫片依赖的第三方内部行为、已知差异与例外（若有）、升级回归要求、与 `jsdom-compat` 的关系。更新 `docs/testing.md`：默认测试环境、垫片与自测的位置与含义、新增/迁移套件的约定（默认按 happy-dom 写测试，例外需记录）、升级 happy-dom / antd / `@rc-component/motion` 时的回归范围、重新评估触发条件（迁移后旧的 jsdom 相关数值与描述需更新）。
- **清理**：迁移验收后删除 `.scratch/happy-dom-evaluation/` 与 `.scratch/happy-dom-migration-evaluation/`（已执行：两个目录已删除，评估数据已沉淀到 `docs/testing.md` / ADR，原始报告可用 git 历史追溯）；`.scratch/app-only-session-record/` 与其他无关目录不动。
- **验收**：
  - 本地：`pnpm typecheck && pnpm lint` 通过；`pnpm test` 全量通过（除已记录且经同意的 jsdom 例外）。
  - CI：PR 上 `pnpm test --ci`（ubuntu-latest + Node.js 26.x）全量通过，且 `Test` 步骤时长相对迁移前约 3 分钟有可观测下降；记录迁移前后对比。
  - 覆盖红线：不删除/跳过用例、不放宽断言、不把 role + 可访问名称查询改为 class / test id 查询、不 mock 应用内部实现或 `dom-accessibility-api`。

## Testing Decisions

- **好的测试**：只测外部行为，不测实现细节；本次迁移不新增产品行为，重点是既有测试在新环境下的语义保持不变。
- **迁移范围的验证**：全量既有套件在 happy-dom 下通过（不删断言、不改语义）；`docs/testing.md` 中记录的重交互套件（标记面板、标签编辑器、卡片/看板编辑器等）全部通过。
- **垫片自测**：新增针对共享测试环境垫片的语义级自测（先例：现有 `test/setupEnv.test.ts` 守护 MessageChannel polyfill 的跨端口投递、排队与关闭语义）。自测覆盖最终 11 个垫片（初始 4 个 + 差异修复 7 个）的可观察效果，并在实现时验证垫片在 jsdom 例外套件下无副作用（若存在例外）。
- **判别力验证**：沿用第二轮评估的方法，用临时或提交在自测中的故意错误断言确认垫片没有把断言变恒真（例如 `display: none` 的元素仍被 `getByRole` 排除、焦点位置断言、计算样式颜色断言、Escape 关闭行为），并在报告中记录结果。
- **差异不要用跳过代替**：`screenshot` 套件已随截图功能退役删除，不在迁移范围；`DOMPurify` / `Search` 等失败套件必须在调查后修复，不能以「happy-dom 不支持」为由跳过。
- **验证命令与口径**：`pnpm typecheck && pnpm lint`；受影响套件 `pnpm test <路径>`；全量以 PR 上的 `pnpm test --ci` 为准，并记录 JUnit 单用例最大耗时 / `Test` 步骤时长变化（迁移前基线：本地全量 300.7 秒来自 `docs/testing.md` 2027-01-02 截图退役前观测；CI `Test` 约 177 秒为 2027-01-02 截图退役后 master 运行 53280873869；单用例最大 28.305 秒/典型 19.4 秒来自同一文档）。

## Out of Scope

- 任何产品代码、UI、业务行为或主题系统改动（差异修复只允许测试环境 / 测试支撑 / 测试自身写法调整，且测试写法调整须经审阅确认不放宽断言）。
- 截图功能退役及其涉及的移除工作（已完成并合入，不在本次范围）。
- CI / 本地 Node.js 版本统一（独立改动，作为本 spec 的前置条件先行合入）。
- 继续减少测试计算量的测试结构瘦身（C）或新增测试覆盖。
- 真实浏览器组件测试层评估与迁移。
- 删除、跳过既有用例或放宽断言；修改全局 `testTimeout` 或增加文件级超时；改成 class / test id 查询或 mock 应用内部实现。
- 迁移 `screenshot` 之外的任何新功能或非测试文档的大范围改写。
- 修改 `.scratch/happy-dom-evaluation/` 与 `.scratch/happy-dom-migration-evaluation/` 的既有评估记录（这两个目录已在迁移收尾删除，历史记录可从 git 历史追溯，关键数据见 `docs/testing.md` 与 ADR 0002）。

## Further Notes

- 参考记录：原第二轮评估报告 `.scratch/happy-dom-migration-evaluation/report.md`（第二轮评估的命令、17 套件数据、全量 dry-run 180/187、失败分类、4 个垫片的语义影响与维护注意、候选兼容方案对比）、`.scratch/happy-dom-migration-evaluation/spec.md`（已 `resolved`）、`.scratch/happy-dom-evaluation/report.md`（第一轮）已随迁移收尾删除；关键信息已沉淀到 `docs/testing.md` 与 ADR 0002，原始报告可从 git 历史追溯（提交 `517c085c`、`a96f19eb`、`1280669b`、`c09ddfc5`）。
- 已知限制：第二轮评估只在本地 Windows 10 + Node v26.13.1 + happy-dom 21.0.4 上运行；CI 为 ubuntu-latest + Node.js 26.x（已统一）——本次必须通过 PR CI 复核，不能只凭本地结果宣布完成。迁移前基线：最新 master（截图退役后）CI 的 `Test` 步骤约 177 秒（运行 53280873869），本地 jsdom 全量历史基线见 `docs/testing.md`（300.7 秒，截图退役前观测）；当前全量用例约 1,805 个。
- 测试接缝：沿用 Jest 测试环境接缝（`testEnvironment`、`setupFiles` / `setupFilesAfterEnv`、文件级 `@jest-environment` docblock）与共享测试支撑，不新增应用内部 seam。
- 与既有分析的关系：第二轮评估的建议 1 是「混合环境、先迁移重交互编辑器套件」；本 spec 采用用户确认的全量切换决策，取代该建议，不再按白名单逐文件加 docblock，而是切换默认环境并解决全部差异。
- 流程提示：实现时若发现某类差异的修复必须修改产品代码、删除/跳过用例或放宽断言，先停下来回到用户重议，不在本 spec 内自行决定。

## Outcome

已完成（2027-01-02；CI 验收待推送后确认）：

- 全量切换落地：`jest.config.js` 默认 `testEnvironment` 改为 `@happy-dom/jest-environment`（提交 `873619d1`，集成分支合并 `10572a81`）；`happy-dom` / `@happy-dom/jest-environment` 以 `^21.0.4` 加入 devDependencies；`testEnvironmentOptions.customExportConditions` 与冗余的 `^@ant-design/icons$` 映射已删除（原因见工单 07 Comments 与 ADR 0002）。
- 5 类剩余差异均在未改产品代码、未放宽断言、未 mock 应用内部、未跳过用例的前提下解决，做法是向 `test/happy-dom-compat.js` 追加测试环境级垫片（5、6、11 为行为探测，9 为环境守卫，10 为缓存形状探测）；共享测试环境垫片合计 **11 个**（初始 4 个 + 差异修复 7 个），`test/happyDomCompat.test.ts` 以 15 个自测守护其可观察语义（6 → 15；审阅修复补充 Storage 成员行为与 spy 覆盖）。判别力验证结果见 `docs/testing.md` 迁移记录汇总（各票临时错误断言探针均按预期失败，未把断言变恒真）。
- 本地全量（2027-01-02，Windows 10 4 核，Node v26.13.1，`maxWorkers=4`，单次观测）：**185 / 185 套件、1,818 / 1,818 用例通过，0 失败、0 跳过、0 个 jsdom 例外**；Jest 自报 Time 114.047 s、shell 墙钟约 116 s（多次 114–132 s）；对照迁移前 jsdom 同日全量 185 套件 / 1,811 用例（用例数差额为 7 个新增垫片自测）、Jest 307.435 s、墙钟 309 s；JUnit 最重用例 3.147 s（全部低于 30 秒超时），最重套件 `CardEditor card mark panel` 32.702 s。未改全局 `testTimeout`（30 秒），未新增文件级大超时。
- 另一处测试支撑修复（工单 07）：`src/renderer/components/Kanban/Kanban.testSupport.tsx` 的 `mockKanbanLayout` / `resetKanbanLayout` 改为保存并恢复原始 descriptor，避免 happy-dom 共享 DOM 原型导致 mock 清理泄漏到同 worker 后续套件。
- 文档与 ADR：新增 `docs/adr/0002-happy-dom-test-environment.md`（切换决策与背景概述、11 个垫片清单与各自原因及依赖的第三方 / 引擎内部行为、已知差异与 0 例外、升级回归要求、与 `jsdom-compat.js` / `setup-env.js` 的关系、原始评估的提交追溯；实测数据与例外流程单源在 `docs/testing.md`）；更新 `docs/testing.md`（默认测试环境、垫片与自测位置、新增 / 迁移套件约定与失败排查路径、例外登记规则、升级回归简要指引、迁移后基线与实测数据、判别力验证汇总、重新评估触发条件；保留 jsdom 历史评估数据并移除对已删除评估目录的引用）；同步更新 `docs/architecture/{kanban,kanban-data,renderer}.md` 中仍以 jsdom 为唯一测试环境的过时表述。
- 清理：`.scratch/happy-dom-evaluation/` 与 `.scratch/happy-dom-migration-evaluation/` 已删除（关键数据已写入测试规范与 ADR 0002，原始报告可用 `git log -- .scratch/happy-dom-evaluation` / `git log -- .scratch/happy-dom-migration-evaluation` 从提交历史追溯，相关提交 `517c085c`、`a96f19eb`、`1280669b`、`c09ddfc5`）；其余 `.scratch` 目录未动。
- 本地验证：`pnpm typecheck`、`pnpm lint` 通过；`pnpm test test/happyDomCompat.test.ts` 快速 sanity 通过（本票不涉及测试支撑改动，未复跑全量）。
- 审阅修复（2027-01-02）：拆分文档单源（ADR 0002 与 `docs/testing.md` 去重）、修正垫片注释 / 探测与自测（垫片 11 增加行为探测，自测增至 15 个并补 Storage 成员行为与 spy 覆盖）、加固 `resetKanbanLayout` 未 mock 时不删除原生 getter、修正规格与工单中的过时引用和事实。本地全量复跑 **185 / 185 套件、1,820 / 1,820 用例通过**，Jest Time 131.552 s、shell 墙钟约 133 s，JUnit 最重用例 3.514 s（全部 < 30 秒）、最重套件 `automatic session continuation` 35.584 s；`test/happyDomCompat.test.ts` 在 jsdom 下 15/15 通过；`pnpm typecheck`、`pnpm lint`、`prettier --check` 通过。
- **CI 验收待推送后确认（尚未通过 / 未记录）**：需在 PR 上（ubuntu-latest + Node.js 26.x）确认 `pnpm test --ci` 全量通过，并记录 `Test` 步骤相对迁移前约 177 秒基线（2027-01-02 截图退役后的 master 运行 53280873869）的可观测下降；若 CI 失败，按迁移规则修复或记录例外 / 回退，并在工单 08 补记数据。未发生的 CI 不记作已通过。
