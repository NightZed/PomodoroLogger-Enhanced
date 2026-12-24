# AGENTS.md

写给在本仓库工作的 AI 编码助手。

本文件是**唯一事实来源**：`CODEBUDDY.md` 里只有 `@AGENTS.md`，所以改这个文件，不要改那个。

领域细节不在本文件，在 `docs/architecture/`。按「区域索引」取用：动手前先读对应的那份，改完回来核对「硬约束」。

## 项目

Electron 桌面应用（番茄钟 + 看板 + 桌面活动追踪 + 统计）。
渲染层是 React 19 + Redux；主进程独占 SQLite（`better-sqlite3`）。
本地开发与测试需要 Node.js 24+，发布工作流需要 Node.js 26.13+（semantic-release 26）；pnpm 11（版本钉在 `packageManager` 里）。

## 硬约束

这些违反会直接导致数据错误、功能损坏或明显卡顿。每条都有一份细节文档记着原因。

**数据与统计**

- 只读扫描禁用 `findSync`；只要 id 用 `idsSync()`，只要部分字段用 `findFieldsSync()`。
- 看板的 `spentHours` / `relatedSessions` 按会话（`sessions.boardId`）统计，不按卡片求和；删卡不扣它们，卡片跨看板移动要连会话一起迁。
- 设置页「导入数据」是整库替换；「合并数据」必须先预览冲突，有冲突时由用户选择后再写库、不能退回自动裁决，无冲突时直接按默认选择（导入独有的数据组全部并入）应用。合并后一个番茄最多挂一张卡，跨看板落位的卡片其会话 `boardId` 必须跟随。
- 删除卡片 / 列表 / 看板走 `deleteKanbanItems` 一条事务（级联 `moves` 并收回引用），不要逐行删。
- 导入只搬运，不打扫：无效引用原样入库，清理只在「检查并修复数据」。
- 会话的 `Σapps` 必须等于 `spentTimeInHour`，不要退回「应用记墙钟、总时长写名义值」。
- 一个番茄只挂**一张**卡，不要挂到 `focusedList` 的全部卡片。
- 渲染层不直接碰 SQLite，也不出现 Node 全局——文件系统路径和原生模块属于 `src/main`。

**看板**

- 不要调大 `WINDOW_SIZE`，那只是把 50ms 换回 1s。
- 卡片悬停高亮不要改回 `:hover`，也不要换回模糊阴影。
- 标签胶囊的填充与文字一律走 `Card/labelPalette`（低饱和底色 + 同色字，不画描边），三处（卡片正面、已选标签、建议下拉）共用；不要退回「原色填充 + 白字」，也不要让卡片自己调 `useThemeTokens` 取表面色。
- 列表顶部遮罩**不能用 `mask-image`**，dnd 的拖拽层会被裁剪。
- `inWindow` 与 `contentLimit` 是两个开关，不要合并。
- 容器不可见时不要测量卡片高度：0 高会被当成实测值写进缓存，驱动虚拟窗口自激到 React 的嵌套更新上限。

**设置与渲染**

- 八个滑块一律非受控，拖动值不进 store。
- 占满窗口的平面保持纯 `background-color`，不要用 `color-mix()`。
- 每秒都会变的属性不要挂 `transition`（透明窗口 + 软件渲染，过渡帧按窗口面积收费）。
- 数据管理按钮的进行中反馈与检查 / 校准弹窗的扫描态不要用 antd `loading`（连续转圈同样逐帧重绘整窗）：扫描在各自弹窗内原地显示静态状态文字，扫描期间弹窗禁止关闭（直到扫描完成）；导入 / 导出用 `feedback.busy` 的阻塞遮罩。进行中靠遮罩挡住整窗交互，不要给四个数据按钮加 `disabled`。
- 倒计时 tick 按显示秒边界自校正（`sessionState.nextTickDelay`，每次从实际执行时刻重算），不要退回固定 500ms 轮询（原因见 `docs/architecture/session.md` 的「倒计时 tick」）。
- 不要 import antd 的 `message` / `notification` / `Modal`，走 feedback 层与 `AppModal`。
- 悬停提示走 `components/common/Hint`：按钮动作一类（开始、停止、添加）用默认 `static`，停留 0.4s 再显示；标签跟着数据变的（卡片标题、看板名、番茄时间、计数）必须写 `kind="live"`，否则用户要多等 0.4s 才能读到已经变过的内容。迷你窗的计时盘也属于这一类：盘面颜色只表达专注/休息/暂停，标签里的今日番茄数只能靠文字读。
- `kind: 'error'` 只能出现在 `alert` 或 `notice`；走 notice 前必须先落盘。
- 更新下载状态只走标题栏 `UpdateChip`，不要再开进度/已下载 notice；`available` 跨“稍后”保留，chip 没有关闭语义。`download-progress` 约 1Hz，不要加渲染层定时器。
- 更新说明弹窗的 `dialogOpen` 是所有非 idle 状态共有的字段，不要放回 `available` 分支——自动下载一开始 phase 就变了，弹窗会当场消失。footer 的「下载」按钮按 `canBeginDownload(status)` 决定，不看开关值：下载中它必然点不动。
- `AppErrorBoundary` 必须留在 `Application` 外面；Timer 的内层边界不能被包装组件替代。
- 新增全窗口浮层先在 `renderer/components/layers.ts` 的 `LAYER` 里定层，不要就地写数字。页面/组件内部的局部 z-index 留在原地，不要塞进表里（它们不在同一堆叠上下文）。

**可访问性**

- 非 `<button>` 的可点击元素（图标、圆点、状态切换）展开 `components/common/pressable.ts` 的 `pressable()`，它给出 `role`、`tabIndex` 与 Enter/Space 转发。浏览器只对真实 `<button>` 合成这两个键的 click，不展开的话键盘用户点不动。
- 只有图标或符号的控件必须带 `aria-label`，文案随状态变化（播放/暂停、显示/隐藏、展开/收起）一起改。
- 输入控件必须有可访问名称（`aria-label` 或关联的 `label`），`placeholder` 不算。收起态是操作入口、展开态是输入容器的复合控件，两态必须切换 `role` / `tabIndex` / 按键转发，否则按钮语义会吞掉输入框里的空格（参考 `Search`）。
- 不移动焦点的结果或状态变化（搜索无结果、异步失败）要能被播报：用 `role="status"` 或 feedback 的 `alert`，不要只改可见文字。
- 弹窗与全窗口浮层不要手写裸遮罩：`AppModal` 与 feedback 层已经带 dialog 语义、焦点管理和 Esc。
- 焦点必须可见：不要用 `outline: none` 抹掉 `GlobalStyle` 的统一焦点环；为了去掉原生边框而写了它时，必须给 `:focus-visible` 或 `:focus-within` 留一个可见替代。颜色走主题变量。
- 新增交互至少手动 Tab + Enter/Space 走一遍；测试按 role 与可访问名称查询（见 `docs/testing.md`）。

**窗口与生命周期**

- 只有「关闭到托盘」算 `tray`；不要改回 `document.visibilityState`。
- 页面卸载延迟不要缩短，那是行为变更。
- 弹窗动不动窗口由 `feedback/attention.ts` 一张表决定：toast 和普通 notice 不动；confirm / alert / 错误 notice 在 mini、tray 恢复；全屏报错连 compact 一起恢复。不要在调用点另判。不在 `feedback` 里的内容型弹窗（更新说明）也按 confirm 档调 `requestWindowAttention('confirm')`，否则迷你窗里看不见。
- 有未确认的番茄钟时退出必须被拒（`before-quit`）。所有退出入口走 `app.quit()`，`app.exit()` 会跳过拦截。
- 托盘里会话结束默认不拉窗口；只有 `openWindowOnSessionEnd` 打开时才等同托盘「打开」，按原档位恢复。
- 托盘扇形按 30 档重绘（每档至少 2 秒墙钟，短会话自动降档），不要退回「显示分钟变化时才画」：那样任何时长都是 60 秒一跳，只有每跳幅度跟时长走。暂停/继续复用 `paintedTrayProgress`，不要拿主盘的档位值去画。
- 主计时盘固定 60 档：1/60 圈在 300px 环上 14.4px，1 分钟会话正好每秒一档，25 分钟 25 秒一档。不要按会话时长动态加档；`state.percent` 存的就是吸附值，迷你窗 18 段靠它对齐，也不要退回「精确百分比 + 2% 节流」。
- 自动衔接（`autoStartWork` / `autoStartBreak`）跳过结束遮罩，但不能跳过确认：专注会话先经 `onSessionConfirmed` 落库，再由 `nextSessionStarter` 启动下一场。

**构建与提交**

- 不要加依赖 TS 编译器 API 的 loader（这里没有 ts-loader / ts-jest）。
- 生产 bundle 的 JS 压缩必须保持显式 Terser（两个 prod 配置里的 `optimization.minimizer`，`minimizer-webpack-plugin` + `terserMinify`），不要删掉或退回 webpack 默认压缩器：webpack 5.114 起内置的 `jsMinify` 会静默误编译 React 与 rc-dialog（界面空白 / 弹窗一闪即关、遮罩残留），原因见 `docs/architecture/build-release.md`。
- 永远不要手动改 `package.json` 版本号或打 tag。
- 提交前跑 `pnpm typecheck && pnpm lint`，约 11 秒。
- 每次提交前必须审阅代码与测试规范：规范轴对照本文件的「硬约束」与 `docs/testing.md`，需求轴对照 `.scratch/<feature-slug>/spec.md` 或用户原话，查漏做、半做和范围蔓延。行为变了还要确认覆盖它的既有断言仍有判别力——文案、角色、数量都可能悄悄变成恒真。新增/改动的测试说不清是契约还是代理断言时，按代理断言处理。
- 审阅用独立上下文（`/code-review` skill，没装就派子代理），在写代码的同一会话里自评会顺着自己的假设走。拆成多个提交时审阅整批 diff，不必逐个重跑；发现的问题先修再提交，本次不修的存量测试违规按「测试约定」记账，不要混进这次的 diff 顺手重写。

## 区域索引

| 你在改…                                                            | 先读                                                             |
| ------------------------------------------------------------------ | ---------------------------------------------------------------- |
| 打包、CI、更新通道、依赖安装                                       | `docs/architecture/build-release.md`                             |
| 主进程启动、IPC、preload、弹窗与提示                               | `docs/architecture/process-ipc.md`                               |
| SQLite、repository、迁移                                           | `docs/architecture/data.md`                                      |
| 日志、错误上报、崩溃页                                             | `docs/architecture/diagnostics.md`（文件表在 `docs/logging.md`） |
| Redux 结构、页面清单、主题、悬停提示、可访问性、渲染性能、看板配色 | `docs/architecture/renderer.md`                                  |
| 窗口档位、托盘、页面卸载、今日统计                                 | `docs/architecture/window-modes.md`                              |
| 看板、列表、拖拽、卡片                                             | `docs/architecture/kanban.md`                                    |
| 删除、隐藏、会话归属、卡片移动、数据检查修复                       | `docs/architecture/kanban-data.md`                               |
| 设置页滑块、窗口不透明度                                           | `docs/architecture/settings.md`                                  |
| 计时、活动追踪、会话落库、提示音                                   | `docs/architecture/session.md`                                   |
| 写测试                                                             | `docs/testing.md`                                                |
| 界面文案                                                           | `docs/i18n.md`                                                   |

## Shell

进程与性能相关的命令（查进程树、看内存、查端口、结束进程）用 **PowerShell 7（`pwsh`）**：`ps -W` 不报告内存和 CPU，`tasklist` 的输出又依赖控制台代码页。
其余命令——构建、测试、打包、git、grep——哪个方便用哪个。

在 pwsh 里执行从 bash/CI 拷来的片段，必须翻译：

- 环境变量写成 `$env:NAME = '...'`，不是 `NAME=x cmd` 前缀。
- `$PWD` 在双引号内会展开（`"$PWD/.local/prod-run"`）；路径里用正斜杠没问题。
- 如果执行策略拦住 `pnpm.ps1`，就调用 `pnpm.cmd`。

中文输出只在 pwsh 的管道里乱码：本机 `[Console]::OutputEncoding` 是 cp936，PowerShell 会把原生命令的 UTF-8 字节按 GBK 解码（`会话` → `浼氳瘽`），不接管道直接跑却没这个问题。需要管道的改用 bash（字节透传，不会错位），或在同一条命令里先设 `[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)`。

```powershell
# 查看会话/进程树。CommandLine 过滤只用来缩小查看范围——不要拿它决定杀谁，见下。
Get-CimInstance Win32_Process |
  Where-Object { $_.CommandLine -match [regex]::Escape('PomodoroLogger-Enhanced') } |
  Select-Object ProcessId, ParentProcessId, Name, ExecutablePath

# 只能看内存：所有 Electron 应用的进程名都叫 electron，不能用来判断归属。
Get-Process -Name electron |
  Select-Object Id, @{n='WS_MB';e={[math]::Round($_.WorkingSet64/1MB,1)}},
                   @{n='Private_MB';e={[math]::Round($_.PrivateMemorySize64/1MB,1)}}

Get-NetTCPConnection -LocalPort 2003 -State Listen | Select-Object OwningProcess
```

**结束进程只认 PID 树，不按仓库名匹配命令行。**
`CommandLine -match 'PomodoroLogger-Enhanced'` 会命中在同一目录下启动的所有 node 进程——语言服务、WezTerm 的 think 面板、编辑器插件都在其中——`taskkill /T` 还会带走它们的子进程。按仓库名筛出 node 再 `/T` 杀掉，等于清空这个项目的工作环境。

- 自己启动的进程：启动时留下 `$proc.Id`，或用后台任务的 TaskStop 结束整棵树。
- 找 Electron 残留：按可执行文件路径精确匹配，确认父链后再杀。

```powershell
$electron = Join-Path $PWD 'node_modules/electron/dist/electron.exe'
Get-CimInstance Win32_Process |
  Where-Object { $_.ExecutablePath -eq $electron } |
  Select-Object ProcessId, ParentProcessId, CommandLine

taskkill /PID <pid> /T /F      # Electron 子进程不会随父进程一起退出
```

- 其余 node 进程默认不动；确认是本检出启动的，才按 PID 结束。

## 常用命令

```powershell
pnpm                                # 安装；postinstall 重建原生模块（electron-builder install-app-deps）
pnpm build                          # tsc --noEmit + 两个 webpack bundle
pnpm typecheck                      # 只跑 tsc --noEmit -p tsconfig.json
pnpm lint                           # eslint src/**/*.{ts,tsx} test/**/*.{ts,js}
pnpm test                           # jest --forceExit
pnpm test src/renderer/components/Timer/Timer.test.tsx   # 单个文件
pnpm test -t "some test name"       # 按名字跑单个测试
pnpm test:watch
pnpm test:coverage
```

团队工作流：`/init` 仍会写 `CODEBUDDY.md`；跑完之后把内容挪进本文件，并恢复 `@AGENTS.md` 存根。

开发（两个终端——`pnpm start` **不会**自己拉起 Electron）：

```powershell
pnpm start        # webpack 主进程（watch）+ 渲染层 dev server，端口 :2003
npx electron .    # 第二个终端；首次运行会下载 Electron
```

生产构建 / 打包：

```powershell
# 构建并运行生产 bundle。release 构建每个 Electron profile 会拿单实例锁，
# 所以不给独立 profile 的话，只要安装版开着，这次运行会立刻退出
# （src/main/init.ts）。
# 只有 Electron 的 profile 换了位置：SQLite 数据库仍在
# %APPDATA%\PomodoroLogger 下（src/main/config.ts），也就是说这次运行
# 读写的是和安装版同一份数据。下面那行 $env: 同时改掉数据目录
# （它在本 shell 会话剩余时间里一直生效）。
pnpm start:prod -- --user-data-dir="$PWD/.local/prod-run"

$env:APPDATA = "$PWD/.local/prod-appdata"
pnpm start:prod -- --user-data-dir="$PWD/.local/prod-run"

pnpm run pack     # electron-builder --dir（单跑 pnpm pack 只会打一个 npm tarball）
pnpm run dist-win # 或 dist-mac / dist-linux / dist-all（每个都是独立脚本）
```

打包细节（AppImage runtime、Windows 差分与 arm64 双通道、mac `artifactName`、CI、pnpm 安装脚本）见 `docs/architecture/build-release.md`。

## 构建工具链约束

- Babel 8（`babel-loader`）负责 webpack 和 Jest 里的全部转译；这里没有 `ts-loader` / `ts-jest`，**不要加依赖 TS 编译器 API 的 loader**。原因与产物清单见 `docs/architecture/build-release.md`。
- 只有 `.tsx` 会拿到 React 转换，所以 `preset-react` 要一直限定在 `.tsx`——`.ts` 里的泛型箭头函数才不会产生歧义。
- 原生/纯 ESM 模块（`better-sqlite3`、`get-windows`、`electron-updater`）在主进程构建里是 webpack `externals`，在 Jest 里通过 `jest.config.js` 的 `moduleNameMapper` / `transformIgnorePatterns` 打桩。

## 测试约定

写测试前先读 `docs/testing.md`（完整判据在那）。下面六条只是高频自检项，不能替代原文，常量、契约、DOM 结构类测试尤其不能只靠它们：

- **判据**：把实现重写一遍、只保留外部可观察行为，测试应当仍然通过。它挂了，就说明钉在了实现上。
  算行为：落库的那一行、IPC payload、dispatch 出去的 action、用户看得见的 role / 文本 / 启用禁用 / 焦点。
  不算：私有字段、内部调用顺序、`className`、`data-testid`。
- **mock 只停在边界**：`fs` / `electron` / `get-windows` / `electron-updater` / 时钟 / worker。
  应用内部一切跑真实现——断言落库的那一行，而不是 repository mock 被调了几次。
- **失败信息必须指出元凶**：把变化的那部分塞进断言值；`expect(true).toBe(true)` 只说明「某处坏了」。
- **不显而易见的测试带 `// Regression:`**，写明防的是哪次事故。写之前先回答「什么改动会让它失败」——答不上来就是代理断言（检查代码怎么写，而不是做了什么）。
- **不加覆盖率阈值，不用快照**。`toMatchSnapshot` 目前是 0，保持这样。
- **发现但本次不修的存量测试违规要记录，不要顺手重写**：改代码、改测试或提交前审阅时看到的既有用例违规（越界 mock、断言 `className`、断言 mock 被调用或调用次数、mock 第三方组件的内部文件如 `antd/lib/input/TextArea`），只要这次不改，就在 `.scratch/test-compliance/spec.md` 的待修复节追加一行（没有该文件就建，单文件即可，不拆票），提交信息里点一句指过去。
  触发条件是「发现了且不修」，不是「改没改过那个文件」：审阅扫到的、读邻接文件时看到的、同一处分身出现在别的测试文件里的都算。只留在会话里的发现，下一次没人看得到。
  修完后把那行移进 `docs/testing-cleanup.md` 的「已清理」，并从 scratch 删掉该节；`.scratch/` 清空即删目录。
  混在同一次改动里重写，行为改动和测试重构就无法分开评审；不记，它就会一直留到下一次有人碰到这个文件。
  边界：这一节只管**别人留下的存量**。本次改动里**新写出来**的重复或违规不在其列——当时就改，或单独开一个测试提交改，不能既不修也不记。

`jest.config.js` 使用 `jsdom`、Babel 转译、`maxWorkers: min(8, cpus)`、`workerIdleMemoryLimit`（worker 空闲超限即重启，防全量跑累积 OOM）、每测试 30 秒超时和 JUnit 输出（`junit.xml`）。
`test/setup-env.js` 钉住 `NODE_ENV=test`，并为 antd polyfill `matchMedia`/`MessageChannel`/`ResizeObserver`。

`test/` 里的 `setupFilesAfterEnv` 装配提供了 DB 桥接、React act 环境、jsdom 兼容和 console 拦截——新测试自动获得这些。

`posttest` 删除 `.local/test`；action 测试跑的是真实 SQLite 事务，所以优先断言 repository 层的结果而不是 mock。

改动后的验证按影响面选范围，不要默认全量：不确定影响面时**按目录跑**（`pnpm test src/renderer/components/Timer`），比按依赖图挑文件省时——渲染层是一张大连通图，改 i18n、Redux 根或 `Application` 引用的组件时，依赖图会命中其中几乎所有重测试，而并行下的瓶颈是最慢的单文件，删掉轻量的 main 测试省不出墙钟时间。

全量交给 CI：`.github/workflows/test.yml` 在每次推送 master 和 PR 上跑 `pnpm typecheck`、`pnpm lint`、`pnpm test --ci`。本地提交前跑受影响的目录 + `pnpm typecheck` + `pnpm lint` 即可；改了 `jest.config.js`、`test/setup-*` 这类共享基建时，本地仍要跑一次 `pnpm test` 全量确认（新增测试文件会加重 worker 内存，见 `workerIdleMemoryLimit`）。

流程（红绿循环、seam、垂直切片）可参考 `/tdd` skill（装了可对照；清单与版本见 `skills-lock.json`）。

## 约定

- 需求有歧义或关键信息缺失时，**先追问、后动手**：不确定要改什么就提问澄清，弄清楚需求之前不要开始改代码；基于猜测写出的代码返工成本高于一次提问。
- 提交信息必须符合 Conventional Commits（commitlint）；类型决定 semantic-release 的版本号。
- 用户可感知的改动才用 `feat` / `fix` / `perf`：它们进发布说明、决定版本号（`feat` minor，其余 patch）。内部重构、测试、文档、构建、依赖用 `refactor` / `test` / `docs` / `chore` / `build` / `ci`——这些默认 hidden，不进发布说明。把内部改动写成 `fix` 会让用户读到一条看不懂的「修复」，下次发布还会再出现一次。
- 发布说明的每条只有 `type(scope): subject` 一行——generator 不渲染正文（`.releaserc.json`），这一行就是用户最终读到的全部。subject 写「在哪个界面、发生了什么变化、用户能感知到什么」，不写「重载」「回传」「恢复状态」这类内部视角的说法；≤50 个汉字，一行读完，句末不加句号。
  正文首段写用户视角的结果（为什么改、改完是什么样），第二段起再写实现与取舍；`-` 列表只列具体改动点，不要用它替代首段。
- `type` 和 `scope` 保持英文小写（`fix(timer): …`）。
  Husky + lint-staged 会对暂存文件跑 prettier 和 `eslint --fix`。
- 撤销未推送的提交要重写，而不是 revert：`git reset --soft <base>`（工作可丢弃时用 `git reset --hard`），然后重新提交想要的改动。
  `revert:` 不是 semantic-release 认识的类型，所以 revert 提交会往 changelog 里加一条发版根本不需要的记录，而被它抵消的那条又会留下来，描述一个已经不再发布的功能。
  `git status -sb` 会告诉你这些提交是否还在本地（`ahead N`）；一旦到了 `origin`，就什么都不要重写，改用 revert。
- 刚提交完就发现 bug：还没推送时并进引入它的那条提交（HEAD 用 `commit --amend`，更早用 `rebase`），修复点写进该提交正文；不要新开一条「修上一条」——发布说明会多出「引入 + 修复」两条噪音，历史里也会留一个已知坏掉的中间状态。已推送就新建提交，类型按这次修复是否可感知选 `fix` 或 `chore`。

## Agent skills

工程类 skill（`/to-tickets`、`/to-spec`、`/grill-with-docs` 等）从 `docs/agents/` 读这几份配置，不要另立约定。

skill 内容不入库（`.codebuddy/` 已忽略），来源、路径与哈希记在 `skills-lock.json`。换机器或被清空后按锁重建：

```powershell
npx skills@latest experimental_install                              # 按锁恢复全部
npx skills@latest add mattpocock/skills -s <name> -a codebuddy -y   # 补装单个
```

重装或上游更新只会改动锁里的 `computedHash`，那是唯一需要提交的部分。

### Issue tracker

issue 和 spec 是 `.scratch/<feature-slug>/` 下的 markdown 文件，不是 GitHub Issues。见 `docs/agents/issue-tracker.md`。

`.scratch/` 只放**还没做完的**工作。已经做完、后面的人还会依赖的内容 → `docs/architecture/`（稳定事实）或 `docs/adr/`（决策记录）。

### Domain docs

单上下文：根目录 `GLOSSARY.md` + `docs/adr/`，文件不存在时静默跳过。见 `docs/agents/domain.md`。

## 保持本文件的准确性

随着代码的变更，本文档会逐渐偏离实际情况；把它当作需要验证的声明，而不是事实。
依赖这里写的某条命令、路径或行为之前，先对着 `package.json`、配置文件或源码确认一遍。

某项任务证明这里的说法错了或不完整时（脚本改名了、文件挪走了、行为变了、某个约束解除了），在同一次改动里更新对应文件，并在交接时说明。
优先改原有条目，而不是在后面补一句关于旧行为的注记。
保持密集：只写命令、不显然的约束和跨文件架构，不写通用的工程建议。

**改哪个文件**：全局约束、命令、索引 → 本文件；领域细节 → `docs/architecture/` 下对应的那份。
一份内容只写一次，另一处只放指针。
