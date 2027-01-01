# 01: ESLint 规则自测接缝与 antd 导入限制升级

**What to build:** 业务代码直接导入 antd 的 `message` / `notification` / `Modal` 时，`pnpm lint` 以 `error` 失败；`AppModal` 与 feedback 层的合法直接使用不误报。同时建立可复用的 ESLint 规则自测接缝：用仓库真实 flat config 对内存源码片段调用 `lintText`，正反样例都断言严重级别为 `error`，供后续规则票直接复用。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] antd `message` / `notification` / `Modal` 的导入限制从 `warn` 提升为 `error`，保留 `AppModal` 与 feedback 层两个窄豁免
- [ ] 规则错误信息继续指向 feedback 层与 `AppModal`，可指导修复
- [ ] 规则自测使用真实 ESLint 配置与 `lintText`：业务源码导入被禁 API 返回 `error`；两个豁免路径不报错
- [ ] 规则自测在规则被删除或被降级为 `warn` 时失败
- [ ] `pnpm lint` 通过，现有相关测试通过
