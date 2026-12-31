# 需求开发流程

本仓库人机协作的通用流程，适用于新功能、缺陷修复、重构与文档改动。阶段名保持敏捷通用，括注的 skill 名是当前安装的 `mattpocock/skills` 示例，仅作工具提示。

- 图例：矩形为阶段；双边框为人工决策 / 确认点；菱形为判断；虚线为按需触发的活动。
- 规模分流：小改动直接实现；中等改动可先写轻量 spec 再实现；大需求走完整流程。
- 人工确认点共有六处：立项决策、回答需求问题、确认 spec、确认 ticket 拆分、验收每票或改动、确认合并 / 发布。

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
    IMPL --> REV
    DIAG --> DEV

    DEV --> REV["/code-review<br/>Standards + Spec 两轴"]
    REV --> ACC[["人工：验收（小改动可跳过）"]]
    ACC -->|"不通过"| DEV
    ACC -->|"通过"| COMMIT["提交"]
    COMMIT --> PR["/pr 写 PR 正文（走 PR 时）"]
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
    DISC -->|"否"| REV["/code-review<br/>Standards + Spec 两轴"]
    REV --> PASS{"审阅通过？"}
    PASS -->|"否"| TDD
    PASS -->|"是"| ACC[["人工：验收当前 ticket"]]
    ACC -->|"不通过"| TDD
    ACC -->|"通过"| COMMIT["提交"]
    COMMIT --> MORE{"还有未完成的 ticket？"}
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
3. 若影响已经确认或已经完成的 ticket，重开并调整；已提交的提交按 git 约定处理——还没推送可以重写，已推送就新建提交。
4. 重新进入实现流程。

## skill 去向

- 进入主干：`triage`、`wayfinder`、`grilling` / `grill-with-docs`、`domain-modeling`、`prototype`、`research`、`to-questionnaire`、`to-spec`、`to-tickets`、`implement`、`implement-spec`、`tdd`、`codebase-design`、`diagnosing-bugs`、`improve-codebase-architecture`、`code-review`、`pr`、`handoff`、`retro`。
- 不进主干：`ask-matt`（流程路由辅助）、`grill-me`（`grilling` 的入口别名）、`setup-matt-pocock-skills`（仓库一次性配置）、`wait-what`（沟通澄清）、`teach`、`wizard`、`writing-for-agents`（不在需求实现链条上，按需使用）。
