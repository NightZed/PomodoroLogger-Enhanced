# 05: 构建工具链契约测试

**What to build:** 在现有 Node 配置测试套件中增加构建工具链契约：实际安装的 webpack 版本不低于 5.114.3，失败时显示实际版本；不存在依赖 TS 编译器 API 的转译 loader，TypeScript / TSX 只经 Babel 转译。不改动生产构建配置。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] 实际安装的 webpack 版本低于 5.114.3 时测试失败，并在失败信息中显示实际版本
- [ ] 出现 `ts-loader`、`ts-jest` 或其他依赖 TS 编译器 API 的转译 loader 时测试失败
- [ ] 断言 TypeScript / TSX 只经 Babel 转译；测试读取真实依赖与 webpack 配置，不 mock 配置对象
- [ ] 当前配置下测试通过，且不修改生产构建配置
- [ ] 相关配置测试通过
