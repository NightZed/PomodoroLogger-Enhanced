# 07: 切换默认测试环境并全量验证

**What to build:** 把全库测试的默认 DOM 环境从 jsdom 切到 happy-dom，并证明既有测试语义不变：全量 `pnpm test` 通过、无删除 / 跳过用例、无放宽断言、无未记录例外；记录迁移后本地耗时以对比迁移前基线。

**Blocked by:** 02 修复 markdown / DOMPurify 清洗差异, 03 修复内联 style 颜色序列化差异, 04 修复动态样式 / 主题变量计算样式差异, 05 修复可访问树按钮角色缺失差异, 06 修复 Storage.prototype spy 差异

**Status:** resolved

- [x] Jest 默认测试环境改为 `@happy-dom/jest-environment`；验证 `testEnvironmentOptions.customExportConditions` 在 happy-dom 下是否仍有必要，保留或删去并在反馈 / 注释中说明
- [x] 确认现有测试环境支撑（`setup-env` 的 MessageChannel / ResizeObserver 兼容、`jsdom-compat` 的 `getComputedStyle` 包装）在 happy-dom 下正常，必要时条件化并保持 jsdom 例外套件可用
- [x] 本地全量 `pnpm test` 在 happy-dom 下全部通过（记录套件与用例数；目标 0 个 jsdom 例外；如需例外，只能来自 02–06 发现且经用户同意的结论，并在文件顶部用 `@jest-environment jsdom` 标注原因）
- [x] 不改全局 `testTimeout`（30 秒）、不新增文件级大超时、不删除 / 跳过用例、不放宽断言、不把查询改成 class / test id、不 mock 应用内部
- [x] 记录本地全量墙钟、JUnit 最重用例耗时（确认 <30 秒）与迁移前基线对比（本地历史基线 300.7 秒、CI 基线约 177 秒）
- [x] `pnpm typecheck && pnpm lint` 通过；在反馈中列出迁移后套件 / 用例数、耗时数据与任何例外

## Comments

2027-01-02（实现，提交见本分支实现提交）：

- 默认环境切换：`jest.config.js` 的 `testEnvironment` 由 `jsdom` 改为 `@happy-dom/jest-environment`
  （Node/Jest 解析实测可用，安装版本 21.0.4），并在注释中说明共享垫片已由 `setupFilesAfterEnv` 加载。
- `customExportConditions` 结论：**不再需要，已删除整个 `testEnvironmentOptions` 块**。原注释说明
  `jest-environment-jsdom` 默认带 `browser` 条件，会把 `nanoid`（`src/utils/uid.ts`）解析到 ESM 的
  `index.browser.js`；`@happy-dom/jest-environment` 21.0.4 默认 `customExportConditions` 为
  `['node', 'node-addons']`（不注入 `browser` 条件，Jest 的 CJS 条件仍为 `require`/`node`/`default`），
  实测直接解析到 `nanoid` 的 `index.cjs`。去掉选项后 `uid.test.ts`、`setupEnv.test.ts`、
  `happyDomCompat.test.ts` 20/20 通过，随后全量通过；保留 `['node']` 与 Jest 已有的 `node` 条件重复，
  无额外作用，故删去并在配置注释记录原因。
- 相关 `moduleNameMapper` 实测：`^@ant-design/icons$` 根映射在 happy-dom 下已冗余（移除后
  `BoardMarkPanel.test.tsx` 15/15 通过），已删去；`^@ant-design/colors/es/generate$` 仍必需（移除后
  `BoardMarkPanel.test.tsx` 在 `@ant-design/icons/lib/colorUtils.js` 处报 ESM 语法错误），保留并更新注释。
- 现有测试支撑兼容性核对（未改 `test/setup-env.js`、`test/jsdom-compat.js`、`test/console-gate.js`、
  `test/dbBridge.ts`、`test/i18n.ts`）：
  - `setup-env.js`：happy-dom 的 `Window` 无 `MessageChannel`，环境探测确认 `globalThis.MessageChannel`
    仍是 `setup-env.js` 的 polyfill（新建端口带 `started` 标记），`test/setupEnv.test.ts` 3/3 通过；
    happy-dom 自带 `ResizeObserver`（`typeof === 'function'`），polyfill 自然跳过；`matchMedia` 存在，
    `navigator.language` 仍被钉为 `en-US`。无需按环境条件化。
  - `jsdom-compat.js` 的 `getComputedStyle` 包装叠在 `happy-dom-compat.js` 颜色归一化外层：探测
    `getComputedStyle(textarea).getPropertyValue('padding-top')` 得 `0px`，`test/happyDomCompat.test.ts`
    13/13 通过。`console-gate`、`dbBridge`、`i18n` 无环境依赖，全量通过。
- 全量运行中修复一处偶发失败（测试支撑，非产品代码）：第二次全量运行 `Overview.grid.test.tsx` 的
  `recomputes row-first positions ...` 得到 `NaN` 位置与 React `height: NaN` 告警。根因：happy-dom 的
  DOM 类原型在同一 Jest worker 的多个 `Window` 间共享（实测两个 `Window` 的   `HTMLElement.prototype` 相同；jsdom 为每 `Window` 独立），而 `Kanban.testSupport.tsx` 的 `mockKanbanLayout` /
  `resetKanbanLayout` 在清理时 `delete HTMLElement.prototype.{clientWidth,clientHeight,offsetHeight,scrollHeight}`。
  happy-dom 的 `clientHeight` / `offsetHeight` 只在 `HTMLElement.prototype` 上、无父原型兜底，删除后同 worker
  后续套件读取为 `undefined`，`Overview.tsx` 的 `measureItemHeight` 中 `Math.max(...)` 变 `NaN`。用
  `jest --runInBand Timer.test.tsx Overview.grid.test.tsx` 可稳定复现（1 failed / 83）；改为在
  `mockKanbanLayout` 保存原始 descriptor、`resetKanbanLayout` 原样恢复后该组合 83/83 通过。未改断言、
  未改产品代码、未 mock 应用内部。
- 全量结果（最终配置 + 上述修复后，`pnpm_config_verify_deps_before_run=false pnpm test`）：
  **185/185 套件、1,818/1,818 用例全部通过**，0 失败、0 跳过，**0 个 jsdom 例外**；Jest Time `114.047 s`，
  shell 墙钟 `116 s`（迁移后多次全量墙钟 114–132 s）。对照工单 01 的 jsdom 全量基线
  185 套件 / 1,811 用例（Jest 307.435 s、墙钟 309 s）：套件数不变，02–06 在 `test/happyDomCompat.test.ts`
  共新增 7 个自测（6 → 13），1,811 + 7 = 1,818，无删除 / 跳过用例；本地历史基线 300.7 s 对比墙钟约 116 s
  （约 2.6 倍更快）。CI（约 177 秒基线）尚未验证，按 spec 由工单 08 推送后确认。
- JUnit（根目录 `junit.xml`，未提交）数据：最重用例 `3.147 s`（`CardEditor estimate unit` 的
  `leaves the stored estimate alone when the unit is only switched`），全部用例均 `< 30 s`
  （`time >= 30 s` 计数 0）；最重套件 `CardEditor card mark panel` `32.702 s`（14 用例），其后
  `automatic session continuation` `31.534 s`（85）、`EditKanbanForm board mark` `27.746 s`（14）、
  `Timer page` `19.267 s`（81）、`LabelEditor suggestion input value` `17.184 s`（24）。
- 红线核对：`testTimeout` 仍为 `30000`；无新增文件级大超时（唯一显式 `jest.setTimeout(30000)` 为既有
  `Kanban/List/action.test.ts`）；测试文件中 `.skip` / `xit` / `xdescribe` 计数 0，JUnit `skipped` 0；
  未放宽断言、未改查询方式、未改产品代码（改动仅 `jest.config.js` 与测试支撑
  `Kanban.testSupport.tsx` 及本工单）；未 mock 应用内部。
- `pnpm typecheck && pnpm lint` 通过。
