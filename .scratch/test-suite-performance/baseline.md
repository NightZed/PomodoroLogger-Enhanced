# 测试耗时基线（优化前）

采集日期：**2027-01-02**（本机时间 08:25–08:42，UTC+8）。
本文件记录的是测试结构优化之前的现状，供后续工单对比收益与判断是否触发评估条件。

## 环境与命令

- **操作系统**：Windows 10 Pro 10.0.19045
- **CPU**：Intel(R) Core(TM) i5-6500 @ 3.20GHz（4 核 4 线程）
- **内存**：16 GB
- **Node.js / pnpm**：v26.13.1 / 11.28.11
- **代码版本**：分支 `ticket/01-baseline`（基于集成分支 `test/test-suite-performance`，`da5e2c8`）
- **测试配置**：仓库 `jest.config.js` 默认配置——`jsdom`、全局 `testTimeout: 30000`、`maxWorkers: min(8, cpus)`（本机为 4）、JUnit 报告输出到根目录 `junit.xml`。未做任何改动。

采集命令与产物：

| 目的 | 命令 | 产物（未提交，存放在 `.local/baseline/`，已被 `.gitignore` 忽略） |
| --- | --- | --- |
| 四个重套件单跑 | `pnpm test <文件路径>`（逐个串行执行，避免并行争抢 CPU） | `<suite>.log`、`<suite>.xml`（每次运行后把根目录 `junit.xml` 另存） |
| 全量 | `pnpm test`（`jest --forceExit`，`maxWorkers=4`） | `full-run.log`、`full-run.xml` |
| CSS 规模 | 临时测试文件 `.local/css-measure.test.tsx`（测量后已删除，未提交） | `css-measure.log` |

- 单套件耗时取 Jest 输出与 JUnit `<testsuite time>`；用例耗时取 JUnit `<testcase time>`；中位数按有序用例时间计算（偶数个取中间两值平均）。
- 墙钟时间用 shell 的毫秒时间戳在 `pnpm test ...` 前后取差。

## 90 秒文件级超时清单

全仓库搜索 `jest.setTimeout`，结果共 5 处，其中 **90 秒超时确认只有四个**：

| 文件 | 值 | 位置 |
| --- | --- | --- |
| `src/renderer/components/Kanban/BoardEditor.marks.test.tsx` | `90_000` | 第 13 行 |
| `src/renderer/components/Kanban/Kanban.form.test.tsx` | `90_000` | 第 15 行 |
| `src/renderer/components/Kanban/Card/CardEditor.marks.test.tsx` | `90_000` | 第 22 行 |
| `src/renderer/components/Kanban/Card/CardEditor.labels.test.tsx` | `90_000` | 第 26 行 |

额外一处：`src/renderer/components/Kanban/List/action.test.ts:9` 为 `jest.setTimeout(30000)`，是文件级显式写明 30 秒，不是 90 秒，不计入本清单。

## 四个重套件（单独运行）

### BoardEditor.marks (`src/renderer/components/Kanban/BoardEditor.marks.test.tsx`)

- 用例数：14（全部通过）
- 套件总耗时：Jest / JUnit **157.015 s**（JUnit 根 `time` 158.408 s，shell 墙钟 **159.944 s**）
- 用例耗时合计 150.429 s；**中位数 10.938 s，最大值 17.245 s，最小值 3.372 s**

| 排名 | 耗时 (s) | 用例 |
| --- | --- | --- |
| 1 | 17.245 | saves icon, color and style with the form and discards them on cancel |
| 2 | 16.755 | seeds the panel from the board marks and clears them via the panel |
| 3 | 15.470 | keeps the panel open while choosing icon, color and style |
| 4 | 14.355 | edits the selected palette slot and updates the board colour |
| 5 | 14.143 | fills an empty palette slot, auto-selects its colour and commits the slot on save |
| 6 | 13.034 | keeps palette edits as drafts and discards them when the dialog closes without saving |
| 7 | 12.015 | commits palette drafts when a new board is created |
| 8 | 9.861 | restores a factory slot and follows it as the pending colour |
| 9 | 9.083 | clears a selected extra slot while keeping the pending board colour |
| 10 | 8.086 | closes on Escape and returns focus to the trigger |
| 11 | 7.997 | shows one trigger left of the name field and opens the single mark panel |
| 12 | 4.577 | shows a tint preview while keeping the palette swatch raw |
| 13 | 4.436 | previews the style with the adapted default color when no color was picked |
| 14 | 3.372 | previews the derived default color and the picked color within the readable band |

### CardEditor.labels (`src/renderer/components/Kanban/Card/CardEditor.labels.test.tsx`)

- 用例数：3（全部通过）
- 套件总耗时：Jest / JUnit **49.813 s**（JUnit 根 `time` 51.222 s，shell 墙钟 **52.797 s**）
- 用例耗时合计 45.000 s；**中位数 15.468 s，最大值 15.717 s，最小值 13.815 s**

| 排名 | 耗时 (s) | 用例 |
| --- | --- | --- |
| 1 | 15.717 | discards palette edits when the card editor is closed without saving |
| 2 | 15.468 | commits palette edits only when the card is saved |
| 3 | 13.815 | updates the dots when the shared palette changes |

### CardEditor.marks (`src/renderer/components/Kanban/Card/CardEditor.marks.test.tsx`)

- 用例数：9（全部通过）
- 套件总耗时：Jest / JUnit **208.168 s**（JUnit 根 `time` 209.578 s，shell 墙钟 **211.133 s**）
- 用例耗时合计 203.937 s；**中位数 20.027 s，最大值 44.509 s，最小值 11.006 s**

| 排名 | 耗时 (s) | 用例 |
| --- | --- | --- |
| 1 | 44.509 | shows the default icon colour within the readable band and follows the picked colour |
| 2 | 27.079 | discards card mark and palette drafts when the editor closes without saving |
| 3 | 24.650 | creates a card with the chosen mark and commits the palette draft |
| 4 | 22.753 | seeds the panel from the card and saves icon, colour and style |
| 5 | 20.027 | clears only the icon via "No icon" and keeps colour and style editable |
| 6 | 19.686 | clears colour with Default and style with No style without touching the icon |
| 7 | 19.254 | commits the shared palette draft when the card is saved, isolated from label colours |
| 8 | 14.973 | closes only the panel on Escape and returns focus to the trigger |
| 9 | 11.006 | places the mark trigger left of the title and opens the shared single panel |

### Kanban.form (`src/renderer/components/Kanban/Kanban.form.test.tsx`)

- 用例数：5（全部通过）
- 套件总耗时：Jest / JUnit **72.463 s**（JUnit 根 `time` 73.865 s，shell 墙钟 **75.427 s**）
- 用例耗时合计 67.173 s；**中位数 16.466 s，最大值 22.681 s，最小值 5.047 s**

| 排名 | 耗时 (s) | 用例 |
| --- | --- | --- |
| 1 | 22.681 | creates a board with the icon, color and style chosen in the mark panel |
| 2 | 17.363 | edits and deletes the chosen board through the settings form |
| 3 | 16.466 | shows a palette change made outside the editor |
| 4 | 5.616 | opens the empty board form and cancels it |
| 5 | 5.047 | creates a board and closes the form |

## 全量运行（`pnpm test`）

- 结果：**186 个套件、1,799 个用例全部通过**，0 失败。
- 墙钟时间：**420.996 s（7 分 01 秒）**；Jest 输出 `Time: 419.47 s`；JUnit 根 `time` 419.449 s。
- 单用例耗时分布（JUnit，共 1,799 条）：中位数 **0.007 s**，p90 0.487 s，p95 1.937 s，**p99 18.866 s**，**最大值 49.402 s**。
- 阈值计数：>5 s 的 58 条、>10 s 的 36 条、>20 s 的 17 条、**>30 s 的 4 条**、>40 s 的 1 条。
- 并行下四个重套件（在总套件耗时排名中居前四；套件名取自 describe）：

| 套件 | 套件耗时 (s) | 最重用例耗时 (s) | 全量中 >30 s 的用例 |
| --- | --- | --- | --- |
| CardEditor card mark panel（`CardEditor.marks`） | 249.175 | 49.402（shows the default icon colour…） | 2 条（49.402、34.631） |
| EditKanbanForm board mark（`BoardEditor.marks`） | 201.144 | 27.151（saves icon, color and style…） | 0 |
| Kanban board form（`Kanban.form`） | 101.734 | 33.309（creates a board with the icon, color and style…） | 1 条（33.309） |
| CardEditor label palette（`CardEditor.labels`） | 87.433 | 31.329（commits palette edits only when the card is saved） | 1 条（31.329） |

- 全量最慢的 10 个套件除上述四个外依次为：automatic session continuation 78.137 s、CardEditor estimate unit 65.241 s、Kanban page 63.995 s、CardEditor close 59.901 s、Kanban overview header 46.019 s、Timer page 40.238 s。
- 注意：并行运行时重套件内的用例比单跑慢（例如 `CardEditor.marks` 最大值 44.509 s → 49.402 s，`CardEditor.labels` 15.717 s → 31.329 s，`Kanban.form` 22.681 s → 33.309 s）。**全量中有 4 条用例超过全局 30 秒阈值**，目前靠四个文件的 90 秒超时兜底才全部通过。

## 与 spec 中 2026-12-31 数据的对照

| 项目 | spec 2026-12-31 记载 | 本次实测（2027-01-02） | 对照结论 |
| --- | --- | --- | --- |
| 90 秒文件级超时套件数 | spec 正文称「三个」（`CardEditor.labels`、`BoardEditor.marks`、`Kanban.form`） | **四个**（多出 `CardEditor.marks`） | 不一致，以本次 `jest.setTimeout(90_000)` 搜索结果为准 |
| `CardEditor.labels` 单用例 | 约 15–17 s/条 | 13.815 / 15.468 / 15.717 s | 一致 |
| `BoardEditor.marks` 最重用例 | 约 18 s | 17.245 s | 一致 |
| `Kanban.form`「编辑并删除看板」 | 约 19 s | 17.363 s | 一致；本次该套件最重用例实为「creates a board with the icon, color and style…」22.681 s |
| `CardEditor.marks` 最重用例 | 未给出（正文未把它列为 CI 超 30 s 的套件） | 单跑 44.509 s，全量 49.402 s | **明显不一致**：该套件存在超过全局 30 s 阈值的用例 |
| 全量墙钟 | CI 约 179 s（本地 Windows 重交互测试数据另列） | 本机 420.996 s | 不可直接比较：本次为本机 4 核 i5-6500 上直接跑 `pnpm test`，非 CI runner；硬件/并行度与 CI 不同，且本次采集机单套件耗时本身较长 |
| 单个带名称角色查询 | 4–5 s | 临时测量单次 2.752 s（打开面板后查询「Add color 11」） | 同一量级（单次采样，场景不同） |

可能原因说明：

- `CardEditor.marks` 未被旧记录列为重套件，但本次它的套件总耗时（208.168 s 单跑 / 249.175 s 全量）和单用例最大值（44.509 s / 49.402 s）都是四个套件里最高的；旧数据「CI 上三个套件超 30 s」可能只是那次 CI 运行中 `CardEditor.marks` 尚未越线，或旧数据记录不完整。
- 全量 421 s 远高于旧记录的 CI 179 s：本机为较旧的 4 核 i5-6500，`maxWorkers=4`，且单跑四个套件合计已达 487 s（串行），全量受最慢 worker 与 CPU 争抢影响；旧数字来自 GitHub Actions runner，不能直接对比，后续对比应使用同一台机器。

## 当前注入的 CSS 规则规模

**测量方法**：临时测试文件 `.local/css-measure.test.tsx`（运行后已删除、未提交），用仓库现有测试环境（`jsdom`）渲染 `EditKanbanForm`（包裹 `AntdApp` + `FeedbackContextBridge`），对 `document.styleSheets` 递归统计 `CSSRule` 数量（含嵌套分组规则），并对顶层规则 `cssText` 拼接后按 UTF-8 字节折算 KB；同时统计所有 `<style>` 标签原始 `textContent` 体积与 DOM 元素数。分别测了初始渲染与点击「Board mark」打开标记面板后的状态。

| 状态 | styleSheets / `<style>` 标签 | 顶层规则 | 含嵌套规则总数 | cssText 体积 | style 标签原文体积 | DOM 元素数 |
| --- | --- | --- | --- | --- | --- | --- |
| 看板编辑器初始渲染 | 39 | 1,099 | **1,917** | 317.4 KB | 311.0 KB | 122 |
| 打开标记面板后 | 40 | 1,221 | **2,039** | 345.6 KB | 338.2 KB | 269 |

- 与 spec 记载的「约 1,835 条规则 / 512 KB」相比：**规则数量同一量级且接近**（实测 1,917–2,039 条）；**体积实测约 0.31–0.35 MB，小于旧记录的 512 KB**。差异可能来自统计对象不同（旧记录可能是整页包含看板列表的渲染树，或包含了不同编辑器/主题样式）以及 CSSOM `cssText` 序列化与原始样式文本的差异；量级结论不变：**约两千条规则、数百 KB CSS**。
- 同一次临时测量里，打开面板后执行一次带名称角色查询 `getByRole('button', { name: 'Add color 11' })` 耗时 **2,752 ms**（单次采样，验证与 spec「单次 4–5 秒」同量级）。

## 风险与异常记录

1. **四个套件，不是三个**：`CardEditor.marks.test.tsx` 同样带 90 秒文件级超时，且它的单用例 44.509 s（单跑）/ 49.402 s（全量）已超过全局 30 秒阈值；后续优化与移除临时超时的范围应包含它。
2. **全量并行放大**：全量运行中有 4 条用例超过 30 s（`CardEditor.marks` 2 条、`Kanban.form` 1 条、`CardEditor.labels` 1 条），墙钟 421 s 中四个重套件占据套件耗时前四。后续对比需固定同一台机器与同一并发配置。
3. **本机基线较长**：本机（4 核 i5-6500）全量约 7 分钟，单套件串行合计约 8 分钟；采集期间未运行其他重任务。若后续票在同类机器上复测，需预留足够时间并保持串行单跑四个套件。

## 工单验收核对

- [x] 在 `.scratch/test-suite-performance/baseline.md` 记录基线：采集日期、本地机器与命令
- [x] 列出四个重套件每个用例的耗时（中位数与最大值）与套件总耗时
- [x] 记录全量 `pnpm test` 墙钟时间，并注明与 spec 中 2026-12-31 数据是否一致
- [x] 记录当前注入的 CSS 规则数与体积量级与测量方法
- [x] 确认带 90 秒文件级超时的套件清单为四个（另附 `List/action.test.ts` 的 30 秒固定超时说明）
- [x] 未修改任何测试、产品代码或全局超时配置；临时测量文件位于 `.local/` 且已删除/未提交
