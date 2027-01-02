# 05: 修复可访问树按钮角色缺失差异

**What to build:** 在 happy-dom 环境下，搜索控件的展开 / 折叠按钮在可访问树中按 `role="button"` 与可访问名称可被查询，`Search` 套件的 4 个失败用例在临时 happy-dom 下通过，且查询仍使用 role 与可访问名称。

**Blocked by:** 01 happy-dom 依赖、共享垫片与自测

**Status:** ready-for-agent

- [ ] 查清根因：元素在 DOM 中存在但 `getByRole` 可访问角色列表缺失，定位到 happy-dom 的可见性 / 样式计算或可访问性实现差异（附证据）
- [ ] 在不改产品代码、不改测试查询方式（不改成 class / test id 查询）、不放宽断言的前提下修复
- [ ] `Search` 套件在 happy-dom 下全部通过；jsdom 下仍通过
- [ ] 在反馈中记录根因、修复方式与维护注意；`pnpm typecheck && pnpm lint` 通过
