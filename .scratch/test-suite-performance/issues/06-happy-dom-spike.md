# 06: 评估轻量 DOM 实现（happy-dom）spike

**What to build:** 仅在 02~05 的测试结构瘦身完成后、仍有重交互用例显著高于 30 秒阈值时执行：用一个代表性重套件做 happy-dom spike，在不留下半迁移代码的前提下对比带名称角色查询数量、单用例耗时与断言稳定性，并给出通过或停止的结论。不通过就停止，不扩大迁移。

**Blocked by:** 02（瘦身 BoardEditor.marks 套件）、03（瘦身 CardEditor.labels 套件）、04（瘦身 Kanban.form 套件）、05（瘦身 CardEditor.marks 套件）

**Status:** ready-for-agent

- [ ] 结论中写明触发条件：瘦身后是否仍有代表性重套件单用例显著高于本地目标或 CI 30 秒阈值；不满足则不执行迁移
- [ ] 在代表性重套件上以 happy-dom 运行，对比 01 基线与瘦身后的耗时，记录查询数量与单用例耗时的变化
- [ ] 核对 antd 与 styled-components 的 CSS 变量、`:where` 选择器、伪类/伪元素、`display:none` 与 `aria-hidden` 对查询的影响、焦点与动画断言
- [ ] 用至少一个临时预期失败验证测试仍有判别力（隐藏元素、焦点、计算样式断言能正确失败），验证后撤销临时改动
- [ ] 写下通过或停止的结论与依据；未通过时工作区不留下 happy-dom 迁移代码或依赖改动
