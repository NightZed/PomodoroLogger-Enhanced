# happy-dom 迁移可行性第二轮评估

Status: resolved

## Problem Statement

第一轮受控评估（2027-01-02，见 `.scratch/happy-dom-evaluation/report.md`）只在 `CardEditor.marks` 上验证了 happy-dom：套件单跑从 jsdom 的 126.8 秒降到 23.0 秒（约 5.5 倍），带名称角色查询累计从 59.1 秒降到 4.8 秒；14 个用例中 13 个通过。唯一失败的是「Escape 关闭面板并归还焦点」——antd Popover 的离场动效在 happy-dom 下不结束、面板未卸载。由于既有断言无法在无兼容垫片 / 不改语义的情况下全部通过，第一轮结论为停止、不迁移。

但测试成本问题仍然存在：本机全量 `pnpm test` 约 300.7 秒（4 核满载，约 1,200 CPU 秒）；CI 的 `Test` 步骤约 180.7 秒，看板标识 / 卡片标识引入前为 97–132 秒，CI 日志中带耗时的 19 个套件里四个标识相关重交互套件占 287.4 秒（约 46%），其余 DOM 重套件（如 `CardEditor.estimate`、`Setting`、`Kanban`、`CardEditor`、`Kanban.overview`、`BoardEditor`、`Timer`、`History` 等）也占了大量时间。

单套件的提速说明收益可能很大，但要判断「是否能完全迁移到 happy-dom」，仍缺少三方面证据：Popover 离场动效这类兼容阻塞能否在不改产品代码、不改测试断言、不 mock 应用内部的前提下用最小测试环境方案解决；其他 DOM 重套件的兼容面有多大（有多少会失败、是否同一类原因、能否由一个环境垫片覆盖）；在 CI 环境（Ubuntu + Node 24.x，与本地 Windows + Node 26.13 不同）和不同套件上的实际收益是否仍成立。

## Solution

在临时分支 / 工作区进行第二轮受控评估，分两步，最后给出「完全迁移 / 只迁移部分套件 / 停止」的明确建议与依据；本轮本身不提交迁移。

1. **先解锁兼容阻塞**：在 `CardEditor.marks` 与 `BoardEditor.marks` 两个最重套件上尝试最小、可解释的测试环境级兼容方案，使 antd Popover 离场动效在 happy-dom 下按预期完成（可选方向：在测试环境中模拟 / 派发 CSS 动画与过渡结束事件；在测试环境关闭 antd motion；或确认 happy-dom 升级 / 配置是否已解决或提供对应开关）。要求只在测试环境层处理，不改产品代码、不改测试断言、不 mock 应用内部模块、不放宽断言；记录每种方案的语义影响，并用临时预期失败确认断言仍有判别力。
2. **扩大兼容面与收益测量**：在兼容方案下，把测量从两个套件扩大到四个标识相关重交互套件以及 CI 日志中其余 DOM 较重的套件，在临时分支 / 工作区记录每个套件的通过 / 失败、失败类别、套件耗时与单用例耗时，并与同机 jsdom 基线对比；如果兼容失败面可控，再做一次全量 `pnpm test` 的 happy-dom dry-run（临时环境覆盖），得到全量失败类别与墙钟估计，不要求逐套件修复所有失败。
3. **给出结论与后续范围**：按证据判断是「完全迁移可行」「仅部分套件适合迁移」还是「停止、不迁移」；如果建议迁移，列出迁移范围、所需兼容垫片与其维护成本、剩余风险及需要在 CI（Ubuntu + Node 24.x）上补做的验证，另行 spec / tickets 执行，不在本轮直接改默认配置或依赖。

## User Stories

1. 作为维护者，我希望在不改动产品代码与既有断言的前提下，验证 happy-dom 下 antd Popover 离场动效阻塞能否用最小测试环境方案解决，以便判断迁移是否可行。
2. 作为维护者，我希望对比候选兼容方案（模拟动画结束事件、测试环境关闭 antd motion、升级或配置 happy-dom）的改动量、语义影响与维护成本，以便选择最不侵入且语义最忠实的一种。
3. 作为维护者，我希望兼容方案只存在于测试环境 / 实验分支，不进入产品代码、不引入应用内部 mock，以便不污染业务实现。
4. 作为维护者，我希望在 `CardEditor.marks` 与 `BoardEditor.marks` 两个最重套件上确认全部既有断言在 happy-dom 下通过，以便证明阻塞确实被解决而不是被规避。
5. 作为维护者，我希望用临时预期失败验证关键断言（隐藏元素、焦点、计算样式或对比度等）在兼容方案下仍能正确失败，以便确认判别力没有被垫片削弱。
6. 作为维护者，我希望在同一台固定机器上对比 jsdom 与 happy-dom 的套件耗时、单用例最大 / 中位耗时和带可访问名称角色查询耗时与数量，以便量化收益是否仍然显著。
7. 作为维护者，我希望把测量扩大到四个标识相关重交互套件和 CI 日志中其余 DOM 重套件，记录每个套件的通过 / 失败与耗时，以便看清兼容面的广度而不是只看单个套件。
8. 作为维护者，我希望把其他套件的失败按原因归类（动效 / 过渡事件、焦点与焦点陷阱、弹层 / portal、计算样式与伪元素、滚动 / 尺寸测量、定时器 / rAF 等），以便判断能否由一个统一环境垫片覆盖。
9. 作为维护者，我希望在兼容失败面可控时做一次全量 `pnpm test` 的 happy-dom dry-run，得到全量失败类别与墙钟估计，以便回答「完全迁移到 happy-dom 是否可能」。
10. 作为维护者，我希望 dry-run 只记录失败清单与类别，不要求本轮逐个修复所有套件，也不删除或跳过任何用例，以便评估成本可控。
11. 作为维护者，我希望评估期间不改全局 `testTimeout`、不放宽断言、不把查询改成 class / 测试 id、不 mock `dom-accessibility-api`，以便测试语义底线不变。
12. 作为维护者，我希望评估只在临时 worktree / 分支安装 happy-dom 并验证，结束时不在仓库留下依赖、锁文件或配置改动，以便失败时仓库保持干净。
13. 作为维护者，我希望在环境、命令、数据、失败类别与结论上记录完整报告，并引用上一轮报告，以便以后不用重复同样的实验。
14. 作为维护者，我希望考虑本地（Windows + Node 26.13）与 CI（Ubuntu + Node 24.x）的环境差异，并明确哪些结论需要在 CI 上复核，以便迁移决定建立在真实交付环境上。
15. 作为维护者，我希望得到三种清晰建议之一：完全迁移可行并列出所需前置条件、仅部分套件适合迁移并列出范围与混合方式、或停止并记录阻断原因与未来重新触发条件。
16. 作为维护者，我希望把本轮结论与必要的触发条件 / 观测更新到测试规范，以便下次查看时能看到第一轮停止与第二轮评估的最新事实。
17. 作为维护者，我希望不重复已经验证无效的方向（只挂载当前槽位的颜色选择器、在 jsdom 兼容层跳过伪元素样式或按元素缓存计算样式），以便不浪费时间。

## Implementation Decisions

- **第一轮结论与数据（驱动本轮）**：2027-01-02 在 `CardEditor.marks` 上用 `happy-dom@21.0.4` + `@happy-dom/jest-environment@21.0.4`（Jest 30.5.2，Windows 10 + Node 26.13.1，本地 4 核 i5-6500）测得：jsdom 套件 126.8 秒、带名称角色查询 60 次 / 59.1 秒；happy-dom 套件 23.0 秒、带名称查询 78 次（含失败用例重试约 18 次）/ 4.8 秒；14 个用例 13 通过；失败用例是 Escape 关闭面板后 Popover 离场动效 `ant-zoom-big-leave-active` 残留、面板未卸载，jsdom 下因不运行动效直接卸载。第一轮结论为停止、不迁移，报告在 `.scratch/happy-dom-evaluation/report.md`。
- **本轮工作方式**：在临时 worktree / 分支进行，基于当前 `test/test-suite-performance` 分支的最新提交；happy-dom 只装在临时 worktree 的 `.local/`（被 `.gitignore` 忽略）或实验分支的临时位置，验证结束后删除 worktree / 分支；不在仓库提交 `package.json`、`pnpm-lock.yaml`、`jest.config.js`、测试文件或产品代码改动。本轮仅产出评估报告与测试规范的必要更新。
- **阶段 A（兼容阻塞）候选方案**：先确认阻塞是否仍存在于最新版 happy-dom 或是否有内置配置可处理；否则尝试以下测试环境级方案，并在 `CardEditor.marks` + `BoardEditor.marks` 上验证全部断言通过：(a) 在测试环境 / 共享测试支撑中为离场动效派发或触发 `transitionend` / `animationend`（仅当语义等同于真实动效结束时）；(b) 在测试环境下关闭 antd motion（例如通过测试渲染层的 ConfigProvider / 主题 token 或等效测试配置；不得改产品生产代码）；(c) 其他更小的环境级修复。要求：不改测试断言、不 mock 应用内部模块、不 mock `dom-accessibility-api`、不放宽断言；每种尝试记录语义影响（尤其是动效结束、焦点归还、隐藏 / 卸载时机）与是否解决了 Escape 失败用例。若方案需要改动产品组件、需要修改测试断言或无法忠实保持语义，记录为不可接受。
- **阶段 B（兼容面与收益）**：先覆盖四个标识相关重套件（`CardEditor.marks`、`BoardEditor.marks`、`CardEditor.labels`、`Kanban.form`），再覆盖 CI 日志中其余 DOM 较重套件（`CardEditor.estimate`、`Setting`、`Kanban`、`CardEditor`、`Kanban.overview`、`BoardEditor`、`Timer`、`History`、`Kanban.shortcuts`、`CardEditor.draft`、`CardEditor.placeholders`、`LabelEditor`、`BoardMarkPanel` 等；可按实际日志调整）。记录每个套件的通过 / 失败数、失败类别、套件与单用例耗时，并与同机 jsdom 基线对比；对代表套件记录带可访问名称角色查询耗时与数量（沿用第一轮的插桩方法）；记录失败类别与可修复性。
- **全量 dry-run**：如果阶段 A 通过且阶段 B 的失败面没有显示大量不可归类的兼容问题，可在临时 worktree 中以 `--env` 或临时 `testEnvironment` 覆盖做一次全量 `pnpm test` 的 happy-dom dry-run；记录通过 / 失败套件与用例清单、失败类别与墙钟时间，与现有 jsdom 全量（本机约 300.7 秒 / CI `Test` 约 180.7 秒）对比。dry-run 不要求逐套件修复失败，不提交任何改动。
- **度量口径**：沿用 JUnit `<testsuite time>` / `<testcase time>` 与同一台机器、同一并发配置；带名称角色查询用临时 `within` 包装插桩统计数量与耗时（评估后删除）；同一环境的比较使用同一次会话的 jsdom 与 happy-dom 对照，记录单次波动。
- **红线**：不改产品代码；不改既有测试断言；不删除或跳过用例；不把查询改成 class / 测试 id；不 mock 应用内部实现或 `dom-accessibility-api`；不改全局 `testTimeout`（30 秒）；不在仓库提交 happy-dom 依赖或永久配置；不修改现有 CI workflow。
- **环境差异**：本地是 Windows 10 + Node 26.13 + 4 核 i5-6500；CI 是 ubuntu-latest + Node 24.x；若阶段 A / B 建议迁移，必须在 CI 等价环境（Node 24.x + Ubuntu）用临时分支 / PR 复核一次（需人工确认后再推送），本轮本地结果需标注此限制。
- **结论判定**：
  - 完全迁移可行：阶段 A 通过、阶段 B 高比例套件通过且全量 dry-run 显示失败可归为少量可用同一测试环境垫片解决、收益显著（套件耗时大幅下降且不引入测试语义漂移）→ 建议后续 spec 按批迁移并先验证 CI 环境；
  - 部分迁移可行：仅部分套件能无痛通过或需要各自垫片，整体迁移成本高但重交互套件收益明确 → 建议只迁移兼容良好、收益高的套件并保留混合环境；
  - 停止：需要修改测试断言 / 产品代码 / 大量套件专属垫片，或收益因兼容问题大幅缩水 → 记录阻断与未来重新评估条件，不迁移。
- **记录**：完整评估报告（命令、环境、版本、耗时表、带名称查询统计、失败清单与类别、候选方案对比、结论与后续建议）写入本次 spec 目录，并更新测试规范中的评估结论 / 触发条件与观测事实。
- **已排除方向**：只挂载当前编辑槽位的颜色选择器；在 jsdom 兼容层跳过伪元素样式或按元素缓存计算样式。均经实测无效，不再重复。

## Testing Decisions

- 评估对象是现有测试套件本身，不新增产品行为测试或应用内 seam；沿用现有 Jest 测试环境接缝（`--env` / 单文件环境覆盖 / 临时 `testEnvironment`）与现有测试支撑（数据库桥接、时钟、i18n、Electron 边界、jsdom 兼容层），不新增 mock。
- 好测试判据沿用测试规范：只断言外部可观察行为（role、可访问名称、可见文本、焦点、计算样式 / 对比度、dispatch 或回调），不改成 class / 测试 id 查询，不 mock 应用内部实现；不删除、不放宽断言。
- 判别力验证用临时预期失败（隐藏元素、焦点、计算样式或对比度等）确认换环境 / 加垫片后仍能正确失败后撤销；如需，也可临时破坏实现再恢复验证现有套件能挂。
- 度量使用现有 JUnit 输出的 `<testsuite time>` / `<testcase time>` 与同一并发配置，不引入新的性能基准工具；带名称角色查询的计数与耗时用第一轮验证过的临时插桩方法。
- 先例：第一轮评估 `.scratch/happy-dom-evaluation/report.md` 的使用方式与停止条件；上一轮测试耗时的基线与重评估触发条件在测试规范里。

## Out of Scope

- 在本轮实际把默认测试环境切到 happy-dom、提交依赖 / 锁文件 / Jest 配置，或迁移任何测试（这些属于结论为「建议迁移」后的另开 spec / tickets）。
- 修改产品组件、主题系统、antd / styled-components 样式方案或为了测试而调整产品行为。
- 继续做一轮完整的测试结构瘦身（C，即继续减少测试计算量）或改写其他慢套件。
- 在仓库留下任何 happy-dom 依赖、锁文件、Jest 配置、测试或临时垫片改动（实验分支 / 工作区在评估后删除）。
- 逐套件修复全量 dry-run 中出现的所有兼容失败（本轮只分类与记录，不承诺修复）。
- 修改 CI workflow、测试超时配置、删除 / 跳过任何用例或放宽断言。
- 修改 `.scratch/test-suite-performance/` 与 `.scratch/happy-dom-evaluation/` 的既有内容（保留为历史来源；`.scratch` 归档由验收后按流程处理）。
- 处理与本评估无关的存量测试违规或其他 `.scratch/` 文件。

## Further Notes

- 第一轮报告：`.scratch/happy-dom-evaluation/report.md`（含完整命令、数据、兼容性核对与停止结论）；spec 为 `.scratch/happy-dom-evaluation/spec.md`（已 `resolved`）。关键已知点：`test/jsdom-compat.js` 在 jsdom 与 happy-dom 下都生效，会剥离 `getComputedStyle` 的第二个伪元素参数；仓库现有 `jest` 与 `jest-environment-jsdom` 均为 ^30.5.2，未安装 happy-dom；`happy-dom@21.0.4` 为第一轮实验版本。
- 本地全量基线：2027-01-02 评审修复后全量 `pnpm test` 1,822 用例全过、墙钟 300.7 秒、单用例 >30 秒 0 条；CI `Test` 步骤约 3 分钟（看板标识 / 卡片标识引入前 97–132 秒，卡片标识合并后曾出现 409 秒异常运行，2027-01-02 master 246 秒）。第一轮数据来自 `.scratch/happy-dom-evaluation/report.md`，不要重复实验。
- 若本轮继续，先做阶段 A 解决 Escape 失败用例；阶段 A 不通过则不需要投入阶段 B 的全量 dry-run，直接按「停止」记录原因与仍缺的条件（例如需要 happy-dom 上游动画事件支持或产品侧动效开关）。
- 本轮结论落地后，更新 `docs/testing.md` 的「重新评估的触发条件」一节中的评估事实，并保持与 `docs/workflow.md` 的单一来源分工；不新建 ADR（决策可逆、属于测试环境的评估记录），除非最终决定做跨仓库范围的测试环境迁移（那是后续 spec 的事）。

## Outcome

2027-01-02 第二轮评估完成：**部分迁移可行，未达到可全量切换**。在 4 个测试环境级垫片（隐藏 `AnimationEvent` / `TransitionEvent`、补 doctype、SVG 布局零值、`getComputedStyle` 颜色归一化）下，17 个 DOM 较重候选套件 306 用例全部通过，套件耗时之和从 833.1 秒降到 211.4 秒（约 3.9 倍；两次运行墙钟约 3.5–4.2 倍改善）；全量 dry-run 180 / 187 套件通过（1,797 / 1,819 已报告用例通过；6 个套件共 22 个用例失败，另有 `screenshot` 套件因 worker 崩溃未运行 3 个用例），本地墙钟 116.6 秒（jsdom 基线约 300.7 秒来自前次记录）。7 个未通过套件的类别包括 markdown / DOMPurify 清洗行为、内联样式颜色序列化、动态样式 / 主题变量计算样式、可访问树中按钮角色缺失、`Storage.prototype` spy 不生效与 `HTMLMediaElement.srcObject` 类型校验。未在仓库留下依赖、配置或代码改动；完整命令、数据、失败用例清单与分类见同目录 [`report.md`](report.md)。
