# 05: 修复可访问树按钮角色缺失差异

**What to build:** 在 happy-dom 环境下，搜索控件的展开 / 折叠按钮在可访问树中按 `role="button"` 与可访问名称可被查询，`Search` 套件的 4 个失败用例在临时 happy-dom 下通过，且查询仍使用 role 与可访问名称。

**Blocked by:** 01 happy-dom 依赖、共享垫片与自测

**Status:** resolved

- [x] 查清根因：元素在 DOM 中存在但 `getByRole` 可访问角色列表缺失，定位到 happy-dom 的可见性 / 样式计算或可访问性实现差异（附证据）
- [x] 在不改产品代码、不改测试查询方式（不改成 class / test id 查询）、不放宽断言的前提下修复
- [x] `Search` 套件在 happy-dom 下全部通过；jsdom 下仍通过
- [x] 在反馈中记录根因、修复方式与维护注意；`pnpm typecheck && pnpm lint` 通过

## Comments

### 2027-01-02 — 根因

`@testing-library/dom` 的 `getByRole` 通过 `isInaccessible` 读取 `getComputedStyle(element).display` 过滤候选。
happy-dom 21.0.4 在祖先属性变化后会把后代的计算样式留在旧值：根元素 `className` 从折叠态类切到展开态类后，
`button.regex-toggle` 与 `span.close` 图标仍在 DOM 中，但计算样式仍是折叠态规则
`.collapsed input, .collapsed .close, .collapsed .regex-toggle { display: none }` 的 `display: none`，因此被可访问树排除。

探针证据（`.local/` 临时探针，未提交）：

- 展开前后 `button.regex-toggle` 的计算样式：`display` 始终 `none`；用 `cloneNode` 换一个新节点则立即得到 `inline-block`。
- 最小纯 DOM 复现：根 `.a > 中间层 > .regex-toggle`，规则 `.a .regex-toggle { display: none }`；
  折叠时读一次 `getComputedStyle(btn).display` 得 `none`，把根 `className` 改成 `.b` 后仍为 `none`，且 `btn.matches(selectorText)` 仍返回 `true`。
- 根因在 happy-dom 的缓存失效：`CSSComputedStyle` 用 `Node[affectsCache]` 失效后代缓存，但 `QuerySelector.matches` 只为
  实际走过并注册的节点写入 `affectsCache`。后代选择器（如 `.collapsed .regex-toggle`）在中间节点匹配失败时不会把缓存项注册到更上层的根节点，
  根节点 `setAttribute('class')` 触发的 `clearCache` 清不到这条缓存；`cache.matches` 的旧匹配与 `cache.computedStyle` 的
  `CSSPropertyManager` 一起让计算样式停在折叠态。直接父节点变化时能失效、隔代祖先变化时失效不全，故是一个与节点层级有关的缓存失效缺陷，
  与可访问性实现无关。

### 2027-01-02 — 修复

- 在 `test/happy-dom-compat.js` 新增第 5 段测试环境垫片（现有 1–4 段原样保留，追加在文件末尾，仅当 `'happyDOM' in window` 时执行，jsdom 下整段跳过、无副作用）：
  - 包装 `Element.prototype` 的属性写入方法（`setAttribute` / `setAttributeNS` / `removeAttribute` / `removeAttributeNS` /
    `toggleAttribute` / `setAttributeNode` / `setAttributeNodeNS`），每次调用递增一个样式代数；React、styled-components、
    happy-dom 自身的 `className` / `classList` / `style` setter 都经过这些方法。
  - 包装 `window.getComputedStyle`（压在第 4 段颜色归一化 Proxy 外层，保留其行为）：查询元素时若代数已变，
    沿元素到根逐级清空 happy-dom 内部 `cache.matches` 并置空 `cache.computedStyle.result`，然后把该元素及其祖先标记为已刷新；
    遇到本代数已刷新的祖先即停止，避免每个候选重复清祖先链。内部 `cache` 符号按描述名定位（happy-dom 仅 ESM，Jest 测试内无法直接
    `require` 其内部模块），并用鸭子类型校验 `matches` 为 Map 类对象（跨 realm 不能用 `instanceof Map`）。
  - 查询写法、断言、产品代码、`dom-accessibility-api` 均未改动。
- `test/happyDomCompat.test.ts` 增加一条垫片自测：根祖先 > 中间层 > 后代，祖先类名切换后后代 `display` 从 `none` 变为 `block`；
  jsdom 下同样通过（验证垫片是 no-op）。

### 2027-01-02 — 验证与判别力

- happy-dom（`@happy-dom/jest-environment`）：`Search.test.tsx` 12/12 通过；`test/happyDomCompat.test.ts` 7/7 通过；
  抽查 `Kanban.form.test.tsx` 6/6 通过（约 10.3 s，与评估阶段 happy-dom 耗时一致）。
- jsdom（默认配置）：`Search.test.tsx` 与 `test/happyDomCompat.test.ts` 共 19/19 通过。
- 判别力探针（`.local/discriminative.test.tsx`，未提交，happy-dom）：`display:none` 按钮、`visibility:hidden` 子按钮、
  `aria-hidden="true"` 子按钮与隐藏祖先内的子按钮仍被 `queryByRole` 排除；祖先类名切换后角色可见性恢复；
  故意写错的预期断言（断言 `display:none` 按钮可被查到）按预期失败（`Received: null`），确认可见性语义与断言未变恒真。
- `pnpm typecheck && pnpm lint` 通过。

### 维护注意

- 垫片依赖 happy-dom 的内部缓存形状：`cache` 符号描述名、`cache.matches` 为 Map 类对象、`cache.computedStyle` 为
  `{ result: WeakRef<CSSPropertyManager> | null }`，以及属性变更经过 `Element.prototype` 方法。形状校验不通过时垫片静默跳过
  （不误伤其他行为），但 `Search` 套件与 `happyDomCompat.test.ts` 会重新失败作为信号。
- 升级 happy-dom 时先跑 `test/happyDomCompat.test.ts` 与 `Search.test.tsx`；若新版本已自行修复失效逻辑，该垫片仅多一次清缓存开销，
  可评估移除；若缓存字段改名或改为 ESM 导入可用，则按新实现调整第 5 段。查询的增量清缓存按元素代数记账，稳定 DOM 下不重复清祖先链。
