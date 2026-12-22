# 02 导入替换与合并 IPC

Status: done
Blocked by: 01

## 范围

- `src/main/ipc/type.ts`、`src/main/preload.ts`：新增 `/ 调整` IPC 通道与 `ExposedAPI` 类型。
- `src/main/ipc/ipc.ts`、`src/main/ipc/validate.ts`：导入替换、合并预览/应用/取消。
- 相关测试：`src/main/ipc/ipc.test.ts`（worker/add 文件/沟道校验）、`src/main/io/write.ts` 无需改结构（复用 `writeAllFile` 与备份）。

## 行为

1. **导入数据（替换）** `IpcEventName.ImportData`：
   - 保留文件选择/JSON/校验逻辑；
   - 不再调用 `sendWorkerMessage(MergeData)`；校验通过后读本地快照（备份用），`writeAllFile(validation.data, source)` 直接写文件数据；
   - `summary = analyzeImport(validation.data, [])`；写 `data.log` 继续使用 `import completed ...` 或补充 mode=replace，保留原有 detail groups；
   - 返回 `{ status:'imported', summary, meta }`。
2. **合并数据**：
   - `PreviewMergeData`：打开同一文件选择器，校验失败返回 invalid/cancelled；通过后读本地快照，计算 `previewMerge(local, external)`，返回 `{ status:'ready', token, preview, meta }`（`preview` 可序列化）。主进程在内存保存一份待应用的 `{ local, external, meta, fileName, bytes }`；新预览覆盖旧 token。
   - `ApplyMergeData({ token, choices })`：校验参数；token 不匹配返回明确错误/状态；调用 `mergeWithChoices`，`writeAllFile(merged, local)`；`analyzeImport(merged, [])` 生成 summary；记录日志并返回 `{ status:'imported', summary, meta }`；成功后清 token。
   - `CancelMergeData({ token })`：清掉匹配的 pending（缺失/过期无害）。
   - 校验器新增 choices 校验（plain object、key 为字符串、value 只允许 `'local'|'import'`），避免任意 payload。
3. 兼容旧 `WorkerMessageType.MergeData`/`dataHandlers`：可保留或删除已无调用点；若保留必须跟随新合并 API，不要留下两套悬空逻辑（删除时要清理 `worker.ts`/type 里的相关分支，或让 preview/apply 通过 worker 执行均可——保证测试可跑且注释准确）。
4. preload 暴露 `previewMergeData` / `applyMergeData` / `cancelMergeData`；`src/renderer/app.tsx` 若自动包装 IpcEventName 需核对。

## 验收/回归测试

- 替换导入不再调用 worker/DataMerger，`writeAllFile` 收到文件数据 + 本地备份快照；非法文件不写库。
- 预览合并返回冲突列表，不调用 `writeAllFile`；取消后仍不写。
- Apply 传入选择后 `writeAllFile` 收到按选择生成的数据，并返回 summary/meta；token 用后失效；错误 token 拒绝且不写。
- 主进程测试 mock 边界只保留 `electron`/`fs`/worker 外部边界；断言 IPC 返回和 `writeAllFile` 的数据，不测内部调用顺序。
- 新增参数校验测试覆盖非法 token/choices。
