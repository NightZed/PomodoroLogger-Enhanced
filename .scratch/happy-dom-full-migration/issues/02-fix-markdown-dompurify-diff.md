# 02: 修复 markdown / DOMPurify 清洗差异

**What to build:** 在 happy-dom 环境下，markdown 渲染与 DOMPurify 清洗结果与 jsdom 一致：`formatMarkdown`（5 个失败用例）与 `Card`（10 个失败用例）两个套件在临时 happy-dom 环境下全部通过，且不削弱安全断言。先查清根因与证据，再选择最小、可解释的测试环境或测试支撑修复；如果必须改产品代码、放宽或跳过断言，停下并报告。

**Blocked by:** 01 happy-dom 依赖、共享垫片与自测

**Status:** ready-for-agent

- [ ] 根因调查结论：差异来自 happy-dom 的 DOM 行为还是 DOMPurify 的能力检测 / 清洗路径（附可复核的证据与最小复现思路）
- [ ] 修复后 `formatMarkdown` 与 `Card` 两个套件在 happy-dom 下全部通过；原有清洗安全断言（危险脚本、`javascript:` 协议、内联事件等）保留且未放宽
- [ ] 修复不改变产品代码；如改动共享测试支撑，在 jsdom 下两个套件仍通过
- [ ] 用临时预期失败断言确认相关断言判别力未被削弱
- [ ] 在反馈中记录根因、修复位置与方式、是否引入新垫片及风险；`pnpm typecheck && pnpm lint` 通过
