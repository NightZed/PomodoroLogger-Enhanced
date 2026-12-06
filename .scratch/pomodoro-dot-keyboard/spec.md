# 番茄圆点的键盘入口

Status: draft（2026-12-06 记录，未排期）

## 缺陷

`Timer/PomodoroNumView.tsx:174-200` 的 `Dot` 是可点击的非按钮元素：

- `:180` `role="img"`，`:181` 用 `aria-label` 报出时间（+ 效率）；
- `:186` 点击处理在 `<svg>` 根上，`:179` `focusable="false"`；
- 没有 `tabIndex`，也没有 Enter/Space 转发。

键盘用户完全打不开记录详情（桑基图）；屏幕阅读器把它读成图片，也不会提示可操作。

鼠标路径正常：`onClick` → `chooseRecord(record)`。

违反 `AGENTS.md` 硬约束「非 `<button>` 的可点击元素（图标、圆点、状态切换）展开
`components/common/pressable.ts` 的 `pressable()`」，`docs/architecture/renderer.md`
的可访问性一节同款。`pressable()` 给 `role="button"`、`tabIndex=0`、
`data-pressable`（走 `GlobalStyle` 的统一焦点环）以及 Enter/Space 转发。

## 影响面（已核对）

只有传了 `chooseRecord` 的调用点可点，其余圆点保持只读，`role="img"` 是对的：

| 调用点                                | 场景                                   | 圆点数量             |
| ------------------------------------- | -------------------------------------- | -------------------- |
| `Timer/Timer.tsx:2087`                | 「今日番茄」                           | 当天全部，可能几十个 |
| `History/History.tsx:597`             | 历史页选中日期的番茄                 | 该日全部             |
| `SessionEditor/SessionEditor.tsx:652` | 卡片番茄 / 未挂卡的番茄 / 无项目的番茄的每一行 | 每行一个             |

- `SessionEndingMask` 不传 `chooseRecord`，不受影响。
- `PomodoroDot`（徽章）不可点，不在范围。

**测试同步成本**：`Timer/Timer.test.tsx` 有 9 处
`getAllByRole('img', { name: /^\d{2}:\d{2}$/ })`（`:757/768/779/787/804/814/827/835/846`）；
`SessionEditor.test.tsx` 与两份面板测试用 `getByRole('img', { name: '09:00' })`
找可点圆点。改 role 后都要换查询——顺手把「数圆点个数」的断言改成按名称取某一条，
数量随数据变化，不是行为。

## 候选方案

**A. 全部套 `pressable()`**

- 每个可点圆点变成 `role="button"` + `tabIndex=0`。
- 语义最直接，实现最小。代价是 Tab 顺序：Timer 今日列表几十个圆点，从搜索框走到
  其它控件要按几十次 Tab。

**B. 每组圆点做 roving tabindex（推荐）**

- 一组圆点只有一个 `tabIndex=0`，其余 `-1`；左右方向键在组内移动，Enter/Space
  打开当前焦点那条。Tab 进出整组只花一次。
- 需要新增一个组级容器持有焦点状态；`Dot` 仍是 `React.memo`，只多两个标量 props
  （`tabIndex`、`onKeyDown`），不会让倒计时每秒重渲染整组。
- 实现与测试成本最高，但只有它能同时满足「键盘可达」与「Tab 顺序不随番茄数增长」。

**C. 圆点只留给鼠标，键盘入口放到列表**

- 历史页与 Timer 各自已有「管理」类入口，但那只能进会话列表，拿不到**单条记录**
  的桑基图；除非在列表里再加一列入口，否则键盘用户仍缺能力。改动分散，收益最低。

## 验收

- Tab 能到达每个可点圆点，Enter/Space 打开与点击相同的那条记录。
- 焦点可见：走 `GlobalStyle` 的统一焦点环（`data-pressable`），不要为了去掉 SVG
  的原生边框写 `outline: none` 而没有替代。
- Tab 顺序不随当天番茄数线性增长（选 B 时）。
- 鼠标行为不变；`aria-label` 的时间/效率文案不变（Hint 与读屏共用）。
- `SessionEndingMask` 的圆点仍是 `role="img"`。

## 待决策

- 选 A 还是 B。B 的组边界是「一个 `PomodoroNumView` 实例」，还是按视图分组
  （例如 Timer 的今日圆点全组一个 Tab 位）？
- 选中 B 时，方向键是否需要在两组之间穿越（目前没有其它同类组件可参照）。
