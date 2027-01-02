# 截图功能退役

Status: resolved

## Problem Statement

周期截图是一个尚未完成、且已对用户退役的功能（`src/renderer/screenshotSupport.ts` 的注释写明：截图会被采集、写入磁盘并把路径存进会话记录，但没有任何 UI 展示它们，采集路径在超时时还会留下 `<video>` 与活动的 `MediaStream`；打包构建不显示开关、也不执行旧版本遗留的开关值，只有开发构建保留它，留给后续显示侧工作）。

用户已决定把原计划「后期陆续删除」的退役工作提前到现在，原因包括：

- 代码横跨 renderer 监控、main IPC / 文件系统、preload、数据库 schema / 文档字段、设置项、i18n 文案与 2 个专门测试文件及若干测试用例，却没有任何面向用户的价值。
- 它给测试带来持续的维护成本：`screenshot` 套件在 happy-dom 全量评估中是 7 个未通过套件之一（`HTMLMediaElement.srcObject` 类型校验导致 worker 崩溃、3 个用例未运行），保留退役功能会阻碍后续测试环境迁移。
- 它让数据目录、日志文档、设置文档里保留着已退役功能的描述。

## Solution

完整移除周期截图功能：

- 删除截图采集、截图可用性判断、活动窗口监控中的截图定时与调用、会话记录中的 `screenshots` 字段与 `screenshotPaths`、丢弃会话时的截图文件清理调用。
- 删除 main 进程中保存截图、删除截图、桌面捕获源三类 IPC 事件及其参数校验、preload 暴露、文件写入/删除辅助函数；保留「删除全部用户数据」对遗留 `screenshots` 目录的清理（通用 `clearUserFiles` 路径），不再创建或维护空的 `screenshots` 目录。
- 删除设置中的 `screenShotInterval` 状态、默认值、持久化 action、设置页截图开关与重启提示文案、中英文 i18n 相关 key。
- 数据库 schema 与会话文档映射不再定义或写入 `screenshots` 字段；不主动删除旧数据库已有的列与旧 `doc` 字段，也不删除磁盘上已有的旧截图文件。
- 删除专门测试与既有测试中的截图用例/断言；保留其余行为与测试；更新设置文档、数据目录/日志文档与测试规范中涉及截图的说明。

退役后：开发构建与打包构建都不再有截图开关、不采集截图、不调用相关 IPC；升级用户的旧 `screenShotInterval` 值不再产生任何效果；现有会话记录、活动追踪、计时、看板、统计与其他设置保持不变。

## User Stories

1. 作为用户，我希望应用不再提供周期截图（开发构建也不再显示开关、不再采集），以便不保留一个半成品功能。
2. 作为升级用户，我希望设置里遗留的 `screenShotInterval` 值不再触发截图采集，以便退役对所有构建一致生效。
3. 作为用户，我希望应用不会主动删除磁盘上已有的旧截图文件，除非我自己使用「删除全部用户数据」，以便退役不擅自丢弃用户数据。
4. 作为用户，我希望「删除全部用户数据」仍然清理遗留的 `screenshots` 目录，以便该操作名副其实。
5. 作为用户，我希望会话记录、活动追踪、计时器、看板、历史统计和其他设置不受影响，以便退役不带来回归。
6. 作为维护者，我希望删除截图采集、桌面捕获源查询、保存/删除截图 IPC、文件写入与删除辅助函数，以便没有死代码和过时接口。
7. 作为维护者，我希望删除 `screenShotInterval` 的状态、默认值、设置页开关、设置持久化与重载逻辑以及中英文文案，以便不留没有入口的配置。
8. 作为维护者，我希望新库不再创建 `screenshots` 列，新会话不再写入该字段，同时旧库的列与旧数据保持可读，以便退役不需要高风险的数据迁移。
9. 作为维护者，我希望启动时不再创建空的 `screenshots` 目录，以便数据目录只包含仍在使用的数据。
10. 作为维护者，我希望删除专门测试并调整涉及截图断言的既有测试，同时保留同一文件中与截图无关的行为断言，以便测试套件反映真实功能面。
11. 作为审阅者，我希望本次退役不新增测试 seam、不删除无关测试、不放宽断言、不改全局测试超时，以便改动干净且可审阅。
12. 作为后续 happy-dom 全量迁移的实施者，我希望 `screenshot` 套件及其 `srcObject` 差异消失，以便全量迁移少一类障碍。
13. 作为贡献者，我希望设置文档、数据目录/日志文档与测试规范中的截图说明与代码现状一致（历史评估记录除外），以便不留下过时描述。
14. 作为升级用户，我希望旧版本已经配置好的其他设置（提示音路径、壁纸、主题等）不受影响，以便退役只影响截图相关字段。

## Implementation Decisions

- **功能移除范围（按层）**：
  - **renderer 监控层**：删除截图采集模块与 `screenshotSupport` 可用性判断模块；活动窗口监控去掉截图间隔、截图定时器、`shouldTakeScreenshot` 标志与 `getScreen` 调用，监听回调只保留窗口信息参数；会话记录器去掉 `screenshots` 写入、`PomodoroRecord.screenshots` 类型字段、`screenshotPaths` getter 与暂停期间迟到截图的丢弃逻辑；`Monitor` 构造函数去掉截图间隔参数、间隔校验与相关字段；`Monitor.discard` 仍会停止/清空记录，但不再删除截图文件；会话管理器去掉 `deleteScreenshots` 转发封装，「删除全部用户数据」继续调用 `window.api.clearUserFiles()`。
  - **main 进程**：删除 `SaveScreenshot` / `DeleteScreenshots` / `DesktopSource` 三个 IPC 事件、handler、preload 绑定、`WindowAPI` 类型与 `DesktopSourceInfo` 类型；删除 `assertScreenshotDataUrl` / `assertScreenshotPaths` 参数校验；删除 `saveScreenshot` / `deleteScreenshots`；`desktopCapturer` 以及仅用于桌面捕获源的 `screen` 用法按实际引用清理（`screen` 的其它用途保留）。保留 `ClearUserFiles` IPC / preload 绑定，但 `clearUserFiles` 的语义改为「删除遗留的 `screenshots` 目录（如果存在），不重建」。
  - **文件与目录**：`screenshotDir` 不再在启动时创建；保留指向数据目录下 `screenshots` 的遗留路径概念仅供 `clearUserFiles` 清理使用（实现可保留常量或内联，注释说明是历史遗留）；`openDataDir` 及其文档注释不再声称数据目录包含截图。
  - **设置与状态**：`screenShotInterval` 从 `TimerState` 类型、`defaultState`、可空设置/可更新键/设置页 UI 状态列表、`fetchSettings` 关键字映射及打包版丢弃逻辑、`setScreenShotInterval` action 与 reducer case、settings 重置逻辑中移除；设置页移除截图开关、`screenshotAvailable` 判断与 `screenshotRestart` 提示；中英文 i18n 删除 `settings.notification.screenshot`、`settings.notification.screenshotHint`、`setting.screenshotRestart`（按实际 key 归属）。
  - **数据库与文档映射**：`sessionSpec` 与建表 DDL 移除 `screenshots` 字段/列；不执行 `ALTER TABLE ... DROP COLUMN`，不清理旧 `doc` JSON 中的旧 `screenshots` 字段；旧库中已有的 `screenshots` 列和值保持原样；新会话不再写入该列/字段；旧库上继续读写其它字段时必须正常。
  - **注释与文档**：更新 `src/config.ts` 中关于截图间隔在开发环境缩放的说明（该特殊用例随 `setScreenShotInterval` 删除）；更新会话管理、repository/schema 中提及 screenshots 的注释；更新 `docs/architecture/settings.md`（可空设置列表去掉 `screenShotInterval`）、`docs/logging.md`（数据目录说明去掉 `screenshots`，并注明旧版本可能遗留该目录）、`docs/testing.md` 中 happy-dom 评估记录关于 `screenshot` 套件的注记（说明该套件已随功能退役删除，不重写历史数据）。
- **不迁移旧数据**：不删除用户磁盘上的旧截图；不删除旧库列/旧字段；不清除 settings 表里的旧 `screenShotInterval` 键（不读取、不生效）。只有在「删除全部用户数据」时清理遗留 `screenshots` 目录。
- **不改**：会话记录/活动追踪/计时/看板/统计/其他设置的业务行为；测试共享基建与超时配置（全局 `testTimeout` 保持 30 秒）；夹具/测试支撑对 `screenShotInterval` 的引用一并随类型清理。
- **验收标准**：
  - `pnpm typecheck && pnpm lint` 通过。
  - 受影响的测试套件通过，全量测试通过（专门截图测试文件删除；既有截图用例被移除或改写，其余用例数相应减少并记录前后数量）。
  - 仓库文本搜索确认功能代码、类型、IPC、i18n 文案、设置与相关文档不再有截图功能残留（`docs/testing.md` 历史评估段落与 `.scratch` 历史评估记录、通用「截图」字样的 issue 模板除外）。
  - 不新增任何截图替代逻辑或 UI。

## Testing Decisions

- 好的测试只测外部行为；本次是移除功能，不新增产品行为与测试 seam（沿用现有测试支撑）。
- **删除**：`src/renderer/monitor/screenshot.test.ts`、`src/renderer/screenshotSupport.test.ts`（整文件删除）。
- **调整既有测试**（保留文件内与截图无关的断言）：
  - 活动窗口监控：删除两条截图间隔/截图失败用例及对截图模块的 mock，保留轮询、启动幂等、无活动窗口忽略等用例。
  - 会话记录器：删除 `screenshots` 期望与迟到截图不写入的断言，保留时间聚合、切换、清理等用例。
  - 会话管理器：删除 `deleteScreenshots` 转发用例；保留 `deleteAllUserData` 用例（仍断言调用 `clearUserFiles`）。
  - 设置页：删除「Setting screenshot option」两个用例（开发构建显示开关、打包构建隐藏），并去掉测试 props 中的 `screenShotInterval`；`isPackaged` 如无其他用途同步清理。
  - 计时器 action：移除 `setScreenShotInterval` 相关断言与 `screenShotInterval` 持久化/回读列表项；删除「打包构建忽略已存截图间隔」用例（该行为随功能移除）；`Timer.test.tsx` 的 mock state 字段清理。
  - main IPC：删除 `saveScreenshot` handler 校验/调用的断言与 mock；`validate.test.ts` 删除截图校验断言。
  - 用户文件：删除写入/删除截图的用例；改为覆盖新语义——遗留 `screenshots` 目录在有旧文件时被 `clearUserFiles` 整体删除，且调用后目录不再存在（或不存在时调用不报错）。
  - `openDataDir.test.ts`：用例名/描述去掉 screenshots，断言保持不变。
  - 数据库 repository 测试：把两处用 `screenshots` 作为「完整文档保留未投影字段」的示例换成仍存在的字段（如 `efficiency` / `stayTimeInSecond` 等实际字段或不影响断言的 doc 字段），并确认新会话不再写入 screenshots 字段、旧 doc 额外字段仍可读取。
- **验证命令**：`pnpm typecheck`、`pnpm lint`；按影响面跑 `src/renderer/monitor`、`src/renderer/components/Setting`、`src/renderer/components/Timer`、`src/main` 相关套件；最终由 PR CI 全量 `pnpm test --ci` 确认。记录被删除/改写的用例与前后用例总数。

## Out of Scope

- happy-dom 测试环境迁移本身（另行 spec；本次只删除 `screenshot` 套件与相关差异）。
- 主动删除旧截图文件、旧数据库列或 `doc` 字段的数据迁移/清理工具。
- 其他设置项、基础功能、UI 或性能改造。
- 新增截图替代功能或展示界面。
- 修改 `.scratch/happy-dom-evaluation/`、`.scratch/happy-dom-migration-evaluation/` 的历史评估记录（两个目录已在 happy-dom 迁移收尾时删除，历史数据见 `docs/testing.md` 与 ADR 0002，原始报告可从 git 历史取），以及 GitHub issue 模板里的「screenshots」附件用语。

## Further Notes

- 当前功能事实（退役前）：`isScreenshotAvailable(isPackaged)` 仅打包构建返回 false（隐藏开关并丢弃旧设置值），开发构建返回 true；设置开关把 `screenShotInterval` 设为 5 分钟或 `undefined`；采集到的 JPEG 存到 `<dataDir>/screenshots/`；会话记录的 `screenshots` 类型为 `{ time: number; path: string }[]`；「删除全部用户数据」通过 `clearUserFiles` 清空该目录并重建。
- 与其它工作的关系：`.scratch/happy-dom-full-migration/spec.md` 已写明 `screenshot` 随截图退役移出调查范围；本 spec 先完成退役，可让 happy-dom 全量切换少处理一个失败套件。实现后建议同步检查该 spec/后续实现票中关于 `screenshot` 的表述是否仍需保留（`.scratch` 评估报告为历史记录不修改）。
- 关键实现注意点：旧库可能已有 `screenshots` 列（当前 `createSchema` 只做缺列补加、不做删列），删除 spec 字段后需确认 SQL 读写映射（列生成、doc 序列化/反序列化、`find` 返回完整 doc）在旧库与新库上都正确，且不报错；旧 settings 表里的 `screenShotInterval` 键不会加载到 `TimerState`。
- 参考代码位置（实现时核对）：`src/renderer/screenshotSupport.ts`、`src/renderer/monitor/`、`src/main/ipc/`、`src/main/userFiles.ts`、`src/main/config.ts`、`src/main/openDataDir.ts`、`src/main/preload.ts`、`src/main/db/schema.ts`、`src/renderer/components/Setting/Setting.tsx`、`src/renderer/components/Timer/action.ts`、`src/renderer/components/Timer/Timer.tsx`、`src/shared/i18n/en.ts`、`src/shared/i18n/zh.ts`、`docs/architecture/settings.md`、`docs/logging.md`、`docs/testing.md`。
- 涉及测试（约 13 个文件，其中 2 个整文件删除）：`src/renderer/monitor/screenshot.test.ts`、`src/renderer/screenshotSupport.test.ts`、`src/renderer/monitor/activeWinMonitor.test.ts`、`src/renderer/monitor/UsageRecorder.test.ts`、`src/renderer/monitor/sessionManager.test.ts`、`src/renderer/components/Setting/Setting.test.tsx`、`src/renderer/components/Timer/action.test.tsx`、`src/renderer/components/Timer/Timer.test.tsx`、`src/main/ipc/ipc.test.ts`、`src/main/ipc/validate.test.ts`、`src/main/userFiles.test.ts`、`src/main/openDataDir.test.ts`、`src/main/db/repository.test.ts`。

## Outcome

2027-01-02 完成周期截图功能退役。

- 删除 renderer 的截图采集与可用性判断模块及对应测试；活动窗口监控、会话记录器、`Monitor`、会话管理器不再有截图定时、`screenshots` 字段或删除截图封装。
- 删除 main 的 `SaveScreenshot` / `DeleteScreenshots` / `DesktopSource` IPC、参数校验、preload 绑定与类型、桌面捕获源与截图文件写入/删除逻辑；`ClearUserFiles` 保留为删除遗留 `screenshots` 目录（不重建），启动时不再创建该目录。
- 删除 `screenShotInterval` 设置（状态、默认值、action、reducer、重置、设置页开关与重启提示）与中英文三个截图 i18n key；会话 schema 与建表 DDL 不再定义 `screenshots` 列，旧库列/旧 `doc` 字段与磁盘旧截图不主动删除。
- 更新设置、日志/数据目录、会话、诊断、i18n 与测试规范文档；`docs/testing.md` 的 happy-dom 评估记录注明 `screenshot` 套件已随退役删除；`docs/architecture/data.md` 与 `session.md` 记录退役与旧数据保留策略。
- 评审修复：删除失去消费者的 `isPackaged`（`buildInfo`）桥接与测试、`Monitor.discard` 复用 `clear`、补充新库无 `screenshots` 列且新会话不写该字段的仓储测试、修正过时注释与文档引用。
- 验证：`pnpm typecheck` 与 `pnpm lint` 通过；受影响测试（`src/renderer/monitor`、`src/main`、Setting、Timer action/Timer）31 个套件 476 个用例全部通过；共删除 3 个测试文件（截图相关 2 个 + `buildInfo.test.ts`，共 8 个用例）与其他 10 个截图相关用例，新增 1 个仓储断言用例（预计全量用例数 1,822 → 1,805）。按 `docs/testing.md` 本地验证范围未在本地跑全量，交由 PR CI 确认。
