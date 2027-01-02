# 01: happy-dom 依赖、共享垫片与自测

**What to build:** 把 happy-dom 接入测试开发依赖，并把两轮评估采用的 4 个测试环境级垫片整理为可维护的共享测试支撑：默认环境仍为 jsdom 时，垫片对 jsdom 无副作用、自测能守护 4 个垫片的语义、重交互套件可以在命令行临时切到 happy-dom 通过。后续 5 类差异修复与最终切换都建立在这个已验证的共享环境基线之上。

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] `happy-dom` 与 `@happy-dom/jest-environment` 加入 devDependencies（`^21.0.4`），lockfile 更新，生产依赖不变
- [x] 4 个测试环境级垫片集中到共享测试支撑并经 Jest 测试 setup 加载：隐藏 `AnimationEvent` / `TransitionEvent`、缺 doctype 时补 HTML5 doctype、`SVGElement` 布局属性缺失时返回 0、`getComputedStyle` 颜色归一化为 `rgb()` / `rgba()`
- [x] 垫片在 jsdom 下保持原有行为（不改变现有 jsdom 断言结果）；`setup-env` 与 `jsdom-compat` 的现有行为不受破坏
- [x] 新增一份垫片语义自测（沿用现有测试环境支撑自测的先例）；用临时预期失败断言确认垫片生效后断言仍能失败，并把判别力结果记录在反馈中
- [x] 用临时环境覆盖（如 CLI `--env` 指向 `@happy-dom/jest-environment`）运行两个重交互标记套件（卡片标记与看板标记，共 28 用例）全部通过
- [x] 因改动了共享测试支撑，按 `docs/testing.md` 在本地运行全量 `pnpm test`（仍为 jsdom）通过
- [x] `pnpm typecheck`、`pnpm lint` 通过；不改产品代码、不改测试断言、不改全局 `testTimeout`
- [x] 在反馈中记录垫片实现要点、对第三方实现（happy-dom、`@rc-component/motion`、styled-components）的依赖与维护风险，供 08 写入 ADR 与测试规范

## Comments

2027-01-02（实现，提交见本分支实现提交）：

- 依赖：`happy-dom@^21.0.4`、`@happy-dom/jest-environment@^21.0.4` 加入 devDependencies，lockfile 更新，生产依赖未变。
- 共享垫片：`test/happy-dom-compat.js`，由 `jest.config.js` 的 `setupFilesAfterEnv` 在 `test/jsdom-compat.js` 之前加载（颜色归一化 Proxy 在内层，textarea 度量 Proxy 在外层，两者在 jsdom 与 happy-dom 下都生效）。四项垫片：
  - 删除 `window` 及原型链上可配置的 `AnimationEvent` / `TransitionEvent`，让 `@rc-component/motion` 模块加载时的 `'AnimationEvent' in win` / `'TransitionEvent' in win` 检测与 jsdom 一样判定不支持动效。
  - 缺 doctype 时插入 `<!DOCTYPE html>`（`@hello-pangea/dnd` 依赖）。
  - `SVGElement.prototype` 的 6 个布局属性读取继承 getter，缺失或返回非有限值时回退 0（`Bar.tsx` 的 `<svg>` 测量）。
  - 包装 `getComputedStyle`，仅对 jsdom 会归一化的颜色/边框/背景属性把 hex 转成 `rgb()` / `rgba()`，alpha 序列化对齐 jsdom，跳过引号与 `url()`；不覆盖内联 `style`。
  - 四项在 jsdom 下均为无副作用（事件构造器不存在、已有 doctype、映射后颜色值本就无 hex）。
- 自测：`test/happyDomCompat.test.ts`（6 用例）在默认 jsdom 与 happy-dom 下均通过，含样式表颜色与 `jsdom-compat` textarea 代理链组合。
- 判别力：临时探针 4 条故意错误断言（`display:none` 被 `getByRole` 排除、焦点位置、计算样式颜色、Escape 处理器被调用）在 happy-dom + 垫片下 **4 failed / 4 total**，失败原因均符合预期；探针已删除。
- 重交互套件 happy-dom（`--env @happy-dom/jest-environment`）：`CardEditor.marks` 14/14（21.266 s）、`BoardEditor.marks` 14/14（18.842 s），合计 28/28；Jest Time 22.856 s，shell 墙钟 24 s。默认 jsdom 全量中同样通过（180.837 s / 167.751 s）。
- 全量默认 jsdom `pnpm test`：185/185 套件、1,811/1,811 用例通过，Jest Time 307.435 s，shell 墙钟 309 s。首次全量因 worktree 安装跳过 Electron 二进制导致 `AutoUpdater.test.ts` 无法加载，补给本机缓存的 Electron 45.8.2 二进制后重跑全绿，与本次改动无关。
- `pnpm typecheck`、`pnpm lint` 通过；未改产品代码、现有断言与全局 `testTimeout`，未 mock 应用内部。
