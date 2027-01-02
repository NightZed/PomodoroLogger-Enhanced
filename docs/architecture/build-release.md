# 打包、发版与依赖安装

> 改动构建产物、CI、更新通道或依赖安装行为前先读这里；打包、Babel / webpack 工具链、CI、更新通道与 pnpm 安装细节都在本文。

## 构建工具链

Babel 8（`babel-loader`）负责 webpack 和 Jest 里的全部转译。这里**没有** `ts-loader` / `ts-jest`：`typescript` 被别名到 `@typescript/typescript6`，因为 typescript-eslint 需要 TS 6 的 JS 编译器 API，而 `@typescript/native` 只提供类型检查用的 `tsc`。加一个依赖 TS 编译器 API 的 loader 会直接搞坏构建。

产物四个：`dist/main.js`（入口 `src/main/main.ts`）、`dist/preload.js`、`dist/worker.js`（子进程 worker）、`dist/app.js` + `dist/index.html`（渲染层）。只有 `.tsx` 会拿到 React 转换，所以 `preset-react` 一直限定在 `.tsx`——`.ts` 里的泛型箭头函数因此不会产生歧义。

原生 / 纯 ESM 模块（`better-sqlite3`、`get-windows`、`electron-updater`）在主进程构建里是 webpack `externals`，在 Jest 里通过 `jest.config.js` 的 `moduleNameMapper` / `transformIgnorePatterns` 打桩。

**webpack 不低于 5.114.3**：webpack 5.114 起默认 JS 压缩器从 Terser 换成了内置的 `jsMinify`（5.113 里只在 `futureDefaults` 下启用），5.114.0 ~ 5.114.2 确认过它有两处静默误编译，均已在上游修复：

1. React 19.3.1 的 `processUpdateQueue`——`UpdateState` 的 fallthrough 分支丢掉 `payload` 解包，HostRoot 的 `render()` 更新被当成空操作，生产包启动后渲染进程不报错、不提交任何 DOM，透明窗口看起来像「没有窗口」。上游 5.114.2（#24220，报告见 webpack#24314）修了这处。
2. `@rc-component/dialog` 的 `Dialog`——`onDialogVisibleChanged` 的 `if (newVisible) { focusDialogContent(); } else { doClose(); }` 在 `focusDialogContent` 被内联后丢掉花括号，压成 `if(e)if(!contains(...))focus();else doClose();`，外层 `else` 被错绑到内层 `if` 上。弹窗打开时焦点已自动落在弹窗内，内层条件为假，于是直接 `doClose()`：面板隐藏而遮罩的 `visible` 仍来自 `open`，表现为弹窗闪一下就消失、遮罩留在页面上（5.114.2 仍复现，dev 构建不压缩所以正常）。上游 5.114.3（#24356，报告见 webpack#24470）修了这处。

生产构建使用 webpack 默认压缩器（5.114.3 修复后已撤掉临时的显式 Terser 配置）。升级 webpack 后仍需构建生产包实测界面与弹窗（`pnpm build` 后跑 `pnpm start:prod`），不要只看构建成功，也不要用低于 5.114.3 的版本构建发布。

## 本地运行生产包

`pnpm start:prod` 会先经 `prestart:prod` 跑一次 `pnpm build`，再启动 Electron。release 构建每个 Electron profile 会拿单实例锁，所以不给独立 profile 的话，只要安装版开着，这次运行会立刻退出（`src/main/init.ts`）。

只有 Electron 的 profile 换了位置：SQLite 数据库仍在 `%APPDATA%\PomodoroLogger` 下（`src/main/config.ts`），也就是说这次运行读写的是和安装版同一份数据。下面这行 `$env:` 同时改掉数据目录（它在本 shell 会话剩余时间里一直生效）：

```powershell
pnpm start:prod -- --user-data-dir="$PWD/.local/prod-run"

$env:APPDATA = "$PWD/.local/prod-appdata"
pnpm start:prod -- --user-data-dir="$PWD/.local/prod-run"
```

## Linux AppImage

固定走新 static runtime：`build.toolsets.appimage: "1.0.3"`。

- runtime 静态链接 FUSE，产物不依赖宿主机的 `libfuse2`。
- electron-builder 会把全局 `compression: "maximum"` 映射成 zstd 而非 xz，因为旧 FUSE2 runtime（含 appimage.github.io 校验用的那个）只能挂载 zlib/zstd 镜像。
- 删掉这个字段会退回 legacy FUSE2 工具集，产物重新依赖 `libfuse2`，且 `maximum` 下 mksquashfs 会用 xz，导致这些环境报 `Squashfs image uses xz compression, this version supports only zlib, zstd`。
- 差分更新无需额外配置：`AppImage` target 构建后会把 blockmap 追加到产物尾部（`appendBlockmap`），随 `--publish` 一起上传。

## Windows

**差分更新开启**：`nsis.differentialPackage: "store-asar"`。`app.asar` 在 7z 里以 Store 方式存放，改一行代码只下载零点几个百分点。代价是安装包变大——`app.asar` 不压缩原样入库，本机实测（electron-builder 26.18，`--win --x64`，同一份代码）：

| `differentialPackage` | 安装包     | `.blockmap` |
| --------------------- | ---------- | ----------- |
| `false`               | 95.34 MiB  | 不生成      |
| `"store-asar"`        | 113.23 MiB | 133 KiB     |

体积 +18.8%。不要退回 `false`：那会连 `.blockmap` 一起不生成，差分整条链路失效。

macOS 的 `zip` 与 Linux 的 `AppImage` 各自在对应一节说明；`deb` / `rpm` 不支持差分。

**arm64 由 CI 单独构建**：`--win --arm64`，`win.target` 不写 arch（写了会让本地 `pnpm run dist-win` 也同时触发 arm64 编译）。两个架构各用一条更新通道：CI 分两步构建，x64 生成 `latest.yml`，arm64 用 `--config.publish.channel=latest-arm64` 生成 `latest-arm64.yml`；`src/main/AutoUpdater.ts` 按 `process.arch` 选 channel。

`nsis.buildUniversalInstaller` 固定为 `false`：默认的 universal 包会把两个架构合并成 ~182 MB 的文件，而 `NsisUpdater` 只按扩展名选文件，`latest.yml` 会指向它。

arm64 的 `get-windows` 没有上游预编译，`@electron/rebuild` 会走 node-gyp 从源码编译，依赖 runner 的 VS ARM64 工具集（windows-2022 镜像带 `Microsoft.VisualStudio.Component.VC.Tools.ARM64`）。

### 开发运行时任务栏显示 Electron 图标

用 `pnpm start` + `npx electron .` 跑 dev 时，如果开始菜单里有指向本仓库 `node_modules/electron/dist/electron.exe` 的 `Electron.lnk`（`%APPDATA%\Microsoft\Windows\Start Menu\Programs` 下），任务栏按钮会显示 Electron 图标而不是应用图标。**这不是应用 bug，是 Windows 的任务栏图标解析行为**：

- Windows 按 AppUserModelID 分组任务栏按钮，并从开始菜单里具有同一 ID 的快捷方式取图标和「属性」目标。dev 下 `init.ts` 设的 AMID 是 `com.github.nightzed.pomodoro-logger-enhanced.dev`（`build.appId` 加 `.dev` 后缀），开始菜单里没有这个 ID 的快捷方式，Windows 于是回退到目标为当前 exe 的快捷方式（`Electron.lnk` 正好指向 dev 的 electron.exe），任务栏按钮改用它的图标，右键属性也指向 electron.exe。
- 窗口自己的 `icon`（`dist/icon_sm.png`，由 webpack 输出在 `dist/`）加载正常，只是快捷方式的图标优先于窗口图标。
- 安装版不受影响：NSIS 写入的 `Pomodoro Logger Enhanced.lnk` 的 AMID 就是 `build.appId`、指向应用自己的 exe，与 `app.isPackaged` 分支匹配。
- 本地消除：删掉 `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Electron.lnk`；或建一个指向 dev electron.exe、AMID 为 `com.github.nightzed.pomodoro-logger-enhanced.dev`、图标为应用图标的快捷方式，让 dev 窗口匹配到自己。
- **不要为了消掉这个现象把 AMID 改回旧值**（如 `com.electron.time-logger`）：安装版会借此认领被 dev 注册的 ID，任务栏又变回 electron 图标和路径——这正是 dev 加 `.dev` 后缀的原因（见 `init.ts`）。

## macOS

`artifactName` 写死成 `Pomodoro-Logger-Enhanced-`，不要用 `${productName}`：它展开后带空格，上传时 zip 与 blockmap 会分别被改成 `-` 和 `.`（`Pomodoro-Logger-Enhanced-*.zip` 对不上 `Pomodoro.Logger.Enhanced-*.zip.blockmap`），而 updater 拼的是 `<zip>.blockmap`，404 后差分退化成全量下载。

差分只认 `zip`：`ArchiveTarget` 对 mac 的 zip 固定生成 `.blockmap`（构造时 `isWriteUpdateInfo = true`），无需配置。`dmg` 也会生成 `.dmg.blockmap`（`DmgTarget` 的 `writeUpdateInfo` 默认开启），但 `MacUpdater` 只按 `latest-mac.yml` 里的 zip 下载，dmg 的块映射不参与更新；它不影响发布，只是多一个上传文件。

## CI 与发版

CI 的测试、发布与构建 job 以及本地开发统一使用 Node.js 26.x（semantic-release 26 要求 >= 26.13）；本地与 CI 只剩操作系统等宿主差异。

- `.github/workflows/test.yml`：每次 push/PR 跑 `pnpm lint`、`pnpm typecheck`、`pnpm test --ci`。push 到 master 不会发版。
  `node_modules/.cache/jest` 由 test.yml 和 build.yml 的测试 job 缓存（两者都是 ubuntu-latest + Node.js 26.x，OS、Node 版本与 lockfile 相同时缓存 key 精确命中；构建 job 同样使用 Node.js 26.x）。Jest 的每个转译条目按「源码内容 + 解析后的 Babel 选项 + Node 版本」寻址，源码改动只失效对应条目，不会读到旧输出；缓存命中时省掉全量重新转译（本机 4 核实测 130s → 110s，新 key 的第一次仍要全量）。workflow key 取 `runner.os`、`actions/setup-node` 的实际 Node 版本和 `pnpm-lock.yaml`、`jest.config.js`、`package.json` 的 hash：Node 补丁升级会让所有条目失效，key 不跟着换就会一直恢复一份用不上的旧缓存，而 actions/cache 不会覆盖已存在的 key。
- `.github/workflows/build.yml`：分平台用 `pnpm exec electron-builder` 打包（老的 `action-electron-builder` 已移除，因为它把 yarn 写死了）。

发版走 Actions → `Build/release` → **Run workflow**，`tag` 输入决定两种模式：

- **留空 —— 发布新版本。** 第一个 job 先跑 lint、typecheck、测试，再由 semantic-release 分析上个 tag 以来的提交，按 Conventional Commits 决定版本号，打 `vX.Y.Z` tag 并建 GitHub Release（没有可发版的提交就什么都不做）。第二个 job 由 `needs` 门控，未发版时跳过：检出该 tag、把版本号写进 CI 工作区的 `package.json`，构建三平台安装包并上传到那个 Release。
- **填已有 tag（如 `v0.15.0`）—— 只重建安装包。** 跳过第一个 job，检出该 tag 构建，上传到它已有的 release。

三条约束：

- **版本只存在于 git tag 里。** semantic-release 不回写仓库：没有 `chore(release)` 提交，也不生成 `CHANGELOG.md`（那个文件只是指向 GitHub Releases 的说明），`package.json` 的 `version` 固定是 `0.0.0-semantically-released`。**永远不要手动改版本号或打 tag。**
- 两个 job 在同一次 run 里靠 `needs` 衔接，不是 tag-push 事件，所以自动提供的 `GITHUB_TOKEN` 就够，不需要 PAT。
- semantic-release 作业直接跑 `pnpm release`，用的是 lockfile 锁定的 semantic-release 26 及其插件；不要换回 `cycjimmy/semantic-release-action`，它捆绑 semantic-release 25 和旧版 `conventional-changelog-writer`，会拒绝项目里的 `conventional-changelog-conventionalcommits@10`。新 tag 和版本号由步骤在发布前后对比 `git describe --tags --abbrev=0` 写入 step outputs（发布模式下未发版时为空，build job 随之跳过）。

本地预览下一个版本：设好 `GH_TOKEN`（仓库读权限即可，GitHub 插件在 dry-run 下也会验证身份）后跑 `pnpm release --dry-run`。

### Dependabot 自动合并

`.github/workflows/dependabot-auto-merge.yml` 在 Dependabot PR 上跑 `gh pr merge --auto --squash`，只放行 `update-type` 为 `semver-minor` / `semver-patch` 的 PR（分组的 `minor-and-patch` PR 报最高级别），major 留给人工。提交前缀是 `chore`，squash 后的记录不触发 semantic-release。

用 `pull_request_target` 而不是 `pull_request`：Dependabot 触发的 `pull_request` workflow 拿到的 `GITHUB_TOKEN` 是只读的，`gh pr merge` 无法开启 auto-merge。代价是该 workflow **不能** checkout 或执行 PR 里的代码，否则就是 pwn-request。

三处设置不在仓库里，换人、重建仓库或新增类似 workflow 时要重新确认：

- **Settings → General → Pull Requests → Allow auto-merge**：关掉后 `--auto` 直接报错。
- **Ruleset `master-required-checks`**：在 `~DEFAULT_BRANCH` 上要求 `test` 通过，并给 `RepositoryRole` admin 配 `bypass_mode: always`。ruleset 的 `required_status_checks` 约束**所有** push，没有这层绕过时本地直推 master 会被 `GH013` 拒绝——这点和旧版 branch protection（只拦合并）相反。
- **Settings → Actions → Policies**：public 仓库从 2026-12-02 起默认阻止 `pull_request_target`，必须有一条 policy 显式放行，否则 workflow 是 `startup_failure`（0 个 job、没有日志，只看得到 REST 上的 `conclusion`）。当前策略只 include 这一个 workflow 路径、只 allow `pull_request_target`；它是 allowlist，新增第二个 `pull_request_target` workflow 或给现有文件加触发器时都要同步改。

`--auto` 在 required check 已经满足时会**立即合并**，不会真的等待。要强制「基于最新 master 重跑」，把 ruleset 的 `strict_required_status_checks_policy` 设为 `true`。

## pnpm 与依赖安装

pnpm 11，版本钉在 `packageManager`。

`pnpm-workspace.yaml` 是安装行为的唯一位置：`nodeLinker: hoisted`（electron-builder 需要扁平的 `node_modules`）、`overrides`（取代 yarn 的 `resolutions`）、`allowBuilds`、`patchedDependencies`。

### 唯一的 patch

`patches/@rc-component__portal@2.2.1.patch`：Portal 的 container effect 无依赖数组且每次渲染无条件 `setState`，平时靠 React 的 eager bail-out 兜底；React 19 在 fiber 还有 pending lanes 时跳过 bail-out，于是拖动任何滑块时（antd Slider 的 tooltip 弹层每帧带着新值重渲染 Portal）每帧一次真实 dispatch 落在 passive flush 里，50 帧后打出一串 `Maximum update depth exceeded`。

patch 在值未变化时跳过 setState。用 `git apply` 更新 patch 后要跑 `pnpm install` 重放。升 antd / `@rc-component/*` 时先检查该上游是否已修，已修就撤掉 patch。

### 安装脚本

`strictDepBuilds` 默认为 `true`，所以一个带未审核安装脚本的依赖会让整个安装以非零码失败——要显式列成 `true` 或 `false`，不要指望只给个警告。

| 包                  | 安装行为                                                                                                                                                                                                                                                  |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `electron` 45       | 不带安装脚本；第一次 `electron .` 时下载二进制                                                                                                                                                                                                            |
| `better-sqlite3` 13 | 不带安装脚本；加载自带的 `prebuilds/`                                                                                                                                                                                                                     |
| `get-windows` 10    | 唯一带真实 `install` 脚本的原生模块（`node-pre-gyp install --fallback-to-build`）；`@electron/rebuild` 在 `pnpm install` 期间用 `binding.gyp` 编译它的 napi addon，所以这一步需要 node-gyp 加一个 Python（CI runner 自带），并且必须留在 `allowBuilds` 里 |

打包后的应用加载预构建的 `lib/binding/napi-9-<platform>-<arch>/*.node`（node-pre-gyp 的 `module_path`）；`build/` 被排除在 `build.files` 之外。

### 两个容易踩的命令行细节

- `pnpm pack` 是内置命令，**不会**执行 `scripts.pack`；要用 `pnpm run pack`。
- pnpm store 默认在仓库之外的全局位置，必须和检出目录在同一个盘，否则 pnpm 会静默地复制而不是硬链接。用 `pnpm store path` 查当前位置。
