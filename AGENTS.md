# AGENTS.md

写给在本仓库工作的 AI 编码助手。

本文件是**唯一事实来源**：`CODEBUDDY.md` 里只有 `@AGENTS.md`，所以改这个文件，不要改那个。

## 项目

Electron 桌面应用（番茄钟 + 看板 + 桌面活动追踪 + 统计）。
渲染层是 React 19 + Redux；主进程独占 SQLite（`better-sqlite3`）。
本地开发与测试需要 Node.js 24+，发布工作流需要 Node.js 26.13+（semantic-release 26）；pnpm 11（版本钉在 `packageManager` 里）。

## 开发流程

所有开发流程、人工确认点、skill 手动/自动调用分工、提交与审阅约定都在 `docs/workflow.md`。动手前先读它；**不越过人工确认点**，未获验收与合并/发布确认不进入下一步。

`/implement`、`/implement-spec` 已包含 TDD、提交与 `/code-review` 等内部步骤，按 skill 执行，不要在外面重复跑。

需求有歧义或关键信息缺失时，**先追问、后动手**：不确定要改什么就提问澄清，弄清楚之前不要开始改代码。

审阅判据见 `CODING_STANDARDS.md`，测试写法与本地验证范围见 `docs/testing.md`。

## 全局护栏

所有区域都必须遵守、且无法由工具自动检查的约束；违反会直接导致数据错误、功能损坏或明显卡顿。**区域特有的硬约束在各区域文档里**（见下方索引）。

- 渲染层不直接碰 SQLite，也不出现 Node 全局——文件系统路径和原生模块属于 `src/main`。
- 界面反馈与弹窗统一走 `feedback` 层与 `AppModal`，不要 import antd 的 `message` / `notification` / `Modal`。
- 新增或改动交互时：非 `<button>` 的可点击元素展开 `components/common/pressable.ts` 的 `pressable()`；只有图标或符号的控件带 `aria-label`，文案随状态变化一起改；输入控件必须有可访问名称（`aria-label` 或关联的 `label`，`placeholder` 不算）；不移动焦点的结果或状态变化用 `role="status"` 或 feedback 的 `alert` 播报；焦点必须可见，不要用 `outline: none` 抹掉 `GlobalStyle` 的焦点环而不留 `:focus-visible` / `:focus-within` 替代。细则见 `docs/architecture/renderer.md` 的「可访问性」。

## 区域索引

领域细节与各区域硬约束都在 `docs/architecture/`。动手前按索引读对应那份；一处内容只写一次。

| 你在改…                                                                                                   | 先读                                                                                         |
| ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 开发流程、提交信息、审阅顺序、人工确认点、skill 调用、产出归档                                        | `docs/workflow.md`                                                                           |
| 审阅判据与机械约束候选                                                                                     | `CODING_STANDARDS.md`                                                                        |
| 打包、构建工具链、CI、更新通道、发布说明、依赖安装                                                         | `docs/architecture/build-release.md`                                                         |
| 主进程启动、IPC、preload、弹窗与提示、feedback 层                                                          | `docs/architecture/process-ipc.md`                                                           |
| SQLite、repository、迁移、只读扫描                                                                         | `docs/architecture/data.md`                                                                  |
| 日志、错误上报、崩溃页                                                                                     | `docs/architecture/diagnostics.md`（文件表在 `docs/logging.md`）                             |
| Redux 结构、页面清单、主题、悬停提示、可访问性、渲染性能、看板配色、标题栏更新 chip、托盘与主计时盘进度     | `docs/architecture/renderer.md`                                                              |
| 窗口档位、托盘行为、页面卸载、今日统计收起、关闭动画                                                       | `docs/architecture/window-modes.md`                                                          |
| 看板虚拟化、拖拽、卡片渲染、标签胶囊                                                                       | `docs/architecture/kanban.md`                                                                |
| 删除、隐藏、会话归属、卡片移动、数据检查修复                                                               | `docs/architecture/kanban-data.md`                                                           |
| 设置页布局、滑块、窗口不透明度、数据管理进行中反馈                                                         | `docs/architecture/settings.md`                                                              |
| 计时、活动追踪、会话落库、时长聚合、提示音                                                                 | `docs/architecture/session.md`                                                               |
| 写测试                                                                                                     | `docs/testing.md`                                                                            |
| 界面文案                                                                                                   | `docs/i18n.md`                                                                               |
| skill 配置（issue tracker / triage 标签 / 领域文档）                                                       | `docs/agents/`                                                                               |
| 领域术语                                                                                                   | `GLOSSARY.md`                                                                                |
| 架构决策                                                                                                   | `docs/adr/`                                                                                  |

## 常用命令

完整脚本清单在 `package.json`。常用与非显然的命令：

```powershell
pnpm                                # 安装；postinstall 重建原生模块（electron-builder install-app-deps）
pnpm start                          # webpack 主进程 watch + 渲染层 dev server，端口 :2003；不会自己拉起 Electron
npx electron .                      # 第二个终端启动；首次运行会下载 Electron
pnpm typecheck                      # tsc --noEmit -p tsconfig.json
pnpm lint                           # eslint src/**/*.{ts,tsx} test/**/*.{ts,js}
pnpm test                           # jest；单文件 pnpm test <路径>，按名 pnpm test -t "<name>"
```

团队工作流：`/init` 仍会写 `CODEBUDDY.md`；跑完之后把内容挪进本文件，并恢复 `@AGENTS.md` 存根。

生产构建 / 打包（打包细节见 `docs/architecture/build-release.md`）：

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

## Agent skills

工程类 skill（`/to-tickets`、`/to-spec`、`/grill-with-docs` 等）从 `docs/agents/` 读这几份配置，不要另立约定。哪个 skill 只能由用户手动调用、哪个 agent 可以自动触发，见 `docs/workflow.md` 的「Skill 调用分工」。

### Issue tracker

issue 和 spec 是 `.scratch/<feature-slug>/` 下的 markdown 文件，不是 GitHub Issues。见 `docs/agents/issue-tracker.md`。

### Triage labels

五个角色标签名原样使用：`needs-triage`、`needs-info`、`ready-for-agent`、`ready-for-human`、`wontfix`。见 `docs/agents/triage-labels.md`。

### Domain docs

单上下文：根目录 `GLOSSARY.md` + `docs/adr/`，文件不存在时静默跳过。见 `docs/agents/domain.md`。

## 维护本文件

把这里当作需要验证的声明：依赖某条命令、路径或行为前先对着 `package.json`、配置文件或源码核对。发现说法错了或不完整时，在同一次改动里更新对应文件，优先改原条目而不是在后面补注记。

新增内容按归属放：流程 / skill 配置 → `docs/workflow.md`；区域细节与约束 → `docs/architecture/`；审阅判据 → `CODING_STANDARDS.md`；测试 → `docs/testing.md`；术语 → `GLOSSARY.md`；决策 → `docs/adr/`。本文件只保留全局护栏、导航与环境事实；机械可检查的规则优先转成 lint/CI。
