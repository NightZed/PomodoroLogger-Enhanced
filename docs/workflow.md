# 需求开发流程

本仓库人机协作的通用流程，适用于新功能、缺陷修复、重构与文档改动。括注的 skill 名是当前安装的 `mattpocock/skills` 提供的对应 skill。

- 图例：矩形为阶段；双边框为人工决策 / 确认点；菱形为判断；虚线为按需触发的活动。
- 规模分流：小改动直接实现；中等改动可先写轻量 spec 再实现；大需求走完整流程。
- 人工确认点共有六处：立项决策、回答需求问题、确认 spec、确认 ticket 拆分、验收每票或改动、确认合并 / 发布。agent 不得越过人工确认点。
- 节点只编排各 skill 与人工确认点；skill 已包含的内部步骤（如 `/implement` 的 TDD、提交、`/code-review`）不重复执行。

## 图 1：主流程

```mermaid
flowchart TD
    IN(["需求 / 想法 / 缺陷 / 改动请求"]) --> SRC{"入口"}
    SRC -->|"外部 issue / PR"| TRIAGE["/triage<br/>分类 · 验证 · 写 agent-ready brief"]
    SRC -->|"超大 / 模糊需求"| WAY["/wayfinder<br/>决策地图逐条解决"]
    TRIAGE --> KIND{"改动类型"}
    WAY --> KIND
    SRC -->|"普通"| KIND

    KIND -->|"新功能 / 大改动"| GATE[["人工：立项决策"]]
    KIND -->|"大重构 / 技术债"| ARCH["/improve-codebase-architecture<br/>扫描深化机会 + 选目标"]
    ARCH --> GATE
    KIND -->|"缺陷"| DIAG["/diagnosing-bugs<br/>定位根因 + 写失败测试"]
    KIND -->|"小 / 中等改动<br/>文档 · 配置 · 小重构 · 清晰小功能"| DEV["实现（TDD /tdd）<br/>中等可先写轻量 spec"]

    GATE --> GRILL["需求澄清<br/>/grill-with-docs（含 grilling + domain-modeling）"]
    GRILL -.->|"视觉不确定"| PROTO["/prototype"]
    GRILL -.->|"需外部事实"| RES["/research"]
    GRILL -.->|"需他人提供信息"| QUES["/to-questionnaire"]
    PROTO --> GRILL
    RES --> GRILL
    QUES --> GRILL
    GRILL --> A1[["人工：回答需求问题"]]
    A1 --> SPEC["定稿 /to-spec"]
    SPEC --> A2[["人工：确认 spec"]]
    A2 --> TICKETS["拆票 /to-tickets"]
    TICKETS --> A3[["人工：确认 ticket 拆分"]]
    A3 --> IMPL["逐票实现（细节见图 2）<br/>/implement 或 /implement-spec"]
    IMPL --> A4[["人工：验收每票或整体改动"]]
    A4 --> PR["/pr 写 PR 正文（走 PR 时）"]
    DIAG --> DEV

    DEV --> COMMIT["提交"]
    COMMIT --> REV["/code-review<br/>Standards + Spec 两轴"]
    REV -->|"不通过"| DEV
    REV --> ACC[["人工：验收（小改动可跳过）"]]
    ACC -->|"不通过"| DEV
    ACC -->|"通过"| PR
    PR --> CI{"CI 通过？"}
    CI -->|"否"| DEV
    CI -->|"是"| A5[["人工：合并 / 发布确认"]]
    A5 --> MERGE["合并 master<br/>semantic-release 发布"]
    MERGE --> RETRO["/retro 复盘（可选）"]
    RETRO --> END(["迭代结束"])
```

## 图 2：逐票实现与需求变更回路

图 1 中 `IMPL` 节点的展开。

```mermaid
flowchart TD
    START(["进入实现阶段<br/>spec 与 tickets 已确认"]) --> MODE{"实现方式"}
    MODE -->|"整份 spec 一次做完"| IS["/implement-spec<br/>集成分支 · 并行子代理<br/>内部 /tdd，完成后统一 /code-review"]
    IS --> DONE(["进入集成 / CI"])

    MODE -->|"逐票推进"| ONE["取下一张 ticket<br/>/implement 或普通对话"]
    ONE --> TDD["/tdd 红 → 绿 → 重构<br/>设计参考 codebase-design"]
    TDD --> DISC{"实现中发现：<br/>需求或之前的 ticket 要改？"}
    DISC -->|"否"| COMMIT["提交（/implement 自动提交）"]
    COMMIT --> REV["/code-review<br/>Standards + Spec 两轴"]
    REV --> PASS{"审阅通过？"}
    PASS -->|"否"| TDD
    PASS -->|"是"| ACC[["人工：验收当前 ticket"]]
    ACC -->|"不通过"| TDD
    ACC -->|"通过"| MORE{"还有未完成的 ticket？"}
    MORE -->|"是"| ONE
    MORE -->|"否"| DONE

    DISC -->|"是：需求变更"| CH[["人工：确认变更范围"]]
    CH --> REVISE["修订需求文档<br/>/grill-with-docs → /to-spec → /to-tickets"]
    REVISE --> AFFECT{"影响已确认或已完成的 ticket？"}
    AFFECT -->|"否"| ONE
    AFFECT -->|"是"| REOPEN["重开受影响 ticket<br/>已提交的按 git 约定处理"]
    REOPEN --> ONE

    BUG["实现中遇到意外缺陷 → /diagnosing-bugs"] -.-> TDD
    HAND["跨会话交接 → /handoff"] -.-> ONE
```

**变更回路要点**

实现 ticket 时发现已确认的需求或之前的 ticket 需要修改，不要直接改代码，也不要悄悄改 spec：

1. 暂停当前 ticket，由人工确认变更范围。
2. 回到需求文档：`/grill-with-docs` 澄清 → `/to-spec` 修订 spec → `/to-tickets` 更新受影响的 ticket。
3. 若影响已经确认或已经完成的 ticket，重开并调整；已提交的提交按下方「提交信息与 git 约定」处理——还没推送可以重写，已推送就新建提交。
4. 重新进入实现流程。

## Skill 调用分工

skill 的 `disable-model-invocation` 决定谁可以触发。**只能手动调用的**必须由用户输入 `/name`，agent 不得自动调用，到了流程图对应阶段提醒用户调用；**可由 agent 自动触发的**在流程中由 agent 直接调用。

| 只能由用户手动调用 | 说明 |
| --- | --- |
| `/triage`、`/wayfinder`、`/grill-with-docs`（`/grill-me` 是入口别名）、`/to-questionnaire`、`/to-spec`、`/to-tickets`、`/implement`、`/implement-spec`、`/improve-codebase-architecture`、`/handoff`、`/retro`、`/ask-matt`、`/wait-what`、`/teach`、`/setup-matt-pocock-skills` | 入口或阶段决策，用户调用 |

| 可由 agent 自动触发 | 说明 |
| --- | --- |
| `/tdd`、`/code-review`、`/diagnosing-bugs`、`/grilling`、`/domain-modeling`、`/codebase-design`、`/prototype`、`/research`、`/pr` | 阶段内工具，按流程图调用；`/wizard`、`/writing-for-agents` 不在主干，按需自动使用 |

不在主干流程里、也不进阶段内工具表的：`/ask-matt`（流程路由辅助）、`/grill-me`（`grilling` 的入口别名）、`/setup-matt-pocock-skills`（仓库一次性配置）、`/wait-what`（沟通澄清）、`/teach`。

## 实现、审阅与提交

`/implement`、`/implement-spec` 已经包含各自的内部流程，执行时不要在外面重复跑：

- `/implement` 已包含：改动行为前调用 `/tdd`、完成后提交当前分支、再调用 `/code-review` 审阅本次会话的提交、修复后追加提交。图 2 中这些节点是对 skill 内部步骤的展开展示，不是要再执行一遍。
- `/implement-spec` 已包含：新建集成分支；每个 ticket 由独立子代理在各自的 worktree / 分支上实现（内部做 `/tdd`）并提交，完成后合并回集成分支；全部完成后统一对集成分支跑 `/code-review`，问题由一个子代理统一修复；若 issue tracker 按 PR 收尾或用户要求，首次合并后开 draft PR，最后改写 PR 正文并标为 ready，否则按 issue tracker 方式收尾 ticket 并清理 worktree。

仓库只补充 skill 没有的约定：

- **人工验收**在审阅通过后进行，通过才进入下一张 ticket；`/implement-spec` 完成后仍要人工验收整体改动。
- 未获人工验收、合并 / 发布确认，不进入下一步（六处人工确认点）。

本地验证范围与全量测试时机见 `docs/testing_standards.md`「本地验证范围」。

## 提交信息与 git 约定

- 提交信息必须符合 Conventional Commits（commitlint）；`type` 和 `scope` 保持英文小写（`fix(timer): …`）。
- `type` 决定 semantic-release 的版本号：用户可感知的改动才用 `feat` / `fix` / `perf`（`feat` minor，其余 patch）。内部重构、测试、文档、构建、依赖用 `refactor` / `test` / `docs` / `chore` / `build` / `ci`——这些默认 hidden，不进发布说明。把内部改动写成 `fix` 会让用户读到一条看不懂的「修复」，下次发布还会再出现一次。
- 发布说明的每条只有 `type(scope): subject` 一行——generator 不渲染正文（`.releaserc.json`），这一行就是用户最终读到的全部。subject 写「在哪个界面、发生了什么变化、用户能感知到什么」，不写「重载」「回传」「恢复状态」这类内部视角的说法；≤50 个汉字，一行读完，句末不加句号。
  正文首段写用户视角的结果（为什么改、改完是什么样），第二段起再写实现与取舍；`-` 列表只列具体改动点，不要用它替代首段。
- Husky + lint-staged 会对暂存文件跑 prettier 和 `eslint --fix`。
- 撤销未推送的提交要重写，而不是 revert：`git reset --soft <base>`（工作可丢弃时用 `git reset --hard`），然后重新提交想要的改动。
  `revert:` 不是 semantic-release 认识的类型，所以 revert 提交会往 changelog 里加一条发版根本不需要的记录，而被它抵消的那条又会留下来，描述一个已经不再发布的功能。
  `git status -sb` 会告诉你这些提交是否还在本地（`ahead N`）；一旦到了 `origin`，就什么都不要重写，改用新提交（需要时用 revert）。
- 刚提交完就发现 bug：还没推送时并进引入它的那条提交（HEAD 用 `commit --amend`，更早用 `rebase`），修复点写进该提交正文；不要新开一条「修上一条」——发布说明会多出「引入 + 修复」两条噪音，历史里也会留一个已知坏掉的中间状态。已推送就新建提交，类型按这次修复是否可感知选 `fix` 或 `chore`。

## 文档一致性异常

发现正在读取或引用的文档（含全局 skill 的指令）有重复、冲突、过时、不实、不完整或归属错误（内容有效但放错文档）时，必须在回复里指出涉及的文档与条目（小节或行），提醒更新：

- 与本次任务直接相关的，在同一次改动里修正。
- 与本次任务无关且暂不修的，追加一条到 `.scratch/doc-consistency/spec.md` 的「待处理」节：没有该文件就建，单文件即可，不拆票；每条一行写被指出的文档路径、小节或行与问题；并在提交信息里点一句指过去。修完后删掉该行，没有待处理条目时删目录（不另建归档，提交历史可查）。
- 本次改动中新引入的问题不记录，当时就改。
- skill 与项目文档冲突时不默认以哪方为准，按同样方式提醒并记录，由人决定在哪里写覆盖；已写进项目文档的覆盖以项目文档为准。

## 产出归档

`.scratch/` 只放**还没做完的**工作。已经做完、后面的人还会依赖的内容 → `docs/architecture/`（稳定事实）或 `docs/adr/`（决策记录）；`.scratch/` 清空即删目录。
