# 06: 修复 Storage.prototype spy 差异

**What to build:** 在 happy-dom 环境下，对 `Storage.prototype` 的 `jest.spyOn` 能按现有测试语义观察到 `removeItem` 调用，`UserGuide/actions` 的「引导完成后移除保存的引导进度」用例在临时 happy-dom 下通过，不改应用代码与断言。

**Blocked by:** 01 happy-dom 依赖、共享垫片与自测

**Status:** resolved

- [x] 查清根因：happy-dom 的 `Storage` 实现、实例方法与 `Storage.prototype` 的关系，或 `localStorage` 宿主对象差异（附证据）
- [x] 优先通过对齐测试环境宿主对象行为 / 测试环境兼容方式修复，不改应用代码、不放宽断言
- [x] `UserGuide/actions` 套件在 happy-dom 下全部通过；jsdom 下仍通过
- [x] 在反馈中记录根因、修复方式与维护注意；`pnpm typecheck && pnpm lint` 通过

## Comments

2027-01-02（实现，提交见本分支实现提交）：

- 根因：happy-dom 的 `Storage` 构造函数（`node_modules/happy-dom/lib/storage/Storage.js`）返回一个 Proxy；其 `get` trap 每次读成员都先调 `ClassMethodBinder.bind(property)`，再从 target 取值。`ClassMethodBinder.bind`（`node_modules/happy-dom/lib/utilities/ClassMethodBinder.js`）从 `Storage.prototype` 取 descriptor，并用 `Object.defineProperty(target, name, { ...descriptor, value: descriptor.value.bind(target) })` 把绑定后的函数定义为实例自身属性。`BrowserWindow` 构造时创建 `new Storage()` 单例作为 `localStorage` / `sessionStorage`（`BrowserWindow.js` 的 `get localStorage()` / `get sessionStorage()`）。
- 触发路径：`actions.test.ts` 首个用例「advances to the next step and quits at the end」在 spy 之前调用 `nextStory()` 走到末尾，触发 `window.localStorage.removeItem`（`actions.ts:65`），happy-dom 此时把原始 `removeItem` 绑定为 `localStorage` 实例 own property；下一个用例「引导完成后移除保存的引导进度」再执行 `jest.spyOn(Storage.prototype, 'removeItem')`，只替换了原型方法，实例自身属性遮蔽原型，spy 观察到 0 次调用。jsdom 的 Storage 方法只在原型上、不在实例绑定，所以同一断言在 jsdom 下成立。
- 修复：`test/happy-dom-compat.js` 末尾新增第 5 个垫片段落（不改动原有 1–4 段，仅更新文件头说明）。仅在 `window.happyDOM` 存在时执行（happy-dom + `@happy-dom/jest-environment` 提供，jsdom 下整段跳过、无副作用），对 `window.localStorage` / `window.sessionStorage` 的每个 `Storage.prototype` own 成员（除 `constructor`）在实例上定义为 getter，读取时转发 `Reflect.get(prototype, property, this)`，使方法每次解析到当前原型，spy 可观察；happy-dom Proxy 的 `defineProperty` trap 会调用 `preventBinding`，阻止 binder 再次安装 own 方法。命名/索引项访问、`length`、`key`、`clear` 仍走原 Storage Proxy 语义；只改实例成员、不改 `window.localStorage` 属性，`updateNotesCache.test.ts` 对 `window.localStorage` 的替换/恢复不受影响。
- 自测：`test/happyDomCompat.test.ts` 新增 1 个用例（共 7 个）：先预调用 `localStorage` / `sessionStorage` 的 `removeItem`，再 spy `Storage.prototype.removeItem`，断言两条后续调用都被观察到；修复前在 happy-dom 下红（Number of calls: 0）、jsdom 下绿，修复后两边绿。
- 验证：happy-dom 下 `UserGuide/actions.test.ts` 6/6 通过、自测 7/7 通过；默认 jsdom 下两套件同样通过；happy-dom 下其余 Storage 相关套件（`updateNotesCache`、`UpdateController`、`UpdateNotes`、`updatePreview`、`UserGuide/HelpIcon`、`UserGuide/UserGuide`）6 套件 61 用例全部通过。
- 判别力：临时探针（不提交）在 happy-dom + 垫片下验证 spy 仍记录并转发真实删除（通过）；故意错误的参数断言失败（Expected `"wrong-key"` / Received `"probe-arg"`、1 call）、故意错误的调用次数断言失败（Expected 2 / Received 1），结果 2 failed / 3 total。
- 维护注意：本垫片依赖 happy-dom 的 Storage 实例为 Proxy、`get` 经 `Storage.prototype` 解析成员、`defineProperty` trap 把访问器写到包装的 target 上且先阻止 binder 绑定，以及 `window.happyDOM` 全局存在；升级 happy-dom 或 `@happy-dom/jest-environment` 时重跑 `test/happyDomCompat.test.ts` 与 UserGuide / updateNotes 相关套件。若 happy-dom 未来不再把方法绑定到实例，本段应自动无害或可删除。
- `pnpm typecheck` 与 `pnpm lint` 通过；未改产品代码、未放宽断言、未删除或跳过用例、未 mock 应用内部模块。
