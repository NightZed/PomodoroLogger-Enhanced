# 编码标准（审阅用）

`/code-review` 的 Standards 轴在审阅阶段读本文件；实现阶段不需要常驻。具体规则不在这里重复，按改动涉及的区域打开对应文档核对：

- 数据与归属：`docs/architecture/data.md`、`kanban-data.md`、`session.md`
- 渲染、性能、可访问性：`docs/architecture/renderer.md`、`settings.md`
- 窗口、IPC、提示：`docs/architecture/window-modes.md`、`process-ipc.md`
- 构建与发布：`docs/architecture/build-release.md`
- 测试：`docs/testing.md`
- 全局护栏：`AGENTS.md`

## 审阅判据（判断类）

- 对照 `docs/testing.md`：行为变化后，覆盖它的既有断言是否仍有判别力——文案、角色、数量都可能悄悄变成恒真；新增或改动的测试说不清是契约还是代理断言时，按代理断言处理。
- 对照需求轴：`.scratch/<feature-slug>/spec.md` 或用户原话，查漏做、半做和范围蔓延。
- 对照区域文档：改动涉及的区域文档里的硬约束与「为什么」是否被违反。
- 存量违规只记录、不顺手重写：规则见 `docs/testing.md` 的「发现但本次不修的存量测试违规」。

## 机械类约束候选（待转 ESLint / CI）

以下目前只能靠评审发现；升级为确定性检查后再从文档删除。

- `eslint` `no-restricted-imports`：禁用 `antd` 的 `message` / `notification` / `Modal`（统一走 `feedback` 层与 `AppModal`）。
- `eslint` 边界规则：`src/renderer` 不得 import `src/main` 或 Node 内置模块（渲染层不碰 SQLite / Node 全局）。
- `eslint` `no-restricted-syntax` 或成员限制：只读扫描禁用 `repository.findSync`（用 `idsSync()` / `findFieldsSync()`）。
- `eslint-plugin-jsx-a11y` 加局部规则：只有图标或符号的控件需要 `aria-label`，非 `<button>` 的可点击元素需要 `pressable()`（行为规则见 `renderer.md` 的「可访问性」）。
- 依赖 / 构建检查：禁止引入依赖 TS 编译器 API 的 loader；webpack 不得低于 5.114.3（细节见 `build-release.md`）。
- 已有自动化：commitlint（Conventional Commits）、Husky + lint-staged、`.github/workflows/test.yml`（lint / typecheck / test）。
