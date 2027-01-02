# 04: 修复动态样式 / 主题变量计算样式差异

**What to build:** 在 happy-dom 环境下，`WindowControls` 的悬停样式计算与组件行为一致，使「点最小化前先去掉悬停高亮」用例在临时 happy-dom 下通过且不削弱断言。

**Blocked by:** 01 happy-dom 依赖、共享垫片与自测

**Status:** ready-for-agent

- [ ] 查清根因：动态类名、主题 CSS 变量、选择器匹配或 `getComputedStyle` 实现差异（附证据）
- [ ] 在不改产品代码、不改测试断言语义的前提下修复；记录修复位置与方式
- [ ] `WindowControls` 套件在 happy-dom 下全部通过；jsdom 下仍通过
- [ ] 在反馈中记录新增 / 修改的垫片或兼容逻辑及其维护注意；`pnpm typecheck && pnpm lint` 通过
