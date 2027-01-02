# 03: 修复内联 style 颜色序列化差异

**What to build:** 在 happy-dom 环境下，元素内联样式颜色的序列化与 jsdom / 浏览器一致，使 `BoardTimeline` 的看板颜色开关用例在临时 happy-dom 下通过且断言强度不变（仍是 `rgb()` 颜色期望）。

**Blocked by:** 01 happy-dom 依赖、共享垫片与自测

**Status:** resolved

- [x] 查清根因：happy-dom 对元素内联样式颜色值的序列化（如返回十六进制）与当前颜色归一化垫片未覆盖内联样式的关系（附证据）
- [x] 在不改产品代码、不把断言放宽为宽松匹配的前提下修复（扩展测试环境颜色归一化或等效兼容方式）
- [x] `BoardTimeline` 套件在 happy-dom 下全部通过；jsdom 下仍通过
- [x] 在反馈中记录根因、修复方式与新垫片 / 扩展的维护注意；`pnpm typecheck && pnpm lint` 通过

## Comments

2027-01-02（实现，提交见本分支实现提交）：

- 根因：`BoardTimeline` 的看板颜色用例读取 `element.style.backgroundColor`（元素自己的内联 `CSSStyleDeclaration`）。happy-dom 对内联样式保留并按 authored token 返回 hex（`#efd300`），jsdom / 浏览器则序列化为 `rgb(239, 211, 0)`；既有垫片 4 只包装 `getComputedStyle` 的返回值，不覆盖内联样式。证据：happy-dom 下失败为 Expected `"rgb(239, 211, 0)"` / Received `"#efd300"`；jsdom 下同样的 `style.backgroundColor = '#efd300'` 读取即返回 `rgb(239, 211, 0)`。
- 修复：在 `test/happy-dom-compat.js` 末尾新增第 5 段（原 1–4 段保持原样未重排），捕获后包装 `CSSStyleDeclaration.prototype.getPropertyValue`，复用垫片 4 的 `normalizeComputedStyleValue`（仅其颜色属性清单、仅值中含 `#` 时转换）。happy-dom 的 `CSSStyleDeclaration` 是 Proxy，`style.backgroundColor`、`style['background-color']` 与 `style.getPropertyValue(...)` 最终都走原型的 `getPropertyValue`，因此只包这一处即可覆盖内联样式读取；写入、`style` 属性文本、级联解析与 `removeProperty` 均未改动，赋 hex 仍正常生效。`var(...)`、`url(...)`、引号字符串和自定义属性（如 `--pl-bg`）保持原值；已是 `rgb()` / `rgba()` 的值不含 `#`，归一化直接透传，因此 jsdom 下无副作用。
- 维护注意：新垫片依赖 happy-dom 把所有内联属性读取路由到 `CSSStyleDeclaration.prototype.getPropertyValue`，以及颜色属性清单与 jsdom 序列化一致；`cssText` 与 `style` 属性序列化文本未归一化（目前无测试断言，将来若断言需扩展此段）；若 happy-dom 自行改为返回 `rgb()`，`#` 检查会令其退化为 pass-through。`test/happy-dom-compat.js` 顶部注释仍写「四项垫片」，为避免与并行票冲突未改原段落，供 08 更新测试规范 / ADR 时一并修正。
- 自测：`test/happyDomCompat.test.ts` 新增 `normalises inline style colours to rgb() / rgba()`，覆盖属性读取、`getPropertyValue`、rgba 与自定义属性保留；既有断言未改。
- 验证：`BoardTimeline` 在 happy-dom 下 15/15、jsdom 下 15/15 通过；自测 7/7 在两个环境下通过；抽查 `GridCalendar`、`SpotlightPointer`、`ThemeController` 在两个环境下 13/13 通过；默认 jsdom 全量 185/185 套件、1,812/1,812 用例通过（Jest Time 436.766 s）。判别力探针用临时错误断言（`#efd300` 期望 `rgb(1, 2, 3)`）在 happy-dom 下失败（Received `"rgb(239, 211, 0)"`），探针已删除。`pnpm typecheck`、`pnpm lint` 通过。未改产品代码、未放宽既有断言、未改全局 `testTimeout`。
