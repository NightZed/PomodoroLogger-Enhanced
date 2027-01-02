# happy-dom 迁移可行性第二轮评估报告

评估日期：2027-01-02（UTC+8）。
结论：**部分迁移可行，但未达到可全量切换**。重交互编辑器套件在 4 个测试环境级垫片下全部通过且收益显著；全量 dry-run 仍有 7 个套件 / 22 个用例失败，需要另行处理。本轮未在仓库留下依赖、配置、测试或产品代码改动。

## 环境与方法

- 机器与运行时：Windows 10，4 核 i5-6500，Node v26.13.1 / pnpm 11.28.11；仓库 `jest` 30.5.2、`jest-environment-jsdom` 30.5.2、Babel 转译；`maxWorkers=4`、全局 `testTimeout=30000`（均未修改）。
- 临时 worktree / 分支：`spike/happy-dom-migration-eval`（基于 `test/test-suite-performance` 的 `a96f19eb`），评估后删除。
- happy-dom 安装：仅在 worktree 的 `.local/happy-dom-env`（`.gitignore` 忽略）中安装 `happy-dom@21.0.4` + `@happy-dom/jest-environment@21.0.4`（pnpm 查询确认 21.0.4 为当前最新版本），没有改动仓库 `package.json`、`pnpm-lock.yaml` 或共享 `node_modules`。
- 环境切换：只在临时 worktree 中使用临时 Jest 配置，把测试环境切到 `@happy-dom/jest-environment` 并追加一个临时 setup 文件；未修改仓库的 `jest.config.js`、既有测试支撑或任何测试 / 产品代码。
- 仓库现有 `test/jsdom-compat.js`（会包装 `getComputedStyle` 并以代理方式处理 textarea 度量）在两个环境下都继续生效，本轮未改动。

### 本轮尝试的测试环境级兼容垫片（全部只在临时 setup 文件中，未提交）

1. **关闭 CSS 动效支持检测**：从 `window` 及其原型链删除 `AnimationEvent` / `TransitionEvent`。`@rc-component/motion` 的 `getVendorPrefixes` 用 `'AnimationEvent' in win` / `'TransitionEvent' in win` 判断是否支持 CSS 过渡；jsdom 没有这两个构造器所以动效被视为不支持并同步完成，happy-dom 有构造器但不会真正派发动画结束事件，导致 Popover 离场停在 `ant-zoom-big-leave-active`。删除后 happy-dom 与 jsdom 行为一致。
2. **补 HTML5 doctype**：happy-dom 的 `Window` 初始文档没有 doctype，`@hello-pangea/dnd` 会因此通过 `console.warn` 输出警告并触发 `console-gate` 失败。setup 中补 `<!DOCTYPE html>`。
3. **SVG 布局尺寸零值**：happy-dom 的 `SVGElement` 没有 `clientWidth` / `clientHeight` 等布局属性（返回 `undefined`），`Bar` 组件用 `clientHeight` 计算时产生 `NaN`，触发 React 的 `y` / `height` 属性警告；在 `SVGElement.prototype` 上补 `clientWidth` / `clientHeight` / `offsetWidth` / `offsetHeight` / `scrollWidth` / `scrollHeight` 返回 `0`（与 jsdom 行为一致）。
4. **`getComputedStyle` 颜色归一化**：happy-dom 对以 hex 设置的颜色返回 `#rrggbb`，jsdom / 浏览器返回 `rgb(r, g, b)`；临时包装 `window.getComputedStyle`，把颜色属性（`color`、`backgroundColor`、`border*Color`、`outlineColor`、`fill`、`stroke` 等）和 `getPropertyValue` 中的 hex 转成 `rgb()` / `rgba()`。

这些垫片是**测试环境级行为对齐**，没有 mock 应用内部模块，也没有改任何测试断言或产品代码；语义影响在下方逐项说明。

## 阶段 A：兼容阻塞（动效）验证

在垫片 1 下运行 `CardEditor.marks.test.tsx`（14 用例）与 `BoardEditor.marks.test.tsx`（14 用例）：

| 套件 | 结果 | 套件耗时（并行同一 jest 调用） |
| --- | --- | --- |
| `CardEditor.marks` | 14 / 14 通过（含「Escape 关闭面板并归还焦点」） | 22.1 s |
| `BoardEditor.marks` | 14 / 14 通过 | 19.1 s |
| 合计 | 28 / 28 通过，0 失败 | 23.8 s（含 2 套件并行墙钟约 25.3 s） |

语义影响与判别力：

- 关闭 CSS 动效检测后，rc-motion 在测试环境中把所有 appear / enter / leave 动效视为不支持并立即完成，与 jsdom 现有行为相同；本套件及其他套件没有断言动画事件（`grep animationend|onAnimationEnd|getAnimations|transitionend` 于 `*.test.ts(x)` 无命中），Popover 的卸载、焦点归还、`aria-expanded`、隐藏 / 显示状态仍由真实 React 状态驱动。
- 临时判别力探针（4 条故意错误的断言：`display:none` 元素被 `getByRole` 排除、焦点位置、计算样式颜色、Escape 处理器调用）在垫片 1–4 全部生效后结果 **4 failed / 4 total**，说明断言仍能正确失败，没有被垫片变成恒真。

## 阶段 B：候选套件兼容面与收益

在垫片 1–4 全部生效后，同一台机器、同一 Jest 调用、同一 `maxWorkers=4` 配置下运行 17 个候选套件（4 个标识相关重交互套件 + CI 日志中其余 DOM 较重套件）：

- 结果：**17 / 17 套件通过，306 / 306 用例通过**。
- 墙钟：jsdom **255.4 s** vs happy-dom **60.3 s**（约 4.2 倍）；Jest `Time` 253.7 s vs 58.8 s（约 4.3 倍）。
- 套件耗时之和（Jest 输出中打印了耗时的套件，缺失 2 个 happy 套件因耗时 <5 秒未打印）：jsdom 932.3 s vs happy-dom 216.1 s（约 4.3 倍）。

| 套件 | jsdom (s) | happy-dom (s) | 倍数 |
| --- | ---: | ---: | ---: |
| `Kanban/Card/CardEditor.marks` | 198.9 | 33.8 | 5.9x |
| `Kanban/BoardEditor.marks` | 140.5 | 28.5 | 4.9x |
| `Setting/Setting` | 75.6 | 32.7 | 2.3x |
| `Kanban/Kanban.form` | 66.9 | 10.5 | 6.4x |
| `Kanban/Kanban` | 60.8 | 8.6 | 7.1x |
| `Kanban/Card/CardEditor` | 54.8 | 9.5 | 5.8x |
| `Kanban/Card/CardEditor.estimate` | 52.7 | 9.9 | 5.3x |
| `Kanban/Kanban.overview` | 44.6 | 6.2 | 7.1x |
| `Timer/Timer` | 43.1 | 19.1 | 2.3x |
| `Kanban/Card/CardEditor.labels` | 39.5 | 7.1 | 5.5x |
| `History/History` | 38.4 | 9.9 | 3.9x |
| `Kanban/BoardEditor` | 37.2 | 5.5 | 6.7x |
| `Kanban/Kanban.shortcuts` | 23.8 | 11.3 | 2.1x |
| `Kanban/Card/LabelEditor` | 23.1 | 18.0 | 1.3x |
| `Kanban/Card/CardEditor.draft` | 16.5 | <5（未打印） | — |
| `Kanban/BoardMarkPanel` | 8.8 | 5.6 | 1.6x |
| `Kanban/Card/CardEditor.placeholders` | 7.0 | <5（未打印） | — |

耗时是并行运行下各套件独立耗时，受同次运行的其他套件与机器负载影响；倍数用于比较量级。

### 带可访问名称角色查询的次数与耗时（代表套件）

沿用第一轮的插桩方式（临时 `jest.mock('@testing-library/react')` 包装 `within(...)` 的 `getByRole / queryByRole / getAllByRole / queryAllByRole`，只统计传了 `name` 选项的调用；插桩在评估后删除）：

| 套件 | 带名称角色查询次数 | jsdom 累计耗时 | happy-dom 累计耗时 | 倍数 |
| --- | ---: | ---: | ---: | ---: |
| `BoardEditor.marks` | 69（两边相同） | 58.13 s | 6.14 s | 9.5x |
| `Kanban.form` | 13（两边相同） | 10.81 s | 1.06 s | 10.2x |

（参考第一轮 `CardEditor.marks`：jsdom 60 次 / 59.1 s，happy-dom 78 次 / 4.8 s，多出的 18 次来自失败用例的 `waitFor` 重试。）本轮 `BoardEditor.marks` + `Kanban.form` 的插桩运行两种环境都全部通过，查询次数完全一致，差异来自环境实现。

## 全量 dry-run

在垫片 1–4 下用临时 Jest 配置跑全量 `pnpm exec jest --config .local/jest.happy.config.js --forceExit --ci`（`testPathIgnorePatterns` 排除 `.local`）：

- 套件：**180 / 187 通过**，7 失败。
- 用例：**1,797 / 1,819 通过**，22 失败；`screenshot.test.ts` 套件因 worker 崩溃未运行（其 3 个用例未进入 JUnit；与 jsdom 全量 1,822 用例的差正是这 3 个）。
- 墙钟：**116.6 s**（Jest `Time` 115.0 s），对比同一台机器的 jsdom 全量基线约 300.7 s（前一次评测记录，非本次同会话复跑；约 2.6 倍）。

### 全量 dry-run 的 7 个失败套件与分类

| 类别 | 套件 / 用例 | 现象 | 需要的后续工作 |
| --- | --- | --- | --- |
| markdown / DOMPurify 清洗行为差异 | `formatMarkdown.test.ts`（5 失败）、`Card.test.tsx`（10 失败） | `formatMarkdown` 在 happy-dom 下输出的 HTML 与 jsdom 不同：`<p>` 包裹丢失、DOMPurify 清洗没有去掉 `onerror` / `javascript:` 等危险内容（行为表现为 sanitize 近似未生效）；`Card` 因此找不到 markdown 段落节点 | 需要调查 DOMPurify 在 happy-dom 下识别为不受支持 / 空白清洗的根因（安全相关，不能接受忽略）；本轮未修 |
| 内联样式颜色序列化 | `BoardTimeline.test.tsx`（1 失败） | 断言读取元素 `.style.backgroundColor` 期望 `rgb(239, 211, 0)`，happy-dom 返回 `#efd300`；当前垫片只包装了 `getComputedStyle`，未覆盖 `CSSStyleDeclaration` 内联风格 | 需要扩展颜色归一化到内联样式或接受此差异（更侵入） |
| 动态样式 / 主题变量计算样式 | `WindowControls.test.tsx`（1 失败） | `mouseEnter` 加 `is-hovered` 类后 `getComputedStyle(...).backgroundColor` 仍与 idle 相同，悬停高亮未生效 / 主题变量未解析成预期值 | 需要调查 styled-components 动态类与 CSS 变量在 happy-dom 下的计算样式；本轮未修 |
| 可访问树 / 样式可见性 | `Search.test.tsx`（4 失败） | 展开栏后 `role="button"` 的图标按钮（`aria-label="Expand search panel"`）在 happy-dom 的 `getByRole` 可访问角色列表中缺失（DOM 中存在） | 需要调查动态样式下元素可见性 / 可访问树计算差异；本轮未修 |
| Web Storage spy 语义 | `UserGuide/actions.test.ts`（1 失败） | `jest.spyOn(Storage.prototype, 'removeItem')` 未拦截 happy-dom 的 storage 实现，断言调用次数为 0 | 需要宿主对象对齐或调整测试双（非本轮可忽略项） |
| HTMLMediaElement 类型校验 | `screenshot.test.ts`（套件崩溃，3 用例未运行） | happy-dom 的 `HTMLMediaElement.srcObject` setter 拒绝普通对象桩（`Failed to set the 'srcObject' property ... not of type 'MediaStream'`），未捕获拒绝导致 worker 4 次异常退出 | 需要在测试桩中使用真实 `MediaStream` / 放松环境类型校验（涉及测试代码调整） |

说明：上述 7 个失败套件都不在 17 个候选套件中；4 个标识相关套件、3 个 `CardEditor.*` 其他套件及其余 10 个候选套件全部通过。

## 结论与建议

- **阶段 A 已完成**：第一轮的 Popover 离场阻塞可用「测试环境隐藏 `AnimationEvent` / `TransitionEvent`」解决，且没有改动断言或产品代码，断言判别力仍然成立（4 / 4 故意错误断言都失败，Escape 关闭用例通过）。
- **阶段 B 结论**：17 个 DOM 较重候选套件全部通过且收益显著（套件耗时之和约 4.3 倍，代表套件的带名称角色查询累计耗时约 9.5–10.2 倍改善）。
- **全量迁移判断**：**部分迁移可行，未达到可全量切换**。全量 dry-run 180 / 187 套件通过已覆盖大部分套件（97% 套件、98.8% 已报告用例），但仍有 7 个套件 / 22 个用例失败（另有 3 个因 worker 崩溃未运行），其中 markdown / DOMPurify 的清洗结果差异与 `screenshot` 的 Worker 崩溃属于需要单独处理的风险类别，且全量默认切换会影响所有套件；按 spec 的判定标准，不应把当前 dry-run 当作「完全迁移可行」。
- **建议**（未在本轮执行，需另行 spec / tickets）：
  1. 若目标是把编辑器交互套件提速，优先考虑**混合环境**：只对已通过且高收益的重交互编辑器套件使用 happy-dom，其余套件保持 jsdom；把本轮 4 个垫片整理为共享测试环境设置，并补上 `test/jsdom-compat.js` 在 happy-dom 下的整理（是否保留 textarea 代理、伪元素参数剥离等）。
  2. 若目标是全量迁移，先解决上述失败类别中的至少 markdown / DOMPurify、可访问树 / 动态样式、Storage spy 与 `srcObject` 类型校验，再重跑全量 dry-run；其中若需要改测试双或测试断言，需单独评审并取得同意。
  3. 任何迁移决定前，都在 CI 等价环境（ubuntu-latest + Node 24.x）用临时分支复核一次（本轮只在本地 Windows + Node 26.13 验证过）。
- **未验证 / 限制**：单台机器、单次运行、本地 Windows + Node 26.13.1；CI 是 ubuntu + Node 24.x，未在 CI 运行；并行耗时受机器负载影响；4 个垫片均为实验性代码，未提交到仓库，未进行长期维护性评估；颜色归一化 Proxy 会带来少量运行时开销（已包含在本轮耗时里，但未单独量化）。
- 本轮没有在仓库留下依赖、锁文件、Jest 配置、测试或产品代码改动；临时 worktree、临时分支、探针与 `.local` 下的安装随清理删除。
