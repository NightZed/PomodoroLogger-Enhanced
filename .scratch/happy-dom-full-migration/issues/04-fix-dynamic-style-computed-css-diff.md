# 04: 修复动态样式 / 主题变量计算样式差异

**What to build:** 在 happy-dom 环境下，`WindowControls` 的悬停样式计算与组件行为一致，使「点最小化前先去掉悬停高亮」用例在临时 happy-dom 下通过且不削弱断言。

**Blocked by:** 01 happy-dom 依赖、共享垫片与自测

**Status:** resolved

- [x] 查清根因：动态类名、主题 CSS 变量、选择器匹配或 `getComputedStyle` 实现差异（附证据）
- [x] 在不改产品代码、不改测试断言语义的前提下修复；记录修复位置与方式
- [x] `WindowControls` 套件在 happy-dom 下全部通过；jsdom 下仍通过
- [x] 在反馈中记录新增 / 修改的垫片或兼容逻辑及其维护注意；`pnpm typecheck && pnpm lint` 通过

## Comments

2027-01-02（实现，提交见本分支实现提交）：

- 根因不是 styled-components 动态类或选择器匹配：探针输出显示 `fireEvent.mouseEnter` 后按钮 class 正确变为 `is-hovered`，`document.styleSheets` 中也有匹配规则 `.iMcwRi button.is-hovered { background-color: var(--pl-bg-hover); color: var(--pl-text); }`。差异来自两点叠加：
  - `WindowControls` 测试只 render 组件本身，没有 `GlobalStyle` / `applyTheme()`，因此 `--pl-bg-hover`、`--pl-text` 等 `--pl-*` 主题变量在文档中未定义。
  - 对未定义的 `var()`，happy-dom 的 `CSSVariableFormatter.resolveVariables`（`node_modules/happy-dom/lib/css/declaration/property-manager/utilities/CSSVariableFormatter.js`）把它解析成空串，`CSSComputedStyle` 遇到空值直接跳过该声明，`background-color` 回落到前面的 `background: transparent`；jsdom（cssstyle）不解析 `var()`，计算值原样保留 `var(--pl-bg-hover)`，所以既有断言 `not.toBe(idle)` 在 jsdom 下成立靠的是字面量文本，而 happy-dom 下 idle 与 hover 的 `backgroundColor` 都等于 `transparent`。
  - 复现证据（临时探针，已删除）：happy-dom 下 idle/hover 均为 `{"backgroundColor":"transparent","background":"transparent"}`；jsdom 下 idle 为 `rgba(0, 0, 0, 0)`、hover 为 `var(--pl-bg-hover)`。在 happy-dom 中给 `document.documentElement.style` 设置 `--pl-bg-hover: rgba(255, 255, 255, 0.08)` 后，hover 立即解析为 `rgba(255, 255, 255, 0.08)`。
- 修复方式：在共享测试支撑 `test/happy-dom-compat.js` 末尾新增第 5 段垫片（既有 1–4 段原样保留、未重排），仅在 happy-dom（`window.happyDOM` 为对象）下向 `document.head` 追加 `<style data-happy-dom-compat="theme-variables">`，以 `:root` 规则发布 `toCssVariables(lightTokens)` 的 13 个颜色变量（与 `useThemeTokens()` 的初始 token 一致）。变量名与值直接取自产品真实模块 `src/renderer/theme/applyTheme.ts` / `src/renderer/theme/tokens.ts`（在 happy-dom 分支内懒 `require`），不手工复制调色板；jsdom 下不执行、无副作用。未改产品代码、未改 `WindowControls.test.tsx` 断言、未 mock 应用内部。
- 自测：`test/happyDomCompat.test.ts` 末尾新增 `resolves theme colour variables in stylesheet rules`（共 7 用例），验证样式表规则中的 `var(--pl-bg-hover)` 在 happy-dom 下解析为 `rgba()` 实际颜色且与 idle 不同，在 jsdom 下仍保留 `var(--pl-bg-hover)` 字面量且垫片不改写它。
- 维护注意：该垫片依赖 `@happy-dom/jest-environment` 暴露 `window.happyDOM`、happy-dom 从 `:root` 样式表规则收集并解析 `var()`、以及测试默认 token 为 `lightTokens`；同时它让 setup 阶段加载 `src/renderer/theme/{applyTheme,tokens}`（依赖 Babel 对 `.ts` 的转换）。升级 happy-dom、调整主题入口或默认 token 时，需要回归 `test/happyDomCompat.test.ts` 与 `WindowControls.test.tsx`，并请 08 将“第 5 个主题变量垫片”写入 ADR / `docs/testing.md`（`test/happy-dom-compat.js` 顶部概览仍写着 four shims，未在本次重排现有段落时改动）。
- 验证：
  - happy-dom（`--env node_modules/@happy-dom/jest-environment/lib/index.js`）：`WindowControls.test.tsx` 9/9、`test/happyDomCompat.test.ts` 7/7 通过。
  - 默认 jsdom：同样两个套件 16/16 通过；`pnpm test test/happyDomCompat.test.ts` 7/7 通过。
  - 影响面回归：happy-dom 下与 `getComputedStyle` / 主题变量相关的 13 个套件（`BoardBrief`、`BoardEditor.marks`、`BoardMarkPanel`、`BoardPicker`、`Card.marks`、`CardEditor.marks`、`CardPicker`、`Kanban.overview`、`MergeConflictDialog`、`Timer`、`Setting`、`ThemeController`、`applyTheme`）283/283 通过。
  - 判别力：临时探针 2 条故意错误断言（hover 后背景应等于 idle；点击最小化后高亮应仍不等于 idle）在 happy-dom + 垫片下 **2 failed / 2 total**，实际值分别为 `rgba(15, 15, 30, 0.04)` 与 `transparent`，说明断言未被垫片变恒真；探针已删除。
  - `pnpm typecheck && pnpm lint` 通过。
