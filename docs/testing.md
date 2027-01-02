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
730 个 `it` 里目前只有 14 个这么做；这条注释才是让测试一年后仍然可评审的东西。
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

`getByRole(role, { name })` 在 jsdom 里很贵：它会对作用域内每个同角色候选逐个解析可访问名称，解析时要读 `display` / `visibility`，而每次 `getComputedStyle` 都按当前样式表重算级联——页面里 antd 与 styled-components 注入约两千条规则（数百 KB CSS）。候选越多、作用域越大，单次查询越慢，整棵编辑器树上的带名称查询可达数秒。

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

重新评估的触发条件：CI 的 `Test` 步骤持续超过 5 分钟，或在固定机器上复测单用例达到 24 秒以上（偶发的一次并行调度波动不算，例如前文记录的 28.305 s），或测试数量明显增长时，先在固定机器上重跑全量 `pnpm test` 并从 JUnit 记录单用例最大 / 中位耗时与套件总耗时、重排慢套件；先做针对性结构瘦身，仍不达标才进入轻量 DOM（`happy-dom`）或真实浏览器组件层评估。2027-01-02 观测：CI `Test` 步骤约 3 分钟（180.7 秒；看板标识 / 卡片标识引入前的 master 运行 97–132 秒；其间合并卡片标识后有一次 409 秒的异常运行，2027-01-02 master 246 秒）；CI 日志中带耗时的 19 个套件耗时之和 627.1 秒（并行运行下各套件时间之和，非墙钟），四个标识相关重交互套件合计 287.4 秒（约 46%），`CardEditor.marks` 112.5 秒、`BoardEditor.marks` 97.3 秒居前两位。同日 happy-dom 受控评估（`CardEditor.marks`，同机单次测量，jsdom 基线在 105–128 秒间波动）：jsdom 126.8 秒、happy-dom 23.0 秒（约 5.5 倍），14 个用例中 13 个通过，1 个「Escape 关闭面板并归还焦点」失败——antd Popover 的离场动效在 happy-dom 下不结束、面板未卸载；为不引入环境特化垫片或改变语义，结论为停止、不迁移。详细记录见 `.scratch/happy-dom-evaluation/report.md`（该目录验收后按约定归档删除，需要时用 `git log -- .scratch/happy-dom-evaluation` 从提交历史取）。已经验证无效、不要重复的方向：只在编辑当前槽时挂载颜色选择器；在 jsdom 兼容层跳过伪元素样式或按元素缓存计算样式。

第二轮评估（2027-01-02，在 4 个测试环境级垫片下）：17 个 DOM 较重候选套件 306 用例在 happy-dom 下全部通过，套件耗时之和从 jsdom 的 932.3 秒降到 216.1 秒（约 4.3 倍），代表套件的带名称角色查询累计耗时约 9.5–10.2 倍改善；垫片包括隐藏 `AnimationEvent` / `TransitionEvent`、补 HTML5 doctype、给 `SVGElement` 布局属性返回 0、`getComputedStyle` 颜色归一化（均为测试环境级，未改产品代码 / 断言）。全量 dry-run 180 / 187 套件、1,797 / 1,819 用例通过（本地墙钟 116.6 秒，jsdom 约 300.7 秒）；7 个套件（22 个失败用例，另有 `screenshot` 套件 3 个用例因 worker 崩溃未运行）仍失败，类别包括 markdown / DOMPurify 清洗结果差异、内联 `style` 颜色序列化、动态样式 / 主题变量计算样式、可访问树中按钮角色缺失、`Storage.prototype` spy 不生效与 `HTMLMediaElement.srcObject` 类型校验。结论：部分迁移可行（重交互编辑器套件可在带垫片的混合环境中迁移），未达到可全量切换；如需推进，另行 spec 处理迁移范围与失败类别，并在 CI（ubuntu + Node 24.x）复核。详细记录见 `.scratch/happy-dom-migration-evaluation/report.md`（该目录验收后按约定归档删除，需要时按 `git log` 从提交历史取）。

## 发现但本次不修的存量测试违规

改代码、改测试或提交前审阅时看到的既有用例违规（越界 mock、断言 `className`、断言 mock 被调用或调用次数、mock 第三方组件的内部文件如 `antd/lib/input/TextArea`），只要这次不改，就在 `.scratch/test-compliance/spec.md` 的待修复节追加一行（没有该文件就建，单文件即可，不拆票），提交信息里点一句指过去。

触发条件是「发现了且不修」，不是「改没改过那个文件」：审阅扫到的、读邻接文件时看到的、同一处分身出现在别的测试文件里的都算。只留在会话里的发现，下一次没人看得到。

修完后把那行移进 `docs/testing-cleanup.md` 的「已清理」，并从 scratch 删掉该节；`.scratch/` 清空即删目录。

混在同一次改动里重写，行为改动和测试重构就无法分开评审；不记，它就会一直留到下一次有人碰到这个文件。

边界：这一节只管**别人留下的存量**。本次改动里**新写出来**的重复或违规不在其列——当时就改，或单独开一个测试提交改，不能既不修也不记。

## 测试运行环境

`jest.config.js` 使用 `jsdom`、Babel 转译、`maxWorkers: min(8, cpus)`、`workerIdleMemoryLimit`（worker 空闲超限即重启，防全量跑累积 OOM）、每测试 30 秒超时和 JUnit 输出（`junit.xml`）。

`test/setup-env.js` 钉住 `NODE_ENV=test`，并为 antd polyfill `matchMedia`/`MessageChannel`/`ResizeObserver`。

`test/` 里的 `setupFilesAfterEnv` 装配提供了 DB 桥接、React act 环境、jsdom 兼容和 console 拦截——新测试自动获得这些。

`posttest` 删除 `.local/test`。
