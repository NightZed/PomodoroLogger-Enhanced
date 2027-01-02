# 编码标准（审阅用）

`/code-review` 的 Standards 轴在审阅阶段读本文件；实现阶段不需要常驻。具体规则不在这里重复，按改动涉及的区域打开对应文档核对：

- 数据与归属：`docs/architecture/data.md`、`kanban-data.md`、`session.md`
- 渲染、性能、可访问性：`docs/architecture/renderer.md`、`settings.md`
- 窗口、IPC、提示：`docs/architecture/window-modes.md`、`process-ipc.md`
- 构建与发布：`docs/architecture/build-release.md`
- 测试：`docs/testing_standards.md`
- 关键约束（未自动化）：`AGENTS.md`

## 审阅判据（判断类）

- 对照 `docs/testing_standards.md`：行为变化后，覆盖它的既有断言是否仍有判别力——文案、角色、数量都可能悄悄变成恒真；新增或改动的测试说不清是契约还是代理断言时，按代理断言处理。
- 对照需求轴：`.scratch/<feature-slug>/spec.md` 或用户原话，查漏做、半做和范围蔓延。
- 对照区域文档：改动涉及的区域文档里的硬约束与「为什么」是否被违反。
- 存量违规只记录、不顺手重写：规则见 `docs/testing_standards.md` 的「发现但本次不修的存量测试违规」。
- 文档或 skill 指令的重复、冲突、过时、归属错误等问题：规则见 `docs/workflow.md` 的「文档一致性异常」。

## 机械类约束（未自动化）

以下条目仍只能靠评审与现有测试发现：

- 非 `<button>` 的可点击元素展开 `components/common/pressable.ts` 的 `pressable()`：不为它写自定义 ESLint 规则，继续由组件测试与 code-review 把关（行为规则见 `renderer.md` 的「可访问性」）。

## 已有自动化

约束的原因与细节只在 `docs/architecture/` 维护，这里登记检查及其执行位置；改动规则时同步更新对应自测。

### ESLint（`pnpm lint`，CI 的 `Lint` 步骤；暂存文件另由 Husky pre-commit 的 lint-staged 跑 `eslint --fix`）

规则自测统一经 `test/eslintHarness.ts` 读取仓库真实 flat config 后 `lintText` 校验，并断言严重级别为 `error`。

已知限制：`eslint-plugin-jsx-a11y` 只分析 JSX 元素，`styled(...)` 包装组件与 `pressable()` 展开后的交互语义不由这些静态规则覆盖，仍由组件测试与 code-review 把关。

- `no-restricted-imports`（`error`）：业务代码不得从 `antd` 导入 `message` / `notification` / `Modal`，统一走 `feedback` 层与 `AppModal`；`src/renderer/components/AppModal.tsx` 与 `src/renderer/components/feedback/**` 豁免。原因见 `docs/architecture/process-ipc.md`。自测：`test/eslintConfig.test.ts`。
- `@typescript-eslint/no-restricted-imports`（`error`）：渲染层代码（`src/renderer` 与共享的 `src/components`）的非测试源码不得运行时导入 `src/main` 模块、Node 内置模块（含 `node:` 前缀）与 `electron`；允许 `import type`，渲染层测试文件不套用。原因见 `docs/architecture/process-ipc.md`。自测：`test/eslintRendererBoundary.test.ts`。
- `local/session-find-sync`（`error`）：会话 repository 上缺少 `_id` 条件的 `findSync`（无参数、空查询、查询不含 `_id`）报错，提示改用 `idsSync()` / `findFieldsSync()` 或按 `_id` 读取；按 `_id` 精确 / 批量读取与非会话 repository 不受限。启发式按调用对象名称含 `session` 识别会话 repository，别名变量可能漏报；变量或非对象字面量查询参数保守报错。原因见 `docs/architecture/data.md`。自测：`test/eslintFindSync.test.ts`。
- `eslint-plugin-jsx-a11y`（`error`，仅 `.tsx`）：最小规则集覆盖可访问名称（`alt-text`、`anchor-has-content`、`control-has-associated-label`、`label-has-associated-control`）、角色与 ARIA（`aria-props`、`aria-proptypes`、`aria-role`、`aria-unsupported-elements`、`role-has-required-aria-props`、`role-supports-aria-props`、`no-interactive-element-to-noninteractive-role`、`no-noninteractive-element-to-interactive-role`）与交互语义（`interactive-supports-focus`、`click-events-have-key-events`、`no-static-element-interactions`、`no-noninteractive-element-interactions`、`no-noninteractive-tabindex`、`tabindex-no-positive`）；不含风格类规则。原因见 `docs/architecture/renderer.md` 的「可访问性」。自测：`test/eslintA11y.test.ts`。

### 构建工具链配置测试（`pnpm test`，CI 的 `Test` 步骤）

- `test/buildToolchain.test.ts`：实际安装的 webpack 不低于 5.114.3（失败信息带实际版本）；未声明、未安装且真实 webpack 配置未引用 `ts-loader` / `ts-jest` 等依赖 TS 编译器 API 的 loader；TypeScript / TSX 只经 `babel-loader`（webpack）与 `babel-jest`（Jest）转译。原因见 `docs/architecture/build-release.md`。

### 既有自动化

- commitlint（Conventional Commits）：`commitlint.config.js`，经 `.husky/commit-msg` 在提交时执行。
- Husky + lint-staged：`.husky/pre-commit`，对暂存文件跑 prettier 与 `eslint --fix`（配置在 `package.json` 的 `lint-staged`）。
- `.github/workflows/test.yml`：推送到 master 与 PR 时跑 `pnpm lint`、`pnpm typecheck`、`pnpm test --ci`。
