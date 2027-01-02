# happy-dom 迁移可行性第二轮评估报告

评估日期：2027-01-02（UTC+8）。
结论：**部分迁移可行，但未达到可全量切换**。重交互编辑器套件在 4 个测试环境级垫片下全部通过且收益显著；全量 dry-run 187 个套件中 180 个通过（6 个套件共 22 个用例失败，另有 1 个套件 `screenshot` 因 worker 崩溃未运行其 3 个用例），需要另行处理。本轮未在仓库留下依赖、配置、测试或产品代码改动。

## 环境与方法

- 机器与运行时：Windows 10，4 核 i5-6500，Node v26.13.1 / pnpm 11.28.11；仓库 `jest` 30.5.2、`jest-environment-jsdom` 30.5.2、Babel 转译；`maxWorkers=4`、全局 `testTimeout=30000`（均未修改）。
- 临时 worktree / 分支：`spike/happy-dom-migration-eval`（主评估，基于 `test/test-suite-performance` 的 `a96f19eb`）与 `spike/happy-dom-migration-eval2`（补采逐套件 / 逐用例数据，基于 `1280669b`）；评估后均已删除。
- happy-dom 安装：仅在 worktree 的 `.local/happy-dom-env`（`.gitignore` 忽略）中安装 `happy-dom@21.0.4` + `@happy-dom/jest-environment@21.0.4`（`pnpm view happy-dom version` 确认 21.0.4 为查询时的最新版本），没有改动仓库 `package.json`、`pnpm-lock.yaml` 或共享 `node_modules`。
- 环境切换：只在临时 worktree 中使用临时 Jest 配置，把测试环境切到 `@happy-dom/jest-environment` 并追加一个临时 setup 文件；未修改仓库的 `jest.config.js`、既有测试支撑或任何测试 / 产品代码。
- 仓库现有 `test/jsdom-compat.js`（会包装 `getComputedStyle` 并以代理方式处理 textarea 度量）在两个环境下都继续生效，本轮未改动。

### 采取的测试环境级垫片（全部只在临时 setup 文件中，未提交）

| # | 垫片 | 语义影响 / 维护注意 |
| --- | --- | --- |
| 1 | 从 `window` 及原型链删除 `AnimationEvent` / `TransitionEvent` 构造器 | 让 `@rc-component/motion` 的 `getVendorPrefixes` 把 CSS 过渡视为不支持（与 jsdom 相同），所有 appear / enter / leave 动效在测试环境中同步完成、不再等待动画结束事件。套件没有断言动画事件；卸载、焦点归还、`aria-expanded`、隐藏 / 显示仍由真实 React 状态驱动。维护注意：依赖 rc-motion 用 `'AnimationEvent' in win` / `'TransitionEvent' in win` 检测支持；若其实现或测试对动效的断言变化需重新评估。 |
| 2 | 文档缺少 doctype 时插入 `<!DOCTYPE html>` | 只影响文档模式与 `@hello-pangea/dnd` 的 doctype 检查；与浏览器 / jsdom 的 HTML5 文档一致，不改变任何应用逻辑断言。 |
| 3 | 给 `SVGElement.prototype` 的 `clientWidth` / `clientHeight` / `offsetWidth` / `offsetHeight` / `scrollWidth` / `scrollHeight` 提供返回 0 的 getter | 与 jsdom 的零布局一致，避免 `Bar` 从 `undefined` 算出 `NaN` 触发 React 的 `y` / `height` 警告。若将来测试断言真实 SVG 布局尺寸，这个零值会屏蔽布局测量，需要另行处理。 |
| 4 | 包装 `window.getComputedStyle`，把颜色属性的 hex 规范化为 `rgb()` / `rgba()` | 与 jsdom / 浏览器的计算样式颜色序列化一致；**不覆盖**内联 `element.style` 的颜色序列化（`BoardTimeline` 的失败即来自后者）。对所有 `getComputedStyle` 调用加了一层 Proxy，带来少量运行时开销（已包含在耗时里，未单独量化）。 |

这些垫片是**测试环境级行为对齐**，没有 mock 应用内部模块，也没有改任何测试断言或产品代码。

### 候选兼容方案对比（针对阶段 A 的动效阻塞）

| 方案 | 改动量 / 语义影响 / 维护成本 | 是否采用 |
| --- | --- | --- |
| happy-dom 升级或配置 | `21.0.4` 已是查询时最新版；未找到可直接关闭该动效等待行为的公开配置项（未穷举所有 settings） | 未采用（无可用更新 / 配置） |
| 派发或模拟 `transitionend` / `animationend` | 需要拦截进入 leave 的每个元素并按动效时序派发合成事件，改动与维护成本高，时序与真实浏览器仍有差异 | 未实现 |
| 测试渲染层关闭 antd motion（ConfigProvider / 主题 token 或等效包装） | 需要改测试渲染包装或组件树，影响面大于一个 setup 文件，且未验证 antd 是否提供测试专用开关；可能影响其他依赖动效的测试 | 未尝试 |
| 隐藏 `AnimationEvent` / `TransitionEvent`（采用） | 一行级测试 setup；只影响 `@rc-component/motion` 的支持检测，使它走与 jsdom 相同的“无动效、同步完成”路径；改动最小、不触及产品代码与断言 | **采用并验证** |

## 阶段 A：兼容阻塞（动效）验证

在垫片 1 下运行 `CardEditor.marks.test.tsx`（14 用例）与 `BoardEditor.marks.test.tsx`（14 用例）：

| 套件 | 结果 | 同一次 jest 调用中的套件耗时 |
| --- | --- | --- |
| `CardEditor.marks` | 14 / 14 通过（含「Escape 关闭面板并归还焦点」） | 22.1 s |
| `BoardEditor.marks` | 14 / 14 通过 | 19.1 s |
| 合计 | 28 / 28 通过，0 失败 | 该次调用 Jest `Time` 23.8 s，shell 墙钟约 25.3 s（两套件并行，故不是 22.1 + 19.1 的串行和） |

语义影响与判别力：

- 关闭 CSS 动效检测后，rc-motion 在测试环境中把所有 appear / enter / leave 动效视为不支持并立即完成；本套件及其他套件没有断言动画事件（`grep animationend|onAnimationEnd|getAnimations|transitionend` 于 `*.test.ts(x)` 无命中），Popover 的卸载、焦点归还、`aria-expanded`、隐藏 / 显示状态仍由真实 React 状态驱动。
- 临时判别力探针（4 条故意错误的断言：`display:none` 元素被 `getByRole` 排除、焦点位置、计算样式颜色、Escape 处理器调用）在垫片 1–4 全部生效后结果 **4 failed / 4 total**，说明断言仍能正确失败，没有被垫片变成恒真。
- 第一轮失败用例现在通过且仍断言面板从可访问树中消失与焦点回到 trigger；本轮没有对离场类名移除时序做单独日志对照（这两条是该套件唯一的 Escape 关闭 / 焦点归还路径）。

## 阶段 B：候选套件兼容面与收益

在垫片 1–4 全部生效后，同一台机器、同一 Jest 调用、同一 `maxWorkers=4` 配置下运行 17 个候选套件（4 个标识相关重交互套件 + CI 日志中其余 DOM 较重套件）。**17 / 17 套件通过，306 / 306 用例通过**。

两次同配置的对照运行（`--json` 导出逐用例数据的一次与更早一次）：

| 指标 | jsdom | happy-dom |
| --- | --- | --- |
| 墙钟（最近一次运行） | 235.2 s | 66.4 s（约 **3.5 倍**） |
| Jest `Time`（最近一次运行） | 233.4 s | 58.9 s（约 **4.0 倍**） |
| 17 套件耗时之和（最近一次运行，JSON `endTime-startTime`） | 833.1 s | 211.4 s（约 **3.9 倍**） |
| 墙钟（另一次同配置运行） | 255.4 s | 60.3 s（约 4.2 倍） |
| 单用例耗时最大值（最近一次运行） | 19.20 s | 2.41 s（约 8.0 倍） |

耗时是并行运行下各套件独立耗时，受同次运行的其他套件与机器负载影响，两次运行的倍数在约 3.5–4.2 倍之间；结论以量级为准。

| 套件 | 用例（通过/总数） | jsdom 套件 (s) | happy 套件 (s) | 倍数 | jsdom 中位 / 最大 (s) | happy 中位 / 最大 (s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `Kanban/Card/CardEditor.marks` | 14/14 | 159.5 | 25.5 | 6.3x | 11.81 / 15.15 | 1.57 / 2.41 |
| `Kanban/BoardEditor.marks` | 14/14 | 133.4 | 20.7 | 6.4x | 9.00 / 14.01 | 1.36 / 1.76 |
| `Setting/Setting` | 87/87 | 71.6 | 33.0 | 2.2x | 0.34 / 4.42 | 0.25 / 0.67 |
| `Kanban/Kanban.form` | 6/6 | 68.8 | 9.0 | 7.6x | 10.13 / 16.43 | 1.21 / 1.92 |
| `Kanban/Card/CardEditor.estimate` | 4/4 | 51.2 | 6.7 | 7.6x | 12.15 / 14.50 | 1.25 / 1.67 |
| `Kanban/Kanban.overview` | 5/5 | 44.7 | 5.6 | 7.9x | 6.99 / 16.00 | 0.71 / 1.55 |
| `Kanban/Kanban` | 6/6 | 44.5 | 7.4 | 6.0x | 5.10 / 15.06 | 0.86 / 1.48 |
| `Kanban/Card/CardEditor.labels` | 3/3 | 43.1 | 6.7 | 6.4x | 13.21 / 19.20 | 1.73 / 1.95 |
| `Kanban/Card/CardEditor` | 6/6 | 42.7 | 8.7 | 4.9x | 8.64 / 8.97 | 1.27 / 1.76 |
| `Timer/Timer` | 81/81 | 40.4 | 28.5 | 1.4x | 0.20 / 1.58 | 0.16 / 0.73 |
| `History/History` | 24/24 | 36.3 | 16.7 | 2.2x | 0.24 / 4.72 | 0.21 / 0.86 |
| `Kanban/BoardEditor` | 10/10 | 26.2 | 5.7 | 4.6x | 2.02 / 4.85 | 0.39 / 0.55 |
| `Kanban/Card/LabelEditor` | 24/24 | 22.6 | 17.9 | 1.3x | 0.59 / 0.99 | 0.39 / 0.75 |
| `Kanban/Kanban.shortcuts` | 4/4 | 16.9 | 4.5 | 3.8x | 4.30 / 5.34 | 0.64 / 1.05 |
| `Kanban/Card/CardEditor.draft` | 2/2 | 15.8 | 3.7 | 4.2x | 7.19 / 9.34 | 1.12 / 1.40 |
| `Kanban/BoardMarkPanel` | 15/15 | 7.8 | 5.3 | 1.5x | 0.31 / 0.86 | 0.21 / 0.45 |
| `Kanban/Card/CardEditor.placeholders` | 1/1 | 7.6 | 5.8 | 1.3x | 5.00 / 5.00 | 0.92 / 0.92 |

### 带可访问名称角色查询的次数与耗时（代表套件）

沿用第一轮的插桩方式（临时 `jest.mock('@testing-library/react')` 包装 `within(...)` 的 `getByRole / queryByRole / getAllByRole / queryAllByRole`，只统计传了 `name` 选项的调用；插桩在评估后删除；插桩运行与上表不是同一次运行）：

| 套件 | 带名称角色查询次数 | jsdom 累计耗时 | happy-dom 累计耗时 | 倍数 |
| --- | ---: | ---: | ---: | ---: |
| `BoardEditor.marks` | 69（两边相同） | 58.13 s | 6.14 s | 9.5x |
| `Kanban.form` | 13（两边相同） | 10.81 s | 1.06 s | 10.2x |

（参考第一轮 `CardEditor.marks`：jsdom 60 次 / 59.1 s，happy-dom 78 次 / 4.8 s，多出的 18 次来自失败用例的 `waitFor` 重试。）本轮 `BoardEditor.marks` + `Kanban.form` 的插桩运行两种环境都全部通过，查询次数完全一致，差异来自环境实现。

## 全量 dry-run

在垫片 1–4 下用临时 Jest 配置跑全量 `pnpm exec jest --config .local/jest.happy.config.js --forceExit --ci`（`testPathIgnorePatterns` 排除 `.local`）：

- 套件：**180 / 187 通过**（96.3%）；7 个套件未通过，其中 **6 个套件共 22 个用例失败**，另 **1 个套件 `screenshot.test.ts` 因 worker 崩溃未运行**（其 3 个用例未进入 JUnit）。
- 用例：**1,797 / 1,819 已报告通过**（98.8%）；加上未运行的 3 个与 jsdom 全量总计 1,822 个用例一致（1,797 通过 + 22 失败 + 3 未运行 = 1,822）。
- 墙钟：**116.6 s**（Jest `Time` 115.0 s），对比同一台机器之前的 jsdom 全量基线约 300.7 s（**非本次同会话复跑**，来自前一次评测记录；约 2.6 倍）。

### 失败套件、22 个失败用例与分类

| 类别 | 套件 / 失败用例数 | 失败用例 | 现象与证据 | 需要的后续工作 |
| --- | --- | --- | --- | --- |
| markdown / DOMPurify 清洗行为差异 | `formatMarkdown.test.ts`（5 失败）、`Card.test.tsx`（10 失败） | `Markdown tag`：`'hello'`、`italic`、`keeps GFM breaks enabled`；`markdown sanitization`：`drops scripts and inline event handlers`、`drops dangerous link protocols and embedded styles`；`Card content clicks`：`defers markdown for off-screen cards until they intersect the viewport`、`does NOT open the editor when a link is clicked, and leaves the default action intact`、`does NOT open the editor when a link is the whole card content`、`does not trigger the board search from a preview card`、`leaves the body unclipped in full view`、`limits the body height in preview view`、`opens the card editor when the markdown body (not a link) is clicked`、`still sets the search regex when a #tag is clicked`、`still toggles a checkbox without opening the editor`；`Card search highlight`：`highlights a literal parenthesis instead of treating it as a pattern` | `formatMarkdown` 的输出与 jsdom 不同：`<p>` 包裹缺失、DOMPurify 清洗没有去掉 `onerror` / `javascript:` 等危险内容（行为上表现为 sanitize 近似未生效）；`Card` 因此找不到 markdown 段落节点 | 需要调查 DOMPurify 在 happy-dom 下行为不同的根因（安全相关，不能接受忽略）；本轮未修 |
| 内联样式颜色序列化 | `BoardTimeline.test.tsx`（1 失败） | `BoardTimeline board color switch`：`uses hand-picked board colors unless the switch is turned off` | 断言读取元素 `.style.backgroundColor` 期望 `rgb(239, 211, 0)`，happy-dom 返回 `#efd300`；当前垫片只包装了 `getComputedStyle`，未覆盖 `CSSStyleDeclaration` 内联样式 | 需要扩展颜色归一化到内联样式（更侵入的 prototype 修改）或接受差异 |
| 动态样式 / 主题变量计算样式 | `WindowControls.test.tsx`（1 失败） | `WindowControls (frameless caption buttons)`：`drops the hover highlight before minimizing` | `fireEvent.mouseEnter` 后 `getComputedStyle(minimize).backgroundColor` 仍等于 idle（观察到的现象；原因未查：可能是动态类 / CSS 变量 / 选择器匹配，第一轮探针已证明 happy-dom 能解析简单 `var()`） | 需要调查 styled-components 动态类与主题变量在 happy-dom 下的计算样式 |
| 可访问树 / 样式可见性 | `Search.test.tsx`（4 失败） | `Search Ctrl+F scoping`：`computes the tag panel once per open, not on every keystroke`、`does not invent a placeholder tag when the tag list is empty`；`Search regex toggle`：`names the toggle after the action and exposes the state through aria-pressed`、`asks for the opposite mode when clicked` | 展开栏后 `role="button"` 的图标按钮（`aria-label="Expand search panel"`）在 DOM 中存在，但 `getByRole` 可访问角色列表中缺失（原因未查：动态样式 / 可见性计算） | 需要调查动态样式下元素可见性 / 可访问树计算差异 |
| Web Storage spy 语义 | `UserGuide/actions.test.ts`（1 失败） | `UserGuide story reducer`：`removes the saved tour progress when the tour finishes` | `jest.spyOn(Storage.prototype, 'removeItem')` 未被调用（0 次）；原因未查：happy-dom 的 Storage 实现或 spy 目标不一致 | 需要宿主 Storage 对象对齐或调整测试双 |
| HTMLMediaElement 类型校验 | `screenshot.test.ts`（套件崩溃，3 用例未运行） | 无（`Test suite failed to run`） | 日志显示 `Failed to set the 'srcObject' property on 'HTMLMediaElement': The provided value is not of type 'MediaStream'`，普通对象桩被 happy-dom 的 setter 拒绝，未捕获拒绝导致 worker 4 次异常退出 | 需要在测试桩中使用真实 `MediaStream` / 放松环境类型校验（涉及测试代码调整） |

说明：上述 7 个未通过套件都不在 17 个候选套件中；4 个标识相关套件、3 个 `CardEditor.*` 其他套件及其余 10 个候选套件全部通过。22 个失败用例按套件分布为 `Card` 10、`formatMarkdown` 5、`Search` 4、`BoardTimeline` 1、`WindowControls` 1、`UserGuide/actions` 1；`screenshot` 为 worker 崩溃未运行（不产生 JUnit 用例）。

## 结论与建议

- **阶段 A 已完成**：第一轮的 Popover 离场阻塞可用「测试环境隐藏 `AnimationEvent` / `TransitionEvent`」解决，且没有改动断言或产品代码；判别力探针 4 / 4 故意错误断言都失败，Escape 关闭用例通过。
- **阶段 B 结论**：17 个 DOM 较重候选套件全部通过（306 / 306），套件耗时之和 833.1 → 211.4 秒（约 3.9 倍，本次 JSON 运行）；两次同配置运行的墙钟倍数约 3.5–4.2 倍，代表套件的带名称角色查询累计耗时约 9.5–10.2 倍改善。
- **全量迁移判断**：**部分迁移可行，未达到可全量切换**。全量 dry-run 180 / 187 套件通过（1,797 / 1,819 已报告用例通过），但仍有 6 个套件共 22 个用例失败、1 个套件（`screenshot`）崩溃未运行 3 个用例；其中 markdown / DOMPurify 清洗结果差异与 `screenshot` 的 Worker 崩溃属于需要单独处理的风险类别。按 spec 判定标准，不应把当前 dry-run 当作「完全迁移可行」。
- **建议**（未在本轮执行，需另行 spec / tickets）：
  1. 若目标是把编辑器交互套件提速，优先考虑**混合环境**：只对已通过且高收益的重交互编辑器套件使用 happy-dom，其余套件保持 jsdom；把本轮 4 个垫片整理为共享测试环境设置，并明确 `test/jsdom-compat.js` 在 happy-dom 下需要保留或调整的内容。维护成本：4 个垫片都依赖 happy-dom / rc-motion / styled-components 的具体实现，升级时需要回归（尤其垫片 1 的动效检测与垫片 4 的 Proxy 开销）。
  2. 若目标是全量迁移，先解决上述失败类别中的至少 markdown / DOMPurify、可访问树 / 动态样式、Storage spy 与 `srcObject` 类型校验，再重跑全量 dry-run；其中若需要改测试双或测试断言，需单独评审并取得同意。
  3. 任何迁移决定前，都在 CI 等价环境（ubuntu-latest + Node 24.x）用临时分支复核一次（本轮只在本地 Windows + Node 26.13 验证过）。
- **未验证 / 限制**：单台机器、单次运行（部分指标复测两次，见上）、本地 Windows + Node 26.13.1；CI 是 ubuntu + Node 24.x，未在 CI 运行；并行耗时受机器负载影响；4 个垫片均为实验性代码，未提交到仓库，未进行长期维护性评估；颜色归一化 Proxy 会带来少量运行时开销（已包含在本轮耗时里，但未单独量化）；全量 dry-run 的 jsdom 基线 300.7 s 来自前一次记录，不是本次同会话复跑。
- 本轮没有在仓库留下依赖、锁文件、Jest 配置、测试或产品代码改动；临时 worktree、临时分支、探针与 `.local` 下的安装随清理删除。

## 附：本轮使用的命令（临时 worktree 内、已清理）

```powershell
# 创建临时 worktree 并安装 happy-dom（只在 .local 下，未提交）
git worktree add ../plw-wt-hd2b -b spike/happy-dom-migration-eval2 test/test-suite-performance
cd .local/happy-dom-env; pnpm init; pnpm add happy-dom @happy-dom/jest-environment

# 阶段 A（两个最重套件）
pnpm exec jest --config .local/jest.happy.config.js --forceExit `
  src/renderer/components/Kanban/Card/CardEditor.marks.test.tsx `
  src/renderer/components/Kanban/BoardEditor.marks.test.tsx

# 阶段 B（17 个候选套件，JSON 输出逐套件 / 逐用例耗时）
$files = Get-Content .local/selected-files.txt
pnpm exec jest --config .local/jest.happy.config.js --forceExit --json --outputFile .local/happy.json $files
pnpm exec jest --forceExit --json --outputFile .local/jsdom.json $files

# 带名称角色查询统计（临时 query-stats setup + 两个代表套件）
pnpm exec jest --config .local/jest.happy.stats.config.js --forceExit $statsSuites
pnpm exec jest --config .local/jest.jsdom.stats.config.js --forceExit $statsSuites

# 全量 dry-run
pnpm exec jest --config .local/jest.happy.config.js --forceExit --ci
```

`git worktree` 创建与清理、`jest.happy.config.js` / `happy-motion-off.js` / `query-stats.js` 等临时文件均在 `.local` 或临时分支中，未进入仓库。
