# 06: 修复 Storage.prototype spy 差异

**What to build:** 在 happy-dom 环境下，对 `Storage.prototype` 的 `jest.spyOn` 能按现有测试语义观察到 `removeItem` 调用，`UserGuide/actions` 的「引导完成后移除保存的引导进度」用例在临时 happy-dom 下通过，不改应用代码与断言。

**Blocked by:** 01 happy-dom 依赖、共享垫片与自测

**Status:** ready-for-agent

- [ ] 查清根因：happy-dom 的 `Storage` 实现、实例方法与 `Storage.prototype` 的关系，或 `localStorage` 宿主对象差异（附证据）
- [ ] 优先通过对齐测试环境宿主对象行为 / 测试环境兼容方式修复，不改应用代码、不放宽断言
- [ ] `UserGuide/actions` 套件在 happy-dom 下全部通过；jsdom 下仍通过
- [ ] 在反馈中记录根因、修复方式与维护注意；`pnpm typecheck && pnpm lint` 通过
