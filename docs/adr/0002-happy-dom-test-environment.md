# 测试默认 DOM 环境切换为 happy-dom

2027-01-02，全库测试的 Jest 默认 DOM 环境从 `jsdom`（`jest-environment-jsdom`）切换为 `happy-dom`（`@happy-dom/jest-environment`，`happy-dom@^21.0.4`），`jsdom` 只保留为个别套件的例外环境，目标与现状均为 0 例外。切换只改测试环境、测试支撑与 Jest 配置，不改产品代码、不放宽或删除断言、不跳过用例、不 mock 应用内部，也不修改全局 `testTimeout`（仍为 30 秒）。

## 背景

jsdom 下带可访问名称的角色查询（`getByRole(role, { name })`）会对每个候选重算样式级联：`@testing-library/dom` 的 `isInaccessible` 读取 `display` / `visibility`，每次 `getComputedStyle` 都按当前样式表重算约两千条 antd 与 styled-components 规则。2027-01-02 本地全量 `pnpm test` 约 300.7 秒，CI `Test` 步骤约 3 分钟。

两轮受控评估（2027-01-02，本地 Windows 10 + 4 核 + Node v26.13.1 + pnpm 11，`maxWorkers=4`，`happy-dom@21.0.4`）：

- 第一轮：`CardEditor.marks` 单套件 jsdom 126.8 秒对 happy-dom 23.0 秒（约 5.5 倍），但 14 个用例中 1 个「Escape 关闭面板并归还焦点」失败——antd Popover 的离场动效在 happy-dom 下不结束、面板未卸载。为不引入环境特化垫片或改变语义，结论为停止。原始数据见本节末的提交历史。
- 第二轮：在 4 个测试环境级垫片（隐藏 `AnimationEvent` / `TransitionEvent`、缺 doctype 时补 HTML5 doctype、`SVGElement.prototype` 布局属性返回 0、`getComputedStyle` 颜色归一化为 `rgb()` / `rgba()`）下，17 个 DOM 较重候选套件 306 用例全部通过，套件耗时之和 833.1 秒 → 211.4 秒（约 3.9 倍；两次同配置运行的墙钟约 3.5–4.2 倍改善）；全量 dry-run 180 / 187 套件通过（1,797 / 1,819 已报告用例通过，6 个套件共 22 个用例失败，另有 `screenshot` 套件因 worker 崩溃未运行 3 个用例；该套件已随截图功能退役删除），本地墙钟 116.6 秒。结论为「部分迁移可行，未达到可全量切换」，建议只对重交互编辑器套件使用混合环境。
- 用户决定测试默认只维护一个 DOM 环境：全量切换到 happy-dom，逐项查清并修复剩余 5 类差异，而不是长期保留两套环境。剩余的 6 类差异（按根因合并为 7 个新垫片，见下表第 5–11 项）先查根因、只改测试支撑解决：DOMPurify 的 `Node.prototype.nodeName` 与 `NodeIterator` 行为差异、`Card` 懒渲染依赖的 `IntersectionObserver`、内联 `style` 颜色序列化、未定义主题 `var()` 的计算样式、祖先属性变更后的选择器缓存失效、`Storage` 方法绑定到实例。

迁移后（2027-01-02，本机单次全量观测）：185 / 185 套件、1,818 / 1,818 用例全部通过，0 失败、0 跳过、0 个 jsdom 例外；Jest 自报 `Time` 114.047 秒，shell 墙钟约 116 秒（多次全量 114–132 秒）；JUnit 最重用例 3.147 秒，没有达到 30 秒的用例。迁移前同一机器上的 jsdom 全量基线为 185 套件 / 1,811 用例（Jest 307.435 秒、墙钟 309 秒；用例数差额为 7 个新增垫片自测）。CI `Test` 步骤基线约 177 秒（2027-01-02 截图退役后的 master 运行 53280873869），迁移后的 CI 数据在推送后的 PR 上确认。

## Considered Options

- **保持 jsdom 默认、只对重交互编辑器套件用混合环境**（第二轮评估的建议）：需要长期同时维护 jsdom 与 happy-dom 两套行为、两套排障路径，且其余套件仍承担 jsdom 样式级联成本；放弃。
- **切到真实浏览器组件层（Playwright / Vitest browser 等）**：引入浏览器安装与守护进程依赖，成本与 CI 时长风险高，超出本次范围；放弃。
- **全量切换到 happy-dom，把差异收敛到共享测试环境垫片与 0 例外**（采用）：单一默认环境；垫片集中在一个文件并被一份语义自测守护，依赖的第三方内部行为逐项记录在案，升级时按清单回归。

## Consequences

### 测试环境级垫片（11 个）

全部集中在 `test/happy-dom-compat.js`，由 `jest.config.js` 的 `setupFilesAfterEnv` 在 `test/jsdom-compat.js` 之前加载。每段都记录了维护风险；不触碰产品代码与测试断言。

| # | 垫片 | 原因（happy-dom 与 jsdom 的差异） | 依赖的第三方 / 引擎内部行为 |
| --- | --- | --- | --- |
| 1 | 从 `window` / `globalThis` 及原型链删除可配置的 `AnimationEvent` / `TransitionEvent` 构造器 | antd 打包的 `@rc-component/motion` 在模块加载时按 `'AnimationEvent' in win` / `'TransitionEvent' in win` 检测 CSS 动效能力；jsdom 没有这两个构造器，动效被视为不支持而同步完成（Popover/Select 立即卸载、焦点立即归还）；happy-dom 定义了它们，离场动效等待结束事件导致面板不卸载 | `@rc-component/motion`（`es/util/motion.js`）的存在性 `in` 检测与模块首次导入时机；构造器保持可配置。若其改检测方式或 antd 开始依赖真实动效事件，需移除并重评动效相关套件 |
| 2 | 文档缺少 doctype 时插入 HTML5 `<!DOCTYPE html>` | `@hello-pangea/dnd` 在拖拽开始时检查 `document.doctype`，缺失 HTML5 doctype 会警告并拒绝支持拖拽；jsdom 文档自带 doctype，happy-dom 默认文档没有 | happy-dom 默认文档保持无 doctype（若未来自带则退化为 no-op）；`document.implementation.createDocumentType` 在两个环境都可用 |
| 3 | 仅当继承 getter 缺失或返回非有限数时，为 `SVGElement.prototype` 的 `clientWidth` / `clientHeight` / `offsetWidth` / `offsetHeight` / `scrollWidth` / `scrollHeight` 返回 0 | `Bar.tsx` 测量 `<svg>`；happy-dom 的布局 getter 只定义在 `HTMLElement` / `Element`，SVG 上读取为 `undefined`，尺寸变成 `NaN` 并触发 React 属性告警（console gate 失败）；jsdom 的 `Element` getter 对 SVG 返回 0。先读取继承 getter，真实数值存在时保留 | happy-dom 的布局 getter 所属原型与 SVG 不继承；jsdom 的 `Element` getter 返回 0。若测试需要真实 SVG 布局尺寸，这些零值会屏蔽测量，应改用专门的环境覆盖而不是改默认垫片；happy-dom 若开始实现 SVG 布局则保留其数值 |
| 4 | 包装 `window.getComputedStyle`，仅对 jsdom 会序列化成 `rgb()` / `rgba()` 的颜色 / 边框 / 背景属性把 hex token 转成 `rgb()` / `rgba()`，跳过引号字符串与 `url()` | styled-components 主题、对比度计算、色块断言读取 `getComputedStyle(...).color` / `.backgroundColor` 等，期望 jsdom / Chromium 的 `rgb()` / `rgba()` 序列化；happy-dom 返回 authored hex（如 `#f2d600`、`#12345680`）。规格文件 `COLOR_PROPERTIES` 与 alpha 百分比对齐规则（如 `0x80` → `0.5`）对齐 jsdom 的 `cssstyle` / `@asamuzakjp/css-color` | happy-dom 计算样式的颜色属性含原始 hex；`COLOR_PROPERTIES` 清单与 jsdom 序列化一致；styled-components 同时输出 hex、`rgb()` 与 `var()`。若 happy-dom 自行返回 `rgb()`，`#` 快路径令其退化为 pass-through。与 `test/jsdom-compat.js` 的 textarea 度量代理叠加（见下） |
| 5 | 在 `Node.prototype.nodeName` 基类 getter 对元素返回与非基类 `nodeName` 不一致时，安装标准 `nodeName` getter：元素委托 `Element.prototype` 原 getter，`Attr` / `DocumentType` 用 `name`，`ProcessingInstruction` 用 `target`，文本 / 注释 / `document` / fragment 返回标准常量 | DOMPurify 3.5.2 通过 `lookupGetter(Node.prototype, 'nodeName')` 缓存基类 getter 读取所有节点名；happy-dom 21.0.4 的基类 getter 恒返回 `''`，元素全被当成未知标签：白名单内 `<p>` 被移除，`<script>`、`onerror`、`javascript:`、`<style>` 漏过（`formatMarkdown` 5 个用例、`Card` 相关断言失败，安全相关） | happy-dom 只在 `Element.prototype` 覆盖 `nodeName`，`Attr` / `DocumentType` 暴露 `name`，`ProcessingInstruction` 暴露 `target`；DOMPurify 使用缓存的基类 getter。happy-dom 修复基类 getter 后探测不再修补，垫片自动退化为 no-op |
| 6 | 探测 `document.createNodeIterator` 在删除当前节点后是否继续访问后续兄弟；happy-dom 不继续时替换为基于文档序快照的迭代器（首次使用时快照、跳过已脱离 root 的子树，支持 `whatToShow` / `filter` / `nextNode` / `previousNode`） | DOMPurify 用一次 `createNodeIterator(root, SHOW_ELEMENT \| COMMENT \| TEXT \| PI \| CDATA, null)` 遍历并在遍历中删除危险节点；DOM 规范要求删除当前节点后继续访问后续节点；happy-dom 的 `NodeIterator` 委托 `TreeWalker`，节点被移除后 `parentNode` / `nextSibling` 均为 `null`，遍历在第一个被删节点停止，其后的 `<img onerror>`、`javascript:` 链接等未被清洗（安全相关） | happy-dom 的 `NodeIterator` 委托 `TreeWalker` 且 `createNodeIterator` 在 document 原型链上可写；DOMPurify 用 `createNodeIterator` 清洗。限制：快照不追踪遍历中途新增的节点（DOMPurify 只读 / 删节点，不受影响）；若未来测试依赖动态新增节点的迭代，需要收窄或重评。happy-dom 修复后探测不再替换 |
| 7 | 从 `window` / `globalThis` 及原型链删除可配置的 `IntersectionObserver` | `Card.tsx` 以 `IntersectionObserver` 存在为懒渲染条件；jsdom 没有该 API，卡片立即渲染 markdown；happy-dom 提供原生实现，但 detached 测试布局不触发交叉回调，卡片停在纯文本预览，`Card` 套件的 markdown 断言全部失败。隐藏后走与 jsdom 相同的立即渲染路径 | happy-dom 暴露可配置的 `IntersectionObserver`；产品的懒渲染能力检测方式。全套测试都看不到该 API，需要真实观察者行为的测试必须自装 stub（`Card.test.tsx` 已这样做并受自测覆盖） |
| 8 | 包装 `CSSStyleDeclaration.prototype.getPropertyValue`，复用第 4 项的颜色属性清单与归一化逻辑，把内联样式中含 `#` 的颜色读取归一化为 `rgb()` / `rgba()` | `element.style.backgroundColor` 等读取内联样式时，happy-dom 返回 authored hex（如 `#efd300`），jsdom / Chromium 返回 `rgb(239, 211, 0)`；`BoardTimeline` 的看板颜色开关用例断言 `rgb()` 失败。写入、`style` 属性文本、级联解析与 `removeProperty` 不动；`var(...)`、`url(...)`、引号字符串与自定义属性（如 `--pl-bg`）保持原值 | happy-dom 的 `CSSStyleDeclaration` 是 Proxy，所有内联属性读取（`style.backgroundColor`、`style['background-color']`、`style.getPropertyValue(...)`）都经由原型的 `getPropertyValue`；颜色属性清单与 jsdom 一致。`cssText` 与 `style` 属性序列化文本未归一化（当前无断言，若将来断言需扩展此段）；已是 `rgb()` / `rgba()` 的值不含 `#`，直接透传 |
| 9 | 仅在 `window.happyDOM` 存在时向 `document.head` 追加 `<style data-happy-dom-compat="theme-variables">`，以 `:root` 规则发布 `toCssVariables(lightTokens)` 的 13 个颜色变量 | 组件测试只渲染组件、不挂应用外壳（`GlobalStyle` / `applyTheme()`），`--pl-*` 主题变量未定义；happy-dom 把未定义的 `var()` 解析为空串并丢弃声明，hover 规则回落到 idle 值（`transparent`），`WindowControls` 的「最小化前去掉悬停高亮」断言 `not.toBe(idle)` 失败；jsdom 不解析 `var()`、计算值保留字面量 `var(--pl-bg-hover)` | `@happy-dom/jest-environment` 暴露 `window.happyDOM`；happy-dom 从 `:root` 样式表规则收集并解析 `var()`；默认测试 token 保持为 `lightTokens`；变量名与值直接取自 `src/renderer/theme/applyTheme.ts` 与 `src/renderer/theme/tokens.ts`（仅在 happy-dom 分支内 `require` 加载，依赖 Babel 对 `.ts` 的转换，不手工复制调色板） |
| 10 | 仅在 `window.happyDOM` 存在时，包装 `Element.prototype` 的 7 个属性写入方法（`setAttribute`、`setAttributeNS`、`removeAttribute`、`removeAttributeNS`、`toggleAttribute`、`setAttributeNode`、`setAttributeNodeNS`）递增样式代数；包装 `window.getComputedStyle`（压在颜色归一化外层，保留其行为），查询元素时代数已变则沿元素到根逐级清空 happy-dom 内部缓存的 `matches` map 并置空 `computedStyle.result`，按代数标记已刷新祖先 | `@testing-library/dom` 的 `getByRole` 通过 `isInaccessible` 读取 `display` / `visibility`；happy-dom 21.0.4 在祖先属性变化后后代缓存失效不全（后代选择器匹配未注册到更上层的根节点，`.collapsed .regex-toggle` 的 `display: none` 残留），`Search` 套件展开面板后按钮被可访问树排除 | happy-dom 的内部缓存形状：元素上的 `cache` 符号（按 `symbol.description === 'cache'` 定位）、`cache.matches` 为 Map 类对象（跨 realm 不能用 `instanceof Map`，以鸭子类型校验）、`cache.computedStyle` 为 `{ result: WeakRef<CSSPropertyManager> \| null }`；属性变更经过 `Element.prototype` 方法（React、styled-components、happy-dom 自身的 `className` / `classList` / `style` setter 都经过）。形状校验不通过时垫片静默跳过（不误伤其他行为），由 `Search.test.tsx` 与自测重新失败作为信号；happy-dom 自行修复后仅多一次清缓存开销 |
| 11 | 仅在 `window.happyDOM` 存在时，对 `window.localStorage` / `window.sessionStorage` 的每个 `Storage.prototype` own 成员（除 `constructor`）在实例上定义为 getter，读取时转发 `Reflect.get(prototype, property, this)` | happy-dom 的 `Storage` 构造函数返回 Proxy，`get` trap 经 `ClassMethodBinder.bind()` 把首次访问的成员绑为实例 own 方法，遮蔽原型；用例先调用 `localStorage.removeItem` 再 `jest.spyOn(Storage.prototype, 'removeItem')` 时 spy 观察到 0 次调用（`UserGuide/actions` 的引导进度用例失败）；jsdom 的 Storage 方法只在原型上 | happy-dom 的 Storage 实例为 Proxy、`get` 经 `Storage.prototype` 解析成员、`defineProperty` trap 会把访问器写到被包装的 target 并调用 `preventBinding` 阻止 binder 再装 own 方法，以及 `window.happyDOM` 全局存在。命名 / 索引项访问、`length`、`key`、`clear` 与迭代仍走原 Proxy 语义；只改实例成员、不改 `window.localStorage` 属性，测试对 `window.localStorage` 的替换 / 恢复（`updateNotesCache.test.ts`）不受影响 |

垫片在 jsdom 下的行为：第 1–4 项依赖 jsdom 本身已满足的条件（无动画事件构造器、自带 doctype、SVG 布局为 0、颜色序列化已是 `rgb()`），探测与透传不改变任何值；第 5–7 项靠行为探测（基类 `nodeName`、`NodeIterator` 删除当前节点后是否继续、构造器删除循环在 jsdom 下找不到属性），原环境不修补；第 8 项在 jsdom 下也包装 `getPropertyValue`，但 jsdom 的颜色值已不含 `#`，归一化直接透传；第 9–11 项整段以 `window.happyDOM` 守卫，jsdom 下不执行。因此 jsdom 例外套件仍按原行为运行，自测在两种环境下都通过。

### 已知差异与例外

当前 **0 个 jsdom 例外**（2027-01-02：185 / 185 套件、1,818 / 1,818 用例全部在默认 happy-dom 下通过）。目标保持 0 例外；个别套件若确属无法在 happy-dom 下无损对齐的引擎差异，才允许例外：在测试文件顶部第一行用 `/** @jest-environment jsdom */`，上方注释写明原因、影响套件与移除条件，并登记到 `docs/testing.md`「测试运行环境」的例外表。不默默加 docblock 回到 jsdom。

未加垫片的已知残余差异（不阻塞现有断言）：

- happy-dom 的 HTML parser 在非法嵌套 HTML（如 `<p><div>…</div></p>` 的尾随空 `<p>`）与 `<script>` 后的换行文本上，输出与 jsdom 有微小差异；`formatMarkdown` 产出的合法 HTML 与现有断言不受影响。
- `cssText` 与 `style` 属性的序列化文本不做颜色归一化（垫片 8 只覆盖属性读取）。
- `IntersectionObserver` 对全套测试隐藏（垫片 7），需要真实观察者行为的测试必须自装 stub。
- 垫片 6 的快照迭代器不追踪遍历中途新增的节点；垫片 10 只在构造时校验过 happy-dom 缓存形状，之后版本变化会静默跳过并由自测与套件暴露。
- `test/jsdom-compat.js` 仍为 `getComputedStyle` 补 textarea 长属性 `0px` 兜底并剥掉不支持的伪元素第二参数；该文件继续保留，在 happy-dom 下同样生效（见下）。

### 升级回归要求

任何以下依赖升级或垫片修改，先跑 `test/happyDomCompat.test.ts`（13 个自测，守护 11 个垫片的可观察语义与和 `jsdom-compat` 的代理链组合），再跑对应套件；测试或垫片失败时按垫片段注释与上表的「依赖」列定位：

| 升级对象 | 需回归的套件（除 `test/happyDomCompat.test.ts` 外） |
| --- | --- |
| `happy-dom` / `@happy-dom/jest-environment` | 全量 `pnpm test`；重点 `formatMarkdown.test.ts`、`Card.test.tsx`、`BoardTimeline.test.tsx`、`WindowControls.test.tsx`、`Search.test.tsx`、`UserGuide/actions.test.ts`、`test/setupEnv.test.ts` 与重交互套件（`CardEditor.marks`、`BoardEditor.marks`、`CardEditor.labels`、`Kanban.form`）。垫片 5、6、10、11 有行为或形状探测，引擎修复后自动退化为 no-op；垫片 3、4、8 若 happy-dom 自行对齐会保留其实现语义 |
| `antd` / `@rc-component/motion` | 重交互套件 `CardEditor.marks`、`BoardEditor.marks`、`CardEditor.labels`、`Kanban.form`、`Setting`、`BoardMarkPanel`、`LabelEditor`（Popover / Select / Modal 的卸载与焦点归还、`aria-expanded` 语义依赖垫片 1） |
| `styled-components` | `BoardTimeline.test.tsx`、`WindowControls.test.tsx`、`ThemeController`、`GridCalendar`、`SpotlightPointer` 与重交互套件（颜色归一化垫片 4、8 与主题变量垫片 9 依赖其输出 hex / `rgb()` / `var()` 的形式） |
| `DOMPurify` | `formatMarkdown.test.ts`、`Card.test.tsx`（清洗路径依赖垫片 5、6；不得放宽 `<script>`、`onerror`、`javascript:`、`<style>` 的安全断言） |
| `@hello-pangea/dnd` | 看板拖拽相关套件与 `Card.test.tsx`（doctype 检查依赖垫片 2） |
| `@testing-library/dom` | `Search.test.tsx` 与带可访问名称的角色查询套件（`isInaccessible` 依赖垫片 7 与 10） |
| 产品主题入口 / 默认 token（`applyTheme.ts`、`tokens.ts`） | `WindowControls.test.tsx` 与 `test/happyDomCompat.test.ts`（垫片 9 直接读取默认 `lightTokens`） |
| `test/jsdom-compat.js` / `test/setup-env.js` / `jest.config.js` 的测试环境设置 | `test/happyDomCompat.test.ts`、`test/setupEnv.test.ts` 与一次全量 `pnpm test` |

### 与 `jsdom-compat.js`、`setup-env.js` 的关系

- `test/jsdom-compat.js` 保留并继续在 `setupFilesAfterEnv` 加载，顺序在 `test/happy-dom-compat.js` 之后：它包装 `getComputedStyle` 去掉伪元素第二参数，并为 `<textarea>` 的 `padding-top` / `padding-bottom` / `border-top-width` / `border-bottom-width` 补 `0px` 兜底（rc-component 的 textarea 自适应高度会把这些空长属性解析成 `NaN`）。在 happy-dom 下同样生效：外层 `jsdom-compat` 的 textarea 代理叠在内层 `happy-dom-compat` 的颜色归一化 Proxy 上，自测覆盖二者组合。两份文件都不改产品代码与断言。
- `test/setup-env.js`（`setupFiles`，测试框架之前）与 DOM 环境无关：钉住 `NODE_ENV=test` 与 `navigator.language=en-US`；happy-dom 没有 `MessageChannel`，仍由该文件的 polyfill 提供（`test/setupEnv.test.ts` 守护其跨端口投递、排队与关闭语义）；happy-dom 自带 `ResizeObserver`，该文件按存在性探测跳过；`matchMedia` 缺失时补最小实现。未按环境条件化。
- `jest.config.js` 删除了 `testEnvironmentOptions.customExportConditions`：`@happy-dom/jest-environment` 不注入 `jest-environment-jsdom` 默认带的 `browser` 条件，`nanoid` 直接解析到 CommonJS 入口，不再需要该选项；同时删除了 happy-dom 下冗余的 `^@ant-design/icons$` 映射，保留 `^@ant-design/colors/es/generate$` 映射（`@ant-design/icons` 的 CJS 构建需要它）。
- 产品代码的个别注释仍以 jsdom 描述零布局 / 无 canvas 等测试环境事实（如 `src/components/Visualization/Bar/Bar.tsx`、`src/renderer/components/History/History.test.tsx`）；happy-dom 同样无布局、无 canvas 媒体栈，这些说明在语义上仍成立（SVG 布局由垫片 3 对齐为零，`IntersectionObserver` 由垫片 7 对齐为不存在）。

### 原始评估记录

两轮评估的原始报告已随迁移收尾（本 ADR 同一提交）从 `.scratch` 删除；关键数据记录在本 ADR 与 `docs/testing.md`「重交互测试与查询成本」，原始报告可用提交 `517c085c`、`a96f19eb`、`1280669b`、`c09ddfc5` 从 git 历史查看（如 `git show <hash>`）。迁移实现提交：`7c11c8e0`（依赖与垫片）、`e23ba74c`、`74f6a87a`、`40081796`、`41a75614`、`501c973d`（五类差异修复）、`873619d1`（默认环境切换）。
