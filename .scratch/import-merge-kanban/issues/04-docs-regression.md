# 04 文档与回归测试收尾

Status: done
Blocked by: 01, 02, 03

## 内容

1. 更新文档，写清已确认语义：
   - `docs/architecture/kanban-data.md`：导入替换 vs 合并入口、冲突选择（位置/字段/顺序/挂卡/项目/看板列表字段）、仅导入侧可跳过、本地独有保留、`move` 不再自动决定位置、跨看板移动会话项目跟随、合并后 `actual` 重算；
   - `docs/architecture/diagnostics.md`：替换与合并的 `data.log`/导入报告/`rehomed` 现状；
   - `AGENTS.md`：仅补真正的跨文件硬约束（若需要），不要重复领域细节；
   - `.scratch/import-merge-kanban/spec.md` 状态更新，已完成则清理 `.scratch` 该目录（按 AGENTS 约定：完成工作移出 `.scratch`）。
2. 审阅整体 diff：
   - 确认没有遗留旧 `validateMove` 自动裁决/旧的合并确认文案；
   - 确认无未使用类型/函数、死 worker 分支、失效注释；
   - 回归测试覆盖 spec「验收」全部条目，带 `// Regression:` 的不显然用例。
3. 验证命令：
   - `pnpm typecheck`
   - `pnpm lint`
   - `pnpm test src/shared/dataMerger src/main/ipc src/renderer/components/Setting`
   - 若改到 `src/main/worker`/IPC 共享类型，补跑对应目录；改动大时按 `docs/testing.md` 选受影响的目录测试，提交前按 AGENTS.md 做独立审阅。

## 验收

- 测试全绿、类型/lint 通过；
- 文档和实际行为一致，无遗留旧口径。
