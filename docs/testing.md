# 测试编写规范

红绿循环、seam、垂直切片属于通用方法论，本文不复述，装了 `/tdd` skill 可以直接对照。
本文是仓库内的规范，不依赖任何 skill 才能读，只写本仓库的判据和事实——哪些结构可以测、mock 停在哪、时钟怎么处理、覆盖率怎么用。

## 判据

保持外部可观察行为不变、把实现重写一遍，测试应当仍然通过。
它挂了，就说明它钉在了实现上。

`/tdd` 的 *What a good test is* 是同类判据的完整版本，装了可对照。
这里只补本仓库的三类产物算不算行为：

| 算行为——要测 | 不算 |
| --- | --- |
| 落进 SQLite 的那一行、IPC payload、dispatch 出去的 action | 私有字段、内部调用顺序 |
| 用户看得见的东西：role、可见文本、启用/禁用、焦点 | `className`、`data-testid` |
| 调用方会遍历的集合顺序 | 具体容器类型 |

`src/renderer/components/AppTitleBar/tokens.test.ts:21` 是应该照着写的形态：断言 `COMPACT_TITLE_BAR_HEIGHT < TITLE_BAR_HEIGHT`，而不是 `=== 40`。
调整尺寸能过，把两个常量合成一个才会挂——那才是真正的缺陷。

## 可测的契约

有些结构**就是**行为，因为模块外面有人按名字依赖它。
判断只有一个问题：**这个模块之外，有人在消费这个名称吗？**

| 可以测的契约 | 代理断言 |
| --- | --- |
| 序列化格式、备份/最近记录 JSON、SQLite 表结构 | 源码里出现某个字符串 |
| IPC 通道名与 payload 结构（`src/main/ipc/validate.ts`） | 某个私有方法名存在 |
| i18n key（`src/shared/i18n/en.ts` 就是 key 树） | antd 恰好输出的某个 CSS 类 |
| `package.json` 的 `build.*`，被 electron-builder 消费 | 结构体内部的字段顺序 |

`test/buildConfig.test.ts` 是契约测试，不能当成「结构检查」删掉。
它的注释（第 21–27 行）记了原因：v0.17.0 精简 `build.files` 时排除了 `@mapbox/node-pre-gyp`，安装版调用 `initActiveWin()` 报 MODULE_NOT_FOUND，`activeWin()` 每个 tick 都返回 `undefined`，于是每个会话都带着空的 `apps` / `stayTimeInSecond` 落库——History 里的桑基图一片空白，而任何日志里都没有记录。
这个文件同样避免「能跑就不读源码」：第 156 行直接 `require` 了 `better-sqlite3` 并执行一次查询，而不是去断言 prebuild 的路径。

`src/shared/i18n/catalog.test.ts` 是另一类合理的结构测试：它比对两份词条表的 key 集合和叶子类型，因为 `zh` 里缺一个 key，用户看到的就是 key 本身。

要防的反模式是**代理断言**（proxy assertion）：它检查代码是**怎么写**的，而不是**做了什么**，所以等价重写会挂、真缺陷照样发布。
`src/components/common/Mini/MiniLogger.smoke.test.tsx:131` 断言了 `querySelector('.anticon-close')`——那测的是 antd 的内部类名，而不是「关闭按钮存在，并且能关掉窗口」。

## mock 停在哪

| 边界——可以 mock | 原因 |
| --- | --- |
| `fs`、`electron`、`get-windows`、`electron-updater` | 原生 / 进程级 |
| 时钟（`jest.useFakeTimers`）、`Math.random`、网络 | 不确定 |
| worker（`__mocks__/nativeWorkerFactory.js`） | 独立进程 |

应用内部的一切都跑真实现。
`test/dbBridge.ts` 用主进程真实的内存 repository 实现 `window.api.dbRequest`，所以 `src/renderer/components/Kanban/Board/action.test.ts:53` 断言的是落库的那一行，而不是 repository mock 的调用次数。
行是行为，次数是实现。

`/tdd` 的 `tests.md` 会把「查数据库验证」列为反模式；若装了它，注意下面的区别：它说的是**接口有返回值**时还绕开接口（那个例子里 `createUser` 返回了 `user.id`）。
本仓库的 `actions.moveList(id, 0, 2)(dispatch)` 是 thunk，不返回任何东西，落库的行就是它的产出；测试同时比对 `newDoc` 与 reducer 的 `state[_id]`，两个可观察点互相印证，不是侧信道。

## 时钟与环境

- `src/config.ts:42` 只要 `NODE_ENV !== 'production'` 就返回 `DEBUG_TIME_SCALE`（120），而 `NODE_ENV=test` 正属于这一类。
  断言「25 分钟的会话」的测试必须走 `scaleMs`（一次除法），否则差 120 倍。
- 在模块求值时就固定住环境的模块，要在环境设好**之后**重新加载：`src/config.ts:13` 在 import 时算出 `__DEV__`，`src/renderer/dbs.ts` 在那一刻建好 repository 闭包。
  `jest.isolateModules` 提供的正是这次重新求值，见 `src/renderer/dbs.test.ts:16`。
- 覆盖过的要还原。
  `src/renderer/dbs.test.ts:13` 替换 `window.api` 之后没有恢复；这个文件别的事都不做，所以可以接受，但同样的动作放进一个随后要读数据库的 suite，结果就会依赖文件执行顺序。
- 任何测试都不能假设别的测试跑过、或者先跑。
  `posttest` 只删 `.local/test`，文件之间没有重置表。
- 依赖「今天」的夹具不要用 `Date.now()` 本身。
  `getTodaySessions` 的区间是 `todayStart < startTime < tomorrowStart`，而测试的假时钟常从 UTC 午夜开始：UTC+8 的机器上这一毫秒在当天范围内，UTC 的 CI 上它正好落在开区间下界、被排除，同一份测试取决于跑在哪台机器。给夹具加一个偏移（如 `+60_000`）。

## 失败信息必须指出元凶

把变化的那部分**塞进**断言值里：

```ts
// test/buildConfig.test.ts:121
expect({ dependency, installed: packageIsInstalled(dependency) })
    .toEqual({ dependency, installed: true });
```

失败信息里就会带出是哪个包出了问题；`src/shared/i18n/catalog.test.ts:47` 用同样的写法带出 key。
在循环里写 `expect(true).toBe(true)` 只能告诉你「某处坏了」，下一个人还得手工二分。

## 每个测试都要挣得自己的位置

写之前先回答：**什么改动会让它失败？**
答案是「没什么具体的」或者「这个文件怎么改都挂」，它就是伪装起来的代理断言。

不显而易见的测试要带一条 `// Regression:` 注释，写明它防的是哪次事故（`test/buildConfig.test.ts:21`、`src/renderer/components/AppTitleBar/tokens.test.ts:14`、`src/renderer/components/appTabs.test.ts:29`）。
这条注释才是让测试一年后仍然可评审的东西；新增或改到不显而易见的用例时顺手补上，不要依赖会过时的数量统计。
另外，一个测试只留一个失败原因，命名描述行为而不是函数名。

## 覆盖率与快照

`jest.config.js:18` 把 `collectCoverage` 设为 `false`，仓库里也没有任何 `coverageThreshold`。
`pnpm test:coverage` 报的是真实数字（`collectCoverageFrom` 会把没有测试 import 的源文件也算进去），但它不设门槛。
不要加阈值：百分比目标奖励的是「执行到了多少行」，那恰好就是本文档要排除的代理断言。

仓库里 `toMatchSnapshot` 的调用数是 0，保持这样。
大组件快照是浓度最高的实现断言，配上最差的失败信息：每次样式微调都挂，而且什么也说不清。

既有测试按本文整改过的记录不在本文，见 `docs/testing-cleanup.md`。

## 本地验证范围

改动后的验证按影响面选范围，不要默认全量：不确定影响面时**按目录跑**（`pnpm test src/renderer/components/Timer`），比按依赖图挑文件省时——渲染层是一张大连通图，改 i18n、Redux 根或 `Application` 引用的组件时，依赖图会命中其中几乎所有重测试，而并行下的瓶颈是最慢的单文件，删掉轻量的 main 测试省不出墙钟时间。

提交前固定跑 `pnpm typecheck && pnpm lint`，约 11 秒。全量交给 CI：`.github/workflows/test.yml` 在每次推送 master 和 PR 上跑 `pnpm typecheck`、`pnpm lint`、`pnpm test --ci`。本地改到 `jest.config.js`、`test/` 共享支撑（`setup-*`、`dbBridge.ts` 等）或 `__mocks__/` 这类测试共享基建时仍要跑一次 `pnpm test` 全量确认（新增测试文件会加重 worker 内存，见 `workerIdleMemoryLimit`）。

实现任务收尾不要求在本地跑全量：按影响面验证后即可进入提交 / 审阅收尾，只有上面说的测试共享基建改动除外。这条是人工已确认的覆盖：若 skill 的默认建议与本节不同，全量相关的规则以本节为准。收尾的其余约定见 `docs/workflow.md`「实现、审阅与提交」。

## 重交互测试与查询成本

当前默认测试环境为 happy-dom（2027-01-02 全量切换，见本节「全量切换到 happy-dom（现状）」与 ADR 0002），带可访问名称的角色查询成本已大幅下降；下面的成本机理、两层测试划分与查询约定仍然适用。

jsdom 时期的 `getByRole(role, { name })` 很贵：它会对作用域内每个同角色候选逐个解析可访问名称，解析时要读 `display` / `visibility`，而每次 `getComputedStyle` 都按当前样式表重算级联——页面里 antd 与 styled-components 注入约两千条规则（数百 KB CSS）。候选越多、作用域越大，单次查询越慢，整棵编辑器树上的带名称查询可达数秒。

因此编辑器交互测试分两层：

- 面板与子组件行为直接渲染小组件测试：看板标记面板（`BoardMarkPanel.test.tsx`）、标签编辑器的调色板与标签弹层（`LabelEditor.test.tsx`）。
- 完整编辑器只保留端到端关键路径：`BoardEditor.marks.test.tsx`、`CardEditor.labels.test.tsx`、`CardEditor.marks.test.tsx`、`Kanban.form.test.tsx`（打开、选择、保存 / 取消、草稿提交与丢弃、关闭焦点等）。

写这类测试的约定：

- 在已取得的局部容器内查询（`within(panel)`、`within(dialog)`），同一用例内复用已查到的元素；需要一组按钮时用一次 `getAllByRole` 取回再断言，不要在整页 `screen` 上反复扫描。
- 一个用例同时验证多个独立行为时拆成多个用例，既降低单用例耗时，也让失败直接定位。
- 不为速度删断言、放宽断言或改成 class / 测试 id 查询，仍按 role 与可访问名称断言。
- 接近预算的容器查询可以先用便宜的 ARIA 属性过滤（例如标记触发按钮在面板关闭时带 `aria-expanded="false"`）再计算可访问名称；标记面板没有分组角色时，允许把查询限定在 `BoardMarkPanel` 的可见分节容器上，并在测试里注明这是已接受的测试专用定位。

口径与采集方法：

- **本地单用例目标是单跑口径**：逐个串行执行 `pnpm test <文件路径>`，保存根目录的 `junit.xml`，取其中每个 `<testcase time>`；目标为每个用例单跑低于 10 秒。
- **CI 的 30 秒阈值是全量口径**：全量 `pnpm test` 并行运行，取 JUnit 的 `<testcase time>` 核对是否超过全局 `testTimeout`（30 秒），并记录 shell 墙钟时间与最重套件。
- **基线出处**：优化前的完整基线记录在集成分支提交 `b820b8a` 的 `.scratch/test-suite-performance/baseline.md`；`.scratch` 目录按仓库约定在人工验收后归档删除，本节的优化前数字取自该记录，删除后仍可对照。

### 迁移前的 jsdom 基线（2027-01-02 及以前，历史记录）

以下实测数字与两轮评估记录来自 jsdom 默认时期，保留作为历史对照；当前基线见下文「全量切换到 happy-dom（现状）」。

2027-01-02 单跑实测（Windows 10，4 核 i5-6500，Node v26.13.1 / pnpm 11.28.11；逐套件串行，`junit.xml` 的 `<testcase time>`）：

| 套件 | 优化前：用例数 / 套件 / 最重 / 中位 | 评审修复后：用例数 / 套件 / 最重 / 中位 |
| --- | --- | --- |
| `BoardEditor.marks` | 14 / 157.0 s / 17.245 s / 10.938 s | 14 / 96.0 s / 9.428 s / 6.164 s |
| `CardEditor.marks` | 9 / 208.2 s / 44.509 s / 20.027 s | 14 / 105.4 s / 9.589 s / 7.541 s |
| `CardEditor.labels` | 3 / 49.8 s / 15.717 s / 15.468 s | 3 / 24.8 s / 8.723 s / 6.204 s |
| `Kanban.form` | 5 / 72.5 s / 22.681 s / 16.466 s | 6 / 41.6 s / 8.801 s / 5.296 s |

修复后四个套件的每个用例单跑都低于 10 秒（最重 9.589 秒）。2027-01-02 全量 `pnpm test` 并行实测（同一台机器与并发配置，`maxWorkers=4`；从 JUnit 的 `<testsuite time>` / `<testcase time>` 取数）：

| 套件 | 优化前套件耗时 / 最重用例 | 优化后（前次全量）套件耗时 / 最重用例 | 评审修复后套件耗时 / 最重用例 |
| --- | --- | --- | --- |
| `BoardEditor.marks` | 201.1 s / 27.2 s | 165.8 s / 19.4 s | 128.3 s / 14.660 s |
| `CardEditor.marks` | 249.2 s / 49.4 s | 167.7 s / 16.1 s | 137.5 s / 15.294 s |
| `CardEditor.labels` | 87.4 s / 31.3 s | 31.8 s / 12.4 s | 30.7 s / 13.685 s |
| `Kanban.form` | 101.7 s / 33.3 s | 68.1 s / 15.8 s | 53.4 s / 12.521 s |

全量墙钟从 421.0 s 降到 308.9 s，本次评审修复后复测为 300.7 s（Jest 自报 299.2 s，187 个套件、1,822 个用例全部通过，0 失败；用例数因新增面板用例与拆分用例从 1,799 增到 1,822）。本次全量单用例最大值 28.305 s（来自既有 `CardEditor estimate unit` 套件的用例，属并行调度波动；前一次全量最大值为 19.4 s），**超过全局 30 秒阈值的用例为 0 条**（优化前 4 条）。四个文件已不再设置文件级 90 秒超时，全局 `testTimeout` 仍为 30 秒；`List/action.test.ts` 的固定 30 秒保持不变。直接渲染的小组件很便宜，例如 `BoardMarkPanel.test.tsx` 全量并行下 6.7 s（单跑全套 15 条用例约 7.9 s、最长单条不到 1 s）。

以上均为本机实测，不是 CI 结果：CI 全量验收在推送 / PR 阶段由 `.github/workflows/test.yml` 运行 `pnpm typecheck`、`pnpm lint`、`pnpm test --ci` 确认，未发生的 CI 不记作已通过。

迁移前（jsdom 默认时期）的重新评估触发条件与观测：CI 的 `Test` 步骤持续超过 5 分钟，或在固定机器上复测单用例达到 24 秒以上（偶发的一次并行调度波动不算，例如前文记录的 28.305 s），或测试数量明显增长时，先在固定机器上重跑全量 `pnpm test` 并从 JUnit 记录单用例最大 / 中位耗时与套件总耗时、重排慢套件；先做针对性结构瘦身，仍不达标才进入轻量 DOM（`happy-dom`）或真实浏览器组件层评估。2027-01-02 观测：CI `Test` 步骤约 3 分钟（180.7 秒是同日较早一次 master 运行观测；看板标识 / 卡片标识引入前的 master 运行 97–132 秒；其间合并卡片标识后有一次 409 秒的异常运行，2027-01-02 master 246 秒）。180.7 秒与迁移前基线约 177 秒（截图退役后 master 运行 53280873869）来自不同提交 / 时间点的 CI 运行，以 177 秒作为迁移前基线，同期 master 运行在 177–246 秒间波动。CI 日志中带耗时的 19 个套件耗时之和 627.1 秒（并行运行下各套件时间之和，非墙钟），四个标识相关重交互套件合计 287.4 秒（约 46%），`CardEditor.marks` 112.5 秒、`BoardEditor.marks` 97.3 秒居前两位。同日第一轮 happy-dom 受控评估（`CardEditor.marks`，同机单次测量，jsdom 基线在 105–128 秒间波动）：jsdom 126.8 秒、happy-dom 23.0 秒（约 5.5 倍），14 个用例中 13 个通过，1 个「Escape 关闭面板并归还焦点」失败——antd Popover 的离场动效在 happy-dom 下不结束、面板未卸载；为不引入环境特化垫片或改变语义，结论为停止、不迁移。原始报告已随迁移收尾从 `.scratch` 删除，需要追溯时可按提交 `517c085c`（及后续校正 `a96f19eb`）从 git 历史查看（如 `git show 517c085c`）。已经验证无效、不要重复的方向：只在编辑当前槽时挂载颜色选择器；在 jsdom 兼容层跳过伪元素样式或按元素缓存计算样式。

第二轮评估（2027-01-02，在第一轮停止后以 4 个测试环境级垫片为前提重新评估，垫片未改断言、未 mock 应用内部）：17 个 DOM 较重候选套件 306 用例在 happy-dom 下全部通过，套件耗时之和 833.1 秒 → 211.4 秒（约 3.9 倍；两次同配置运行的墙钟约 3.5–4.2 倍改善）；全量 dry-run 180 / 187 套件通过（1,797 / 1,819 已报告用例通过；6 个套件共 22 个用例失败，另有 `screenshot` 套件因 worker 崩溃未运行 3 个用例；该套件已随截图功能退役删除），本地墙钟 116.6 秒（jsdom 基线约 300.7 秒来自前次记录，非本次同会话复跑）。当时的结论是「第一轮的停止结论在带垫片的混合环境下推进为部分迁移可行（重交互编辑器套件可迁移），但未达到可全量切换」，建议混合环境；该建议随后被用户确认的全量切换决策取代（见下与 ADR 0002）。原始报告已随迁移收尾从 `.scratch` 删除，需要追溯时可按提交 `1280669b`（及后续校正 `c09ddfc5`）从 git 历史查看（如 `git show c09ddfc5`）。

### 全量切换到 happy-dom（现状）

2027-01-02 默认测试环境由 `jsdom` 切换为 `@happy-dom/jest-environment`（提交 `873619d1`，集成分支合并 `10572a81`）。第二轮评估剩余的 5 类差异（markdown / DOMPurify 清洗、内联样式颜色、动态样式 / 主题变量、可访问树按钮角色、Storage spy）通过向共享测试支撑 `test/happy-dom-compat.js` 追加垫片解决，最终共 11 个测试环境级垫片、0 个 jsdom 例外；决策、完整清单、依赖的第三方内部行为与升级回归见 ADR 0002。迁移未改产品代码、未放宽或删除断言、未跳过用例、未改全局 `testTimeout`（仍为 30 秒）。

垫片及其原因概要（逐项原因、依赖与维护风险见 ADR 0002 的垫片表）：

- 1–4（初始基础垫片）：隐藏 `AnimationEvent` / `TransitionEvent`（`@rc-component/motion` 按存在性检测 CSS 动效）；缺 doctype 时补 HTML5 doctype（`@hello-pangea/dnd` 检查）；`SVGElement` 6 个布局属性缺失时返回 0（`Bar.tsx` 测量 `<svg>`）；`getComputedStyle` 的 hex 颜色归一化为 `rgb()` / `rgba()`（styled-components 与颜色断言）。
- 5–6（DOMPurify 清洗）：修补 `Node.prototype.nodeName` 基类 getter 返回空串导致标签判断失效（行为探测）；`NodeIterator` 删除当前节点后遍历提前终止，改为基于文档序快照的迭代器（行为探测）。
- 7：隐藏 `IntersectionObserver`，让 `Card` 走与 jsdom 相同的立即渲染路径。
- 8：包装 `CSSStyleDeclaration.prototype.getPropertyValue`，复用垫片 4 的颜色属性清单与归一化处理内联样式读取。
- 9：在 happy-dom 下用 `:root` 发布默认 `lightTokens` 的 13 个 CSS 变量，避免未定义 `var()` 被解析为空串（`window.happyDOM` 环境守卫，无行为探测）。
- 10：祖先属性变更后清空 happy-dom 内部选择器匹配与计算样式缓存（按缓存形状探测，不探测 bug 是否已修）。
- 11：`Storage` 成员首次读取会被绑定为实例自有方法；行为探测到后让所有原型 own 成员（`length`、`key`、`setItem`、`getItem`、`removeItem`、`clear`）每次都从原型读取。

这些垫片依赖 happy-dom、`@happy-dom/jest-environment`、`@rc-component/motion`、`@hello-pangea/dnd`、`@testing-library/dom`、styled-components、DOMPurify 与主题入口（`applyTheme.ts` / `tokens.ts`）的内部行为 / 结构；升级或改动垫片时按 ADR 0002「升级回归要求」先跑自测再跑对应套件。

判别力验证（迁移期间各票的临时预期失败探针，探针均已删除；原始记录可从 git 历史中的迁移工单 `.scratch/happy-dom-full-migration/issues/` 查看）：01 的 4 条故意错误断言（`display:none` 被 `getByRole` 排除、焦点位置、计算样式颜色、Escape 处理器被调用）4/4 失败；02 把 5 条清洗断言改为 `toContain` 后 2 个清洗用例失败；03 的错误颜色期望失败（Received `rgb(239, 211, 0)`）；04 的 2 条故意错误断言 2/2 失败；05 的 `display:none` / `visibility:hidden` / `aria-hidden` 排除与错误断言按预期失败；06 的 spy 错误参数与错误调用次数断言失败（2 failed / 3 total）。垫片没有把断言变恒真。

2027-01-02 本机（Windows 10，4 核，Node v26.13.1，pnpm 11，`maxWorkers=4`）单次全量 `pnpm test` 观测：

| 指标 | 迁移前 jsdom（同日对照） | 迁移后 happy-dom |
| --- | --- | --- |
| 套件 / 用例 | 185 / 1,811（新增垫片自测前） | 185 / 1,818（新增 7 个垫片自测；审阅修复后 1,820） |
| Jest 自报 Time | 307.435 s | 114.047 s |
| shell 墙钟 | 309 s | 约 116 s（多次 114–132 s） |
| 最重用例 | 前次全量 28.305 s / 典型 19.4 s | 3.147 s |
| 最重套件 | `CardEditor.marks` 137.5 s（评审修复后） | `CardEditor card mark panel` 32.702 s（14 用例） |
| 失败 / 跳过用例 | 0 / 0 | 0 / 0 |
| jsdom 例外套件数 | —（默认即 jsdom） | 0 |

迁移后本地全量墙钟约 116 秒，对照本节历史 jsdom 本地基线 300.7 秒（截图退役前、187 套件）约 2.6 倍更快。JUnit 最重用例 3.147 秒为 `CardEditor estimate unit` 的「leaves the stored estimate alone when the unit is only switched」，全部用例均低于全局 30 秒超时（`time >= 30 s` 的计数为 0），其后没有接近 30 秒的用例。最重套件为 `CardEditor card mark panel` 32.702 s（14 用例）；其后按套件耗时依次是 `automatic session continuation` 31.534 s（85 用例）、`EditKanban form` 27.746 s（14）、`Timer page` 19.267 s（81）、`LabelEditor suggestion input value` 17.184 s（24）（括号内为套件内用例数，非单用例耗时）。审阅修复新增 2 个 Storage 自测（共 1,820 用例）后本地复跑：**185 / 185 套件、1,820 / 1,820 用例通过**，Jest Time 131.552 s、shell 墙钟约 133 s，JUnit 最重用例 3.514 s（`CardEditor estimate unit` 的同一用例；`time >= 30 s` 的计数仍为 0），最重套件 `automatic session continuation` 35.584 s。本地数据是单机观测。CI（ubuntu-latest + Node.js 26.x）在 PR #95（运行 53291742839，head `bd13ed9b`）上全量 `pnpm test --ci` 通过（185 套件 / 1,820 用例，0 例外）；`Test` 步骤耗时 62 秒（11:36:17–11:37:19 UTC），相对迁移前约 177 秒基线（运行 53280873869）缩短约 65%（约 2.9 倍）；该次 job 总耗时约 105 秒（含安装依赖、lint、typecheck）。

### 重新评估的触发条件

迁移后的本地基线为 185 套件 / 1,820 用例、全量墙钟约 116–133 秒、最重用例 3.147–3.514 秒（2027-01-02 迁移后为 1,818 用例 / 116 秒 / 3.147 秒，审阅修复新增 2 个 Storage 自测后复测为 1,820 用例 / Jest 131.552 s、墙钟约 133 s / 最重用例 3.514 秒）；CI `Test` 步骤迁移前基线约 177 秒（2027-01-02 截图退役后的 master 运行 53280873869），迁移后 PR #95（运行 53291742839）实测 62 秒。出现以下任一情况时重新评估测试环境与垫片成本：

- CI `Test` 步骤持续超过 5 分钟（迁移前约 177 秒基线；迁移后 PR #95 实测 62 秒）；
- 在固定 4 核机器上重跑全量 `pnpm test` 墙钟持续超过 180 秒（迁移后基线约 116–133 秒）；
- 固定机器全量 JUnit 中单用例耗时达到 24 秒以上（迁移后最大值 3.147–3.514 秒；全局超时仍为 30 秒），偶发的一次并行调度波动不算；
- 测试数量明显增长（当前 185 套件 / 1,820 用例）。

触发后先在固定机器上按同口径重跑全量 `pnpm test`，从 JUnit 记录单用例最大 / 中位耗时与套件总耗时、重排慢套件；同时检查垫片（`test/happy-dom-compat.js` 的 11 个垫片，尤其 `getComputedStyle` 的 Proxy 链与缓存失效）的开销是否随依赖升级上升，按 ADR 0002「升级回归要求」核对；先做针对性结构瘦身或修正垫片，仍不达标才评估真实浏览器组件层。测量口径：本地全量在固定机器、`maxWorkers` 配置不变下取 shell 墙钟与 Jest `Time`，最重用例取 `junit.xml` 的 `<testcase time>`；CI 取 `Test` 步骤时长与同一次运行的 JUnit；以上阈值基于 2027-01-02 本地单次观测与 PR CI 数据，后续复测可校准。

## 发现但本次不修的存量测试违规

改代码、改测试或提交前审阅时看到的既有用例违规（越界 mock、断言 `className`、断言 mock 被调用或调用次数、mock 第三方组件的内部文件如 `antd/lib/input/TextArea`），只要这次不改，就在 `.scratch/test-compliance/spec.md` 的待修复节追加一行（没有该文件就建，单文件即可，不拆票），提交信息里点一句指过去。

触发条件是「发现了且不修」，不是「改没改过那个文件」：审阅扫到的、读邻接文件时看到的、同一处分身出现在别的测试文件里的都算。只留在会话里的发现，下一次没人看得到。

修完后把那行移进 `docs/testing-cleanup.md` 的「已清理」，并从 scratch 删掉该节；`.scratch/` 清空即删目录。

混在同一次改动里重写，行为改动和测试重构就无法分开评审；不记，它就会一直留到下一次有人碰到这个文件。

边界：这一节只管**别人留下的存量**。本次改动里**新写出来**的重复或违规不在其列——当时就改，或单独开一个测试提交改，不能既不修也不记。

## 测试运行环境

`jest.config.js` 默认 `testEnvironment` 为 `@happy-dom/jest-environment`（`happy-dom@^21.0.4`，2027-01-02 从 jsdom 全量切换；决策、11 个环境垫片清单与升级回归见 ADR 0002）。其余配置：Babel 转译、`maxWorkers: min(8, cpus)`、`workerIdleMemoryLimit`（worker 空闲超限即重启，防全量跑累积 OOM）、每测试 30 秒超时和 JUnit 输出（`junit.xml`）。`testEnvironmentOptions.customExportConditions` 已删除（`@happy-dom/jest-environment` 不注入 `browser` 条件；若启用 jsdom 例外，见下文例外登记规则的导出条件注意）。

`test/setup-env.js` 钉住 `NODE_ENV=test` 与 `navigator.language=en-US`，并为 antd polyfill `matchMedia`/`MessageChannel`/`ResizeObserver`；happy-dom 没有 `MessageChannel`（仍用其 polyfill）、自带 `ResizeObserver`（探测跳过）与 `matchMedia`，`navigator.language` 同样需固定。

`test/` 里的 `setupFilesAfterEnv` 装配提供了 DB 桥接、React act 环境、happy-dom 兼容垫片、jsdom 兼容和 console 拦截——新测试自动获得这些：

- `test/happy-dom-compat.js`：共享测试环境垫片（11 个；每段注释写明原因、依赖的第三方 / 引擎内部行为与维护风险），按 `jest.config.js` 的 `setupFilesAfterEnv` 在 `test/jsdom-compat.js` 之前加载。
- `test/happyDomCompat.test.ts`：垫片语义自测（15 个用例），守护 11 个垫片的可观察效果以及与 `jsdom-compat` textarea 代理链的组合；在 jsdom 下行为等价、保持无副作用。升级相关依赖或改动共享测试支撑时，先跑它，再按 ADR 0002「升级回归要求」跑对应套件。
- `test/jsdom-compat.js` 与 `test/setup-env.js`：既有测试支撑继续保留；`jsdom-compat.js` 的 textarea 代理叠在 `happy-dom-compat.js` 外层，`setup-env.js`（`setupFiles`）钉住 `NODE_ENV` 与 `navigator.language` 并补齐环境缺失的 polyfill（上面的当前环境说明）。两者职责与叠加关系详见 ADR 0002「与 `jsdom-compat.js`、`setup-env.js` 的关系」。
- `test/react-act-environment.js`、`test/console-gate.js`、`test/dbBridge.ts`、`test/i18n.ts`：负责 React act 环境、console 拦截、DB 桥接与 i18n 装配，不针对 happy-dom 做差异化；相应自测如 `test/setupEnv.test.ts`。

### 新增 / 迁移套件的约定

- 默认按 happy-dom 编写测试，不因「以前在 jsdom 下」而添加环境 docblock。
- 测试失败时先定位再决定，不要默默在文件顶部加 `@jest-environment jsdom`：
  1. 判断是 happy-dom 与原 jsdom 假设的环境差异、测试写法问题（断言了 jsdom 特有的非标准行为、依赖未定义 `var()` 的字面量、把零布局当真实尺寸等），还是需要补 / 改环境垫片；写法问题就修测试写法，保持行为断言。
  2. 需要补 / 改垫片时：加到 `test/happy-dom-compat.js`，在 `test/happyDomCompat.test.ts` 补对应语义自测，更新 ADR 0002 的垫片清单与升级回归表；不改产品代码、不放宽断言、不 mock 应用内部。
  3. 只有确认属于无法在 happy-dom 下无损对齐的引擎差异、补垫片会改变语义或代价不合理时，才提例外并按下面的规则登记。
- 不改全局 `testTimeout`（30 秒），不新增文件级大超时；不为速度把 role + 可访问名称查询改成 class / 测试 id。

### 例外登记规则

- 测试文件第一行使用 `/** @jest-environment jsdom */`（Jest docblock），上方注释写明原因、影响套件与移除条件。
- 同时在下表登记（当前 0 例外）：

| 文件 | 环境 | 原因 / 移除条件 | 登记日期 |
| --- | --- | --- | --- |
| （无） | — | — | — |

- 新例外需在实现票 / 审阅中说明并经人工确认；依赖升级或垫片使原因消失后移除 docblock 并删除对应行。
- 默认配置已删除 `testEnvironmentOptions.customExportConditions`：启用 jsdom 例外时 `jest-environment-jsdom` 默认带 `browser` 导出条件，会把 `nanoid` 等双入口包解析到 ESM 入口；新增例外时需同时用 `testEnvironmentOptions.customExportConditions`（node 条件）或等效方式处理，并在登记原因中注明。

`posttest` 删除 `.local/test`。
