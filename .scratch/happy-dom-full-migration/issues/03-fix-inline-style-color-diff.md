# 03: 修复内联 style 颜色序列化差异

**What to build:** 在 happy-dom 环境下，元素内联样式颜色的序列化与 jsdom / 浏览器一致，使 `BoardTimeline` 的看板颜色开关用例在临时 happy-dom 下通过且断言强度不变（仍是 `rgb()` 颜色期望）。

**Blocked by:** 01 happy-dom 依赖、共享垫片与自测

**Status:** ready-for-agent

- [ ] 查清根因：happy-dom 对元素内联样式颜色值的序列化（如返回十六进制）与当前颜色归一化垫片未覆盖内联样式的关系（附证据）
- [ ] 在不改产品代码、不把断言放宽为宽松匹配的前提下修复（扩展测试环境颜色归一化或等效兼容方式）
- [ ] `BoardTimeline` 套件在 happy-dom 下全部通过；jsdom 下仍通过
- [ ] 在反馈中记录根因、修复方式与新垫片 / 扩展的维护注意；`pnpm typecheck && pnpm lint` 通过
