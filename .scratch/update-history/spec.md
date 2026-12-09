# 更新内容页

Status: implemented（2026-12-09，待审阅/提交）

## 背景

自动下载上线后，更新说明弹窗每版本只自动弹一次；关掉后 chip 在下载中不可点、完成态只弹会话确认，应用内没有再看说明的入口，用户只能去 GitHub 发布页。需要一个常驻入口，把「最近一次检查到的版本说明」留在应用里。

## 目标

- 设置-关于新增「更新内容」入口，打开弹窗显示缓存下来的版本说明。
- 每次检查结果（发现新版本或已是最新）都把 electron-updater 拿到的 `UpdateInfo` 写入缓存，只保留最新一条，覆盖写。
- 页面打开时只读本地缓存，**不请求 GitHub**；没有缓存就显示空状态 + 打开发布页。
- 未打包构建（开发 / 绿色版）入口照常显示、同样读缓存，但那里不会产生缓存（更新检查被跳过），实际看到的是空态。

## 非目标

- 不做版本历史列表，不请求 GitHub Releases API，不做滚动追加、分页、无限滚动。
- 不做缓存过期、多版本保留、离线队列。
- 不改更新说明弹窗（`UpdateDialog`）的行为。

## 决策记录

1. **页面只有一条**：缓存最新一次检查的版本。跨多个版本时看不到中间版本，这是为「不碰网络、不做缓存策略」付出的代价。
2. **只存一条**：`localStorage` 键 `pl-update-notes`，每次检查覆盖。与 `pl-update-prompted-version` 同一机制，不引 DB 迁移。
3. **只读本地**：打开弹窗不发请求，因此必然秒开、离线可用；没有缓存就是空态。
4. **必须补 `not-available` 的 notes**：现在该事件只发文案字符串，而「已是最新版本」是最常见的场景——不补的话，页面在最常见的情况下永远空着。
5. **版本标签只在相等时标「当前版本」**：缓存版本与 `pkg.version` 相等才敢标；不等时只显示版本号，避免用户已通过退出安装升级后标签说错。
6. **`not-available` 载的是远端最新发布版本**：正常情况下它等于运行版本；本地版本高于发布版本（自建构建）时内容会是较旧的一份，页面只如实显示版本号，不猜、不额外请求。

## 数据

```ts
// src/renderer/components/updateNotesCache.ts
export type CachedReleaseNotes = {
    version: string;
    /** 可能是 undefined：latest.yml 没写说明时，页面显示空说明文案。 */
    releaseNotes?: string;
};
```

- 写入点：`UpdateController` 收到 `update-available` 或 `update-not-available` 时。
- 读取点：`UpdateNotesDialog` 挂载／打开时。
- 存储不可用（隐私模式）时失败静默：页面显示空态，不影响检查与下载。

## 主进程改动

`update-not-available` 的 payload 从文案字符串改为 `UpdateInfoPayload`（`toUpdateInfoPayload(info)`），与 `update-available` 对齐：

- `src/main/AutoUpdater.ts` 的 handler 改一处；`this.state` 仍置 `null`（没有可用更新，chip 不该有状态）。
- `src/main/ipc/type.ts` 的 `onUpdateNotAvailable` 签名改为 `(info: UpdateInfoPayload) => void`。
- `Setting.tsx` 的 `onNotAvailable` 不读参数，行为不变；设置页的「已是最新版本（vX）」文案来自 `UpdateCheckState`，不受影响。

## 页面

- **形态**：`AppModal`，宽 680px（与更新说明弹窗一致），标题「更新内容」，副标题显示缓存版本（等于当前版本时追加「当前版本」）。
- **正文**：复用 `UpdateDialog` 的 `ReleaseNotes` 排版（抽成共享组件），内部滚动、可聚焦，长说明不会撑高弹窗。
- **版本标题**：`stripVersionHeading` 同样复用，避免和弹窗标题重复。
- **footer**：左侧 `关闭`，右侧链接 `查看完整更新内容`（跳 GitHub releases 页面）。缓存只有一条，完整历史只能在发布页看，这个链接是出口。
- **空状态**：`还没有检查到更新内容` + 同一条 `查看完整更新内容` 链接。没有 notes 但有版本时，显示版本号与 `此版本没有提供更新说明`。
- **延迟到达**：打开时没有缓存，但检查尚未结束时，弹窗订阅 `update-available` / `update-not-available`，结果到达后直接填充，不用关掉重开。

## 入口

- 设置-关于的卡片里新增 `LinkRow`「更新内容」，位置在更新状态行下方、发布页面之上。
- 点击只打开弹窗，不触发新的检查（进入关于页已经检查过）。

## 文案

| 键                        | 中文                                     | 英文                                                    |
| ------------------------- | ---------------------------------------- | ------------------------------------------------------- |
| `settings.about.whatsNew` | 更新内容                                 | What's new                                              |
| `update.notesTitle`       | 更新内容                                 | What's new                                              |
| `update.notesCurrent`     | 当前版本                                 | Current version                                         |
| `update.notesEmpty`       | 还没有检查到更新内容                     | No update details yet                                   |
| `update.notesEmptyHint`   | 检查到新版本后，这里会显示它的更新说明。 | Once a version is found, its release notes appear here. |
| `update.notesMissing`     | 此版本没有提供更新说明。                 | This version has no release notes.                      |
| `update.notesFull`        | 查看完整更新内容                         | View full release notes                                 |
| `update.close`            | 关闭                                     | Close                                                   |

- 「完整更新内容」与现有 `update.downloadFromGithub` 指向同一个发布页，但文案不同：这里不是下载入口，不要写成「从 GitHub 下载」。

## 代码落点

| 文件                                                | 改动                                                            |
| --------------------------------------------------- | --------------------------------------------------------------- |
| `src/main/AutoUpdater.ts`                           | `not-available` 发 `toUpdateInfoPayload(info)`                  |
| `src/main/ipc/type.ts`                              | `onUpdateNotAvailable` 参数类型                                 |
| `src/main/preload.ts`                               | 同上                                                            |
| `src/renderer/components/updateNotesCache.ts`（新） | 读写 `pl-update-notes`，容错                                    |
| `src/renderer/components/UpdateNotes.tsx`（新）     | `ReleaseNotes` 排版、`stripVersionHeading`、`UpdateNotesDialog` |
| `src/renderer/components/UpdateDialog.tsx`          | 改用共享的 `ReleaseNotes` 与 `stripVersionHeading`              |
| `src/renderer/components/UpdateController.tsx`      | 收到 available / not-available 时写缓存                         |
| `src/renderer/components/Setting/Setting.tsx`       | 关于页「更新内容」行 + 弹窗开关                                 |
| `src/shared/i18n/{zh,en}.ts`                        | 新文案                                                          |

## 测试

- `AutoUpdater.test.ts`：`update-not-available` 的事件 payload 是完整 info（含 `releaseNotes`），不再是字符串。
- `updateNotesCache.test.ts`：写入后读回同一条；覆盖旧版本；`localStorage` 抛错或值损坏时返回 `null`。
- `UpdateController.test.tsx`：`available` 与 `not-available` 都会写缓存；已有的下载/错误行为不变。
- `UpdateNotes.test.tsx`：有缓存显示版本与说明；版本等于当前时标「当前版本」；无缓存显示空态与发布页按钮；挂载后收到 `not-available` 能填充；说明缺失显示「没有提供更新说明」。
- `Setting.test.tsx`：关于页有「更新内容」行，点击后弹窗出现。

## 验收

- 已是最新版本时，进入关于页、点「更新内容」，能看到当前版本的说明。
- 发现新版本时，弹窗显示的是新版本说明。
- 关掉说明弹窗后仍可从关于页再次阅读同一条内容。
- 断网时页面照常打开（读缓存），无网络请求。
- 从未检查过（或缓存被清）时是空态，带发布页按钮。
- 未打包构建照常打开入口；那里没有更新检查，所以通常是空态。

## 实现拆分

- [x] 01 主进程：`not-available` 发完整 info；改类型与 preload；补测试。
- [x] 02 缓存：`updateNotesCache` + 控制器写入 + 测试。
- [x] 03 弹窗：抽出共享 `ReleaseNotes`，实现 `UpdateNotesDialog` + 测试。
- [x] 04 入口与文案：关于页行、i18n；测试。
- [x] 05 文档与验证：`settings.md` / `process-ipc.md`、spec 勾选、typecheck / lint / 受影响测试。
