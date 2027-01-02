# happy-dom 受控评估报告

评估日期：2027-01-02（UTC+8）。
结论：**停止，不迁移**。耗时收益显著，但现有用例无法在无兼容垫片 / 无测试语义调整的情况下全部通过（1 / 14 失败）。

## 环境与方法

- 机器与运行时：Windows 10，4 核 i5-6500，Node v26.13.1 / pnpm 11.28.11；仓库 `jest` 30.5.2、`jest-environment-jsdom` 30.5.2、Babel 转译，`maxWorkers=4`、全局 `testTimeout=30000`（均未修改）。
- 评估套件：`CardEditor.marks.test.tsx`（`CardEditor card mark panel`，14 个用例）。
- 临时 worktree / 分支：`spike/happy-dom-evaluation`（基于 `test/test-suite-performance` 的 `26e79f60`）；带名称角色查询计数在第二个临时 worktree / 分支 `spike/happy-dom-eval2`（基于 `517c085`）复测。评估后均已删除。
- happy-dom 安装：仅在 worktree 的 `.local/happy-dom-env`（被 `.gitignore` 忽略）中安装 `happy-dom@21.0.4` 与 `@happy-dom/jest-environment@21.0.4`，没有改动仓库 `package.json`、`pnpm-lock.yaml` 或 node_modules。
- 环境切换：只在命令行用 Jest 的 `--env` 覆盖到 `@happy-dom/jest-environment` 入口；未修改 `jest.config.js`、测试文件或产品代码。
- 共用测试支撑：仓库现有的 `test/setup-env.js`、`test/setupFilesAfterEnv`（含 `test/jsdom-compat.js` 等）在 jsdom 与 happy-dom 下都照常生效，本次未改动它们；下文的「无兼容垫片」指没有为 happy-dom 新增垫片。
- 命令（同 worktree、同机器）：

```powershell
# jsdom 基线
pnpm test src/renderer/components/Kanban/Card/CardEditor.marks.test.tsx

# happy-dom
pnpm exec jest --forceExit --env "<worktree>/.local/happy-dom-env/node_modules/@happy-dom/jest-environment/lib/index.js" `
  src/renderer/components/Kanban/Card/CardEditor.marks.test.tsx
```

两项运行的 `junit.xml` 均另存到 `.local/` 用于取 `<testsuite time>` 与 `<testcase time>`；以下数字来自这两份报告与 Jest 输出 / shell 墙钟。

## 耗时对比（同一台机器、串行单套件）

| 指标 | jsdom | happy-dom | 变化 |
| --- | --- | --- | --- |
| 用例结果 | 14 通过 / 0 失败 | 13 通过 / **1 失败** | — |
| JUnit 套件时间 | 126.755 s | 22.958 s | **-81.9%（约 5.5 倍）** |
| Jest 输出 `Time` | 128.175 s | 24.555 s | 约 5.2 倍 |
| shell 墙钟 | 129.7 s | 26.1 s | 约 5.0 倍 |
| 14 个用例 `<testcase time>` 合计 | 118.098 s | 16.247 s | 约 7.3 倍 |
| 单用例中位耗时 | 8.040 s | 1.227 s | 约 6.6 倍 |
| 单用例最大耗时 | 13.324 s | 1.526 s | 约 8.7 倍 |
| 单用例最小耗时 | 4.479 s | 0.737 s | 约 6.1 倍 |

最慢的三个用例：

- jsdom：`creates a card with the palette draft committed` 13.32 s、`shows the stored palette when the editor reopens after discarding a palette draft` 12.78 s、`creates a card with the chosen icon and style` 11.22 s。
- happy-dom：`clears only the icon via "No icon" and keeps colour and style editable` 1.53 s、`closes only the panel on Escape and returns focus to the trigger` 1.47 s、`does not commit a discarded palette draft when the reopened editor is saved` 1.44 s。

同机 jsdom 本次为 126.8 s，高于 2027-01-02 文档中记录的 105.4 s（前一次单跑）；带查询插桩的另一次 jsdom 复测为 111.2 s。三次 jsdom 结果在 105–128 s 间波动（原因未进一步排查，推测与机器负载有关）；happy-dom 在 23–25 s 量级。两种环境相差约 4.5–5.5 倍，结论不依赖某一次 jsdom 基线。

### 带可访问名称角色查询的次数与耗时

在第二个临时 worktree 中用一次临时 `jest.mock('@testing-library/react')` 包装 `within(...)` 返回的 `getByRole / queryByRole / getAllByRole / queryAllByRole`，只统计传入 `name` 选项的调用（测试代码未改，插桩在评估后随 worktree 删除）；同次运行：

| 指标 | jsdom | happy-dom |
| --- | --- | --- |
| 带名称角色查询次数 | 60 次 | 78 次（含失败用例 `waitFor` 重试约 18 次） |
| 带名称角色查询累计耗时 | 59.1 s | 4.8 s |
| 占同次套件总耗时的比例 | 约 53%（套件 111.2 s） | 约 22%（套件 22.3 s） |
| 平均每次查询耗时 | 约 0.99 s | 约 0.06 s |

两边的用例代码与查询语句完全相同；happy-dom 多出的 18 次来自失败用例的 `waitFor` 轮询重试。插桩运行中 jsdom 通过 14 / 14、happy-dom 13 / 14（同一 Escape 失败）；带名称查询累计耗时相差约 12 倍，说明套件耗时的主要部分来自这类查询，happy-dom 恰好大幅压低了这部分成本。

## 失败用例与原因

失败：`closes only the panel on Escape and returns focus to the trigger`（happy-dom 下约 1.47 s 超时失败，jsdom 下通过）。

排查结果（临时在 worktree 中加日志后已撤销）：

- `fireEvent.keyDown(panel, { key: 'Escape' })` 触发了面板的 `onKeyDown`，`trigger` 的 `aria-expanded` 立即变为 `false`，说明关闭状态已经提交。
- 但面板在 120 ms 后仍连接在 DOM 中且可被 `queryByRole('dialog', { name: 'Card mark' })` 查到；祖先节点是 `ant-popover ant-zoom-big-leave ant-zoom-big-leave-active`，`pointer-events: none`。
- 这指向 antd Popover 的离场动效（`ant-zoom-big-leave-active`）在 happy-dom 下未结束：未观察到面板卸载。本次没有直接捕获 `transitionend` / `animationend` 事件，成因是基于 DOM 状态与 rc-motion 离场类残留的推断。jsdom 下（计算样式不解析该类过渡）动效被视为无、面板立即卸载，因此原断言通过。
- `waitFor` 在 1 秒后超时，后续的「焦点归还 trigger」断言未执行。
- 让动效结束需要模拟 CSS 动画 / 过渡结束事件或关闭 antd motion（环境特化垫片），或调整等待 / 断言；spec 允许在实验分支做最小兼容尝试，但这类做法属于环境级行为特化、会影响动画与焦点语义，且用户决策要求不引入内部 mock、不改测试语义，因此未尝试，直接按停止条件处理。
- 评估限制：仅这一个套件（14 条断言）、单次运行；本机为 Windows + Node v26.13.1，CI 为 ubuntu + Node 24.x，未在 CI 上运行 happy-dom；未评估其他套件。下文「既有断言」均指该套件的 14 条断言。

## 兼容性核对

临时探针（`.local/happy-compat.test.tsx`，已删除）在 jsdom 与 happy-dom 下各运行一次，结果：

| 核对项 | jsdom | happy-dom |
| --- | --- | --- |
| CSS 变量（`var(--x)` 经样式表） | 返回字面量 `var(--probe-var)` | **解析为 `rgb(1, 2, 3)`** |
| `:where()` 选择器 | `rgb(7, 8, 9)` | `rgb(7, 8, 9)` |
| `:first-child` 伪类 | `rgb(10, 11, 12)` | `rgb(10, 11, 12)` |
| `::before` 的 computed `content` | 空字符串 | 空字符串（**未得到有效信号**：`test/jsdom-compat.js` 会剥离 `getComputedStyle` 的第二个伪元素参数，两个环境都只拿到元素自身样式；本套件不断言伪元素计算样式） |
| `:hover` / `:disabled` / `:focus-visible` 等其余伪类 | 未测 | 未测 |
| 过渡 / 透明度计算样式 | `transitionDuration=""`、`opacity=0.5` | `transitionDuration=""`、`opacity=0.5` |
| `getAnimations` / `AnimationEvent` / `TransitionEvent` | `undefined` | 存在 |
| antd Popover 离场动效结束与卸载 | 通过（无动效，直接卸载） | **不一致**：离场类残留、面板不卸载（本次失败原因） |
| `display:none` 元素被带名称 role 查询排除 | 是 | 是 |
| `aria-hidden` 元素被带名称 role 查询排除 | 是 | 是 |
| `hidden` 属性元素被带名称 role 查询排除 | 是 | 是 |
| 可见元素可被 `getByRole('button', { name })` 查到 | 是 | 是 |
| `focus()` 后 `document.activeElement` 正确 | 是 | 是 |
| `keydown` 监听器收到事件 | 是 | 是 |

注：临时探针文件为 `.local/happy-compat.test.tsx`，用与套件相同的 `--env` / 默认配置分别运行，运行后删除。

happy-dom 下通过的 13 个用例中，3 个是颜色相关用例（其中 2 个断言对比度带、1 个断言颜色相等），其余 10 个是行为用例（`aria-pressed` 状态、焦点打开、对话框查询、标签颜色隔离等）；失败的 1 个是 Escape 关闭面板。其余 jsdom 套件没有重跑：本次未修改任何共享代码或配置，`--env` 覆盖只作用于这一个套件的命令行运行，没有会影响其他套件的改动。

## 判别力验证

判别力验证改用独立临时探针（`.local/happy-discrimination.test.tsx`，不修改现有套件断言），在 happy-dom 下故意写了 4 条错误期望（命令：`pnpm exec jest --forceExit --env <happy-env> .local/happy-discrimination.test.tsx`），结果 4 failed / 4 total，说明这些断言类型仍能正确报告失败：

1. 把 `display:none` 的按钮当作可见元素用 `getByRole('button', { name })` 查询 → 失败。
2. 焦点在其中第一个按钮时断言 `document.activeElement` 是第二个按钮 → 失败。
3. 元素颜色为 `rgb(1, 2, 3)` 时断言计算样式为 `rgb(9, 9, 9)` → 失败。
4. 在 Escape 处理器被调用后断言 `not.toHaveBeenCalled()` → 失败。

## 决策与依据

- 按 spec 的通过 / 停止条件：既有断言全部在无削弱前提下通过、兼容性与判别力无不可接受差异，才建议迁移。本次 1 / 14 用例失败且原因为环境级动效差异，**结论：停止，不迁移**。
- 不把「修改测试等待逻辑 / 加 happy-dom 动画垫片」作为本次评估的产出：那会引入环境特化代码或改变断言覆盖，需要单独立项并重新评估；spec 允许的最小兼容尝试本可覆盖「动画 / 过渡结束事件」这类环境层问题，但评估判断模拟动画事件或关闭 antd motion 会改变动画 / 焦点语义，因此没有尝试，按不可接受的行为差异停止。
- 评估没有在仓库留下依赖、配置、测试或产品代码改动；临时 worktree、探针与安装在 `.local` 的 happy-dom 随清理一并删除。
- 若未来重新评估（例如 happy-dom 修复动画事件或项目接受受限的 motion 垫片），用同一套 `CardEditor.marks.test.tsx` 与同机 jsdom 基线重跑本报告的命令即可对比。

## 附：本次评估引用的 CI 观测（2027-01-02，驱动本次评估的背景）

- `Test` 步骤：当前分支 PR 180.7 s（总 job 3 分 37 秒）；历史 master 在 2026-12-24 至 2026-12-29 为 97 / 132 / 102 / 105 s；2026-12-31 合并看板标识后 179 s，合并卡片标识后出现一次 409 s 的异常运行；2027-01-02 master 246 s。
- 来源：GitHub Actions 运行记录（`gh run list` / `gh run view <id> --log`，当前分支 PR 运行 `53257407635`，2027-01-02 查询）；「带耗时的 19 个套件」指 Jest 默认输出中打印了耗时的套件（其余大量轻量套件未打印时间），它们的时间之和是并行运行时各套件的独立耗时之和（CPU 视角），不是墙钟。
- CI 日志中带耗时的 19 个套件合计 627.1 s；四个标识相关重交互套件合计 287.4 s（约 46%）：`CardEditor.marks` 112.5 s、`BoardEditor.marks` 97.3 s、`Kanban.form` 49.3 s、`CardEditor.labels` 28.2 s。
