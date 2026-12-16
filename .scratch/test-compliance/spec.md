# 测试约定待修复记录

## 待修复

- `src/main/ipc/ipc.test.ts`：`setTrayMenu` 用例 mock 应用内部模块 `../init` 并断言 `setMenuItems` 被调用，是对内部替身与调用次数的代理断言（审阅托盘悬停提示改动时发现，本次未改）。
