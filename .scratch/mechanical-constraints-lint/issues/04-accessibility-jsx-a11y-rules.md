# 04: 可访问性 jsx-a11y 最小规则集

**What to build:** 新增 `eslint-plugin-jsx-a11y` 开发依赖，启用覆盖可访问名称、角色与交互语义的最小规则子集，修复现有可访问性违例后以 `error` 级别生效。`pressable()` 的展开不写自定义 lint 规则，继续由组件测试与 code-review 把关。

**Blocked by:** 01（ESLint 规则自测接缝与 antd 导入限制升级）

**Status:** ready-for-agent

- [ ] 新增 `eslint-plugin-jsx-a11y` 开发依赖并同步锁文件
- [ ] 仅启用覆盖可访问名称、角色与交互语义的最小子集，以 `error` 级别生效；不启用与项目现状冲突的风格类规则
- [ ] 修复现有可访问性违例：优先修正组件语义或补可访问名称，不靠无说明的 `eslint-disable` 压制
- [ ] 规则自测：缺少可访问名称的图标控件、语义错误的交互元素报 `error`；带合法 `aria-label` / 正确语义的样例不报错
- [ ] 不新增 `pressable()` 自定义 lint 规则，`pressable()` 展开仍由组件测试与 code-review 把关
- [ ] `pnpm lint`、`pnpm typecheck` 与受影响组件测试通过
