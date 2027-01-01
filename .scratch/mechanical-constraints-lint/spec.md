# 机械约束转为 ESLint / 配置测试

Status: ready-for-agent

## Problem Statement

`CODING_STANDARDS.md` 里记录了一批「机械类约束候选」，它们目前只靠审阅和测试发现，违反时不会让本地或 CI 失败：

- 禁止直接导入 antd 的 `message` / `notification` / `Modal` 已有 ESLint 限制，但级别只是 `warn`，`pnpm lint` 仍然通过。
- 渲染层不得在运行时依赖主进程模块、Node 内置模块或 `electron`，目前没有任何自动检查；渲染层里有合法的 `import type` 与测试对真实数据库的运行时导入，规则需要区分。
- 只读扫描禁用 `findSync` 只写在 `docs/architecture/data.md` 里；会话 repository 上缺少 `_id` 条件的全量扫描没有任何自动检查，会话落库的重复检查也还在用 `findSync`（只需查 id）。
- 可访问性要求（图标控件要有可访问名称、交互元素语义正确）只靠审阅与组件测试；`eslint-plugin-jsx-a11y` 尚未安装。
- 生产构建的 webpack 版本下限（5.114.3）和「禁止引入依赖 TS 编译器 API 的 loader」只写在 `docs/architecture/build-release.md`，没有测试在配置变化时报警。

维护者与未来工作的 agent 需要把这类「只有审阅能发现」的确定性规则变成 `pnpm lint` 或现有配置测试能直接报错的检查，让违规在提交前暴露，不用把整套细节背进常驻上下文。

## Solution

把这些机械约束落成确定性检查，并清理现有代码中的对应违例：

- ESLint 负责源码层的机械规则：提升已有 antd 导入限制到 `error`；新增渲染层运行时边界规则；禁止只在内存中会用到的批量读取 API 误用；引入 `eslint-plugin-jsx-a11y` 的最小规则集合并修复现有可访问性违例。
- 现有 Node 配置测试负责构建配置约束：校验实际解析到的 webpack 版本不低于 5.114.3，并校验 TypeScript / TSX 只经过 Babel 转译、没有依赖 TS 编译器 API 的 loader。
- 为新增和提升的 ESLint 规则补写规则自测，确认坏样例报错、好样例通过，防止规则被静默删除或降级为 `warn`。
- 全部落地后同步更新 `CODING_STANDARDS.md`：已转成自动检查的条目从「机械类约束候选」移除并列入「已有自动化」，判断类规则与不可自动检查的约束保持不变。

完成后，`pnpm lint`、现有测试与 CI 的 `test` 工作流会自动拦住这些回归，`CODING_STANDARDS.md` 只保留仍需审阅判断的内容。

## User Stories

1. 作为项目维护者，我希望在业务代码里导入 antd 的 `message` / `notification` / `Modal` 时 `pnpm lint` 直接报错，以便不再靠审阅发现绕开 feedback 层的写法。
2. 作为项目维护者，我希望 `AppModal` 与 `feedback` 层这两个已声明的合法例外继续直接使用 antd，以便收口规则不会误伤现有实现。
3. 作为项目维护者，我希望渲染层在非测试代码里运行时导入主进程模块、Node 内置模块或 `electron` 时 lint 报错，以便守住主进程独占文件系统、SQLite 与原生模块的边界。
4. 作为项目维护者，我希望渲染层继续可以使用主进程导出的类型（`import type`），以便类型共享不受边界规则影响。
5. 作为项目维护者，我希望渲染层的测试文件仍能运行时导入主进程的真实数据库实现，以便现有使用真实事务的测试继续成立。
6. 作为项目维护者，我希望渲染层目前唯一一处对共享常量的运行时依赖被整理成不违反边界的形态，以便边界规则不需要为它开运行时豁免。
7. 作为项目维护者，我希望对会话 repository 做缺少 `_id` 条件的 `findSync` 扫描时 lint 报错并提示使用 `idsSync` / `findFieldsSync`，以便只读扫描造成的卡顿不会回到代码里。
8. 作为项目维护者，我希望会话落库中用于重复检查的 `findSync` 调用在落地这些规则前改成只查 id 的形式，并且会话落库的重复 `_id` 拒绝行为保持不变，以便清理违例不改变功能。
9. 作为项目维护者，我希望 `eslint-plugin-jsx-a11y` 的最小规则集在现有代码基线上全部通过后再以 `error` 级别启用，以便新增的 UI 违规会被拦住，而不会引入大量无关噪音。
10. 作为项目维护者，我希望现有可访问性违例直接修在组件或测试里，而不是靠无说明的 `eslint-disable` 压下去，以便规则长期有效。
11. 作为未来修改代码的 agent，我希望 `pressable()` 的展开要求仍由测试与 code-review 把关，以便不为了一个自定义辅助函数引入脆弱的自定义 lint 规则。
12. 作为项目维护者，我希望有人把 webpack 降到 5.114.3 以下时现有配置测试失败并显示实际版本，以便那次静默误编译的事故不会复发。
13. 作为项目维护者，我希望有人给 TypeScript / TSX 加 `ts-loader`、`ts-jest` 或其他依赖 TS 编译器 API 的转译 loader 时现有配置测试失败，以便 Babel 8 单一转译链不被破坏。
14. 作为未来修改 lint 配置的 agent，我希望规则自测能用一个坏样例验证规则确实报 `error`、一个相近的好样例验证不误报，以便规则被删掉或从 `error` 降成 `warn` 时测试会失败。
15. 作为项目维护者，我希望 `pnpm lint` 仍然一次跑完所有源码检查且不新增脚本，以便本地命令与 CI 的现有用法不变。
16. 作为贡献者，我希望违规时的错误信息指向对应文档（feedback 层 / 区域架构文档 / 构建文档）或具体替代 API，以便知道该改什么而不是只看到一个规则名。
17. 作为审阅者，我希望 `CODING_STANDARDS.md` 在落地后只保留需要判断的审阅规则与真正待转的候选，以便它不会继续列出已经自动化的规则。
18. 作为项目维护者，我希望本次改动只涉及 ESLint、配置测试、少量违例修复与文档同步，不改变应用行为、不新增快照或覆盖率门槛，以便它能作为一个独立、可验证的改造交付。
19. 作为项目维护者，我希望 CI 现有的 lint / typecheck / test 三个步骤直接覆盖这些新增检查，以便不需要新增 CI 工作流或额外平台。
20. 作为未来工作的 agent，我希望这些规则落地后仍能在 `docs/architecture/` 找到每条约束的原因与细节，以便 lint 报错时能查到「为什么」而不是只有规则名。

## Implementation Decisions

- **ESLint 为规则执行面**：所有新增或提升的规则都以 `error` 级别启用，使 `pnpm lint` 以非零退出码失败；不依赖 `warn` 或 `--max-warnings`。现有 lint 脚本范围与 CI 步骤不变。
- **antd 导入限制升级**：把现有对 antd `message` / `notification` / `Modal` 的 `no-restricted-imports` 限制从 `warn` 提升为 `error`，保留已有的窄文件豁免（`AppModal` 与 feedback 层分别直接使用 `Modal` / antd），错误信息继续指向 feedback 层与 `AppModal`。
- **渲染层边界规则**：在渲染层非测试源码里禁止运行时导入主进程模块、Node 内置模块（含 `node:` 前缀）与 `electron`；允许 `import type`，测试文件不套用该边界规则。若实现需要，改用具 `allowTypeImports` 能力的 typescript-eslint 导入限制规则，而不是放宽到整目录忽略。
- **共享常量的处理**：渲染层目前唯一一处运行时导入的主进程共享常量（数据库名称列表）迁到共享层，保持单一来源，不向边界规则增加运行时文件豁免；若迁移影响到其他调用方，一并改为从共享层引用。
- **`findSync` 限制**：把会话落库的重复 `_id` 检查改为只查 id 的读取（`idsSync`，语义不变）；对会话 repository 的 `findSync` 增加限制——缺少查询参数、空查询或不含 `_id` 条件的扫描报 `error`，按 `_id` 精确 / 批量读取完整文档不受限（现有数据编辑与时长校准的按 id 批量读取保留）；规则错误信息指向 `idsSync` / `findFieldsSync` 与数据层文档。非会话 repository 的 `findSync` 不在规则范围。
- **可访问性规则**：新增 `eslint-plugin-jsx-a11y` 开发依赖，仅启用覆盖可访问名称、角色与交互语义的最小子集；先修复现有违例，再以 `error` 级别落地。`pressable()` 是否被展开不写自定义 lint 规则，继续由现有组件测试与 code-review 把关；不引入与项目现状冲突的风格类 a11y 规则。
- **不压制规则**：可访问性违例优先修组件本身或测试查询方式；确属规则误报时收窄规则配置并写明原因，不用无说明的 `eslint-disable` 批量压掉。
- **配置测试接缝**：在现有 Node 配置测试套件中新增断言，不引入新测试框架：
  - 读取已安装 webpack 的实际版本并按 SemVer 检查不低于 5.114.3；版本读取失败也算失败。
  - 检查构建依赖与 webpack 配置：不存在 `ts-loader` / `ts-jest` 等依赖 TS 编译器 API 的转译 loader，TypeScript / TSX 只经 Babel 转译。
  - 不改动生产构建配置本身来满足测试。
- **规则自测**：使用 ESLint 编程接口对内存中的代表性源码片段做 `lintText` 验证实际生效配置，覆盖新增与升级的规则的正反样例：
  - 业务渲染层代码直接导入被禁的 antd API 报 `error`；`AppModal` / feedback 豁免路径不报。
  - 渲染层非测试代码运行时导入主进程模块 / Node 内置模块 / `electron` 报 `error`；类型导入与测试文件不报。
  - 会话 repository 缺少 `_id` 条件的 `findSync` 扫描（无参数、空对象、不含 `_id` 的查询）报 `error`；`idsSync` / `findFieldsSync`、按 `_id` 精确或批量读取与非会话 repository 的 `findSync` 不报。
  - 可访问性规则：缺少可访问名称的图标控件与语义错误的交互元素报 `error`；带合法 `aria-label` / 正确语义的样例不报。
  - 至少断言严重级别为 `error`（而不是只要产生消息），确保降级为 `warn` 时自测会失败。
- **文档同步**：落地后把已自动化的条目从 `CODING_STANDARDS.md` 的「机械类约束候选」移除，并在「已有自动化」中列出对应检查与执行位置；区域架构文档中的「为什么」保持不变，不把实现细节复制进 `AGENTS.md`。
- **现有自动化保持**：commitlint、Husky + lint-staged、CI 的 lint / typecheck / test 步骤不新增工作流，也不改变提交信息规则。

## Testing Decisions

- **契约而非实现**：配置类测试验证外部可观察契约——某段源码经真实 ESLint 配置检查得到 `error` 或没有错误、实际安装的 webpack 版本满足下限、webpack 配置的 TypeScript 转译链不含被禁 loader；不断言配置文件内部的规则对象字面量或完整配置快照。
- **测试位置与接缝**：沿用现有 Node/Jest 配置测试套件作为唯一新测试接缝，与现有打包配置、发版配置测试并列；不新增测试框架、不启动浏览器、不改变 jest 全局配置。
- **规则自测判别力**：每个新规则至少一对正反样例；失败信息带上规则名与样例描述，规则被移除或被降级时测试必须失败。自测通过 ESLint 编程接口读取仓库真实配置，而不是复制一份简化配置来测。
- **渲染层边界范围**：自测覆盖渲染层业务源码、类型导入、测试文件三类样例，证明豁免范围准确；同时用一次 `pnpm lint` 全量确认现有源码在规则落地后干净。
- **`findSync` 迁移回归**：以现有会话落库模块的测试作为回归范围，确认重复 `_id` 仍被拒绝、正常写入与看板/卡片记账不变；不新增测试 seam。
- **可访问性修复回归**：以现有组件测试的 role / 可访问名称查询为回归范围；修复违例时优先改组件语义或补可访问名称，不改成 class / test id 查询，不删断言。
- **配置测试先例**：参考仓库现有的 Node 配置契约测试写法（读取真实配置与依赖、失败信息指出变化的依赖或值），不写 mock 配置的测试。
- **不做的事**：不使用快照测试，不设覆盖率阈值，不为了规则自测引入新的测试工具库；测试必须能在现有 `pnpm test` / CI 中运行。

## Out of Scope

- 把 `CODING_STANDARDS.md` 里的判断类规则（数据归属、统计不变量、发布说明写法、交互设计取舍等）转成自动检查。
- 为 `pressable()` 展开写自定义 ESLint 规则。
- 修复既有测试代码中的存量违规（越界 mock、断言 `className`、mock 内部文件等），那属于测试清理流程。
- 引入 styled-components、CSS 文件位置、组件文件结构等其他机械检查候选；本 spec 只覆盖 `CODING_STANDARDS.md` 当前列出的候选。
- 改动业务行为、重构渲染层/主进程架构，或为了通过规则改 UI 视觉、文案与交互流程。
- 修改 CI 工作流、新增检查平台或改变 `pnpm lint` / `pnpm test` 命令入口。
- 补全 `GLOSSARY.md` 或 `docs/adr/`。
- 修改提交信息规范或发布流程。

## Further Notes

- 现状基线：antd `message` / `notification` / `Modal` 的导入限制已存在但为 `warn`，源码中唯一直接导入是 `AppModal`（`feedback` 层另有豁免）；会话 repository 上存在多处 `findSync`：会话落库的重复 `_id` 检查可改为 `idsSync`，数据编辑与时长校准按 `_id` 批量读取完整文档属合法用法；非会话 repository（卡片 / 列表 / 看板）也有全量读取，不在规则范围；渲染层当前没有对 Node 内置模块 / `electron` 的运行时导入，主进程模块的运行时导入仅一处共享数据库名称常量，另有大量 `import type` 与测试对真实数据库的导入；`eslint-plugin-jsx-a11y` 尚未安装；webpack 版本约束为 `^5.114.3`，项目使用 Babel 8 转译，没有 `ts-loader` / `ts-jest`。
- 现有自动化包括 commitlint、Husky + lint-staged、CI 的 `pnpm lint` / `pnpm typecheck` / `pnpm test --ci`。
- 规则与测试落地后应运行 `pnpm lint`、`pnpm typecheck`、相关配置测试以及受影响模块的测试；共享基础设施有改动时按 `docs/testing.md` 跑全量。
- 新增 `eslint-plugin-jsx-a11y` 会改变开发依赖与锁文件，属预期改动；不要为此调整 webpack、Babel 或其他构建依赖。
- 自测中覆盖的 ESLint 规则清单应与 `CODING_STANDARDS.md` 的「已有自动化」保持一一对应，改动规则时两处一起更新。
