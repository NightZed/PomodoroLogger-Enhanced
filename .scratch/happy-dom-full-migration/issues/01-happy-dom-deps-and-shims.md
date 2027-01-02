# 01: happy-dom 依赖、共享垫片与自测

**What to build:** 把 happy-dom 接入测试开发依赖，并把两轮评估采用的 4 个测试环境级垫片整理为可维护的共享测试支撑：默认环境仍为 jsdom 时，垫片对 jsdom 无副作用、自测能守护 4 个垫片的语义、重交互套件可以在命令行临时切到 happy-dom 通过。后续 5 类差异修复与最终切换都建立在这个已验证的共享环境基线之上。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `happy-dom` 与 `@happy-dom/jest-environment` 加入 devDependencies（`^21.0.4`），lockfile 更新，生产依赖不变
- [ ] 4 个测试环境级垫片集中到共享测试支撑并经 Jest 测试 setup 加载：隐藏 `AnimationEvent` / `TransitionEvent`、缺 doctype 时补 HTML5 doctype、`SVGElement` 布局属性缺失时返回 0、`getComputedStyle` 颜色归一化为 `rgb()` / `rgba()`
- [ ] 垫片在 jsdom 下保持原有行为（不改变现有 jsdom 断言结果）；`setup-env` 与 `jsdom-compat` 的现有行为不受破坏
- [ ] 新增一份垫片语义自测（沿用现有测试环境支撑自测的先例）；用临时预期失败断言确认垫片生效后断言仍能失败，并把判别力结果记录在反馈中
- [ ] 用临时环境覆盖（如 CLI `--env` 指向 `@happy-dom/jest-environment`）运行两个重交互标记套件（卡片标记与看板标记，共 28 用例）全部通过
- [ ] 因改动了共享测试支撑，按 `docs/testing.md` 在本地运行全量 `pnpm test`（仍为 jsdom）通过
- [ ] `pnpm typecheck`、`pnpm lint` 通过；不改产品代码、不改测试断言、不改全局 `testTimeout`
- [ ] 在反馈中记录垫片实现要点、对第三方实现（happy-dom、`@rc-component/motion`、styled-components）的依赖与维护风险，供 08 写入 ADR 与测试规范
