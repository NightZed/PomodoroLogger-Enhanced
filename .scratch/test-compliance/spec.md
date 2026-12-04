# 测试合规：待修复

## 待修复

- `src/renderer/components/Kanban/Card/LabelEditor.test.tsx`：多处用 antd 内部类名查询（`document.querySelector('.ant-popover input')`、`.ant-popover button`、`.ant-select-dropdown`、`.pl-label-suggest-dropdown`、`.ant-select-item-option`）。这些是存量断言，应按 `docs/testing.md` 改成 role / 可访问名称。本次只新增了调色板用例，没有顺手重写它们。
