# Contributing / 贡献指南

Use Node.js 22.13+ (24 recommended). Run `npm test` and `npm run build:runtime` in the repository root. No dependencies are required for these checks. Use `npm run demo` for a local preview with synthetic data.

### Browser integration tests

On Windows with Microsoft Edge installed, run:

```sh
npm install --no-save --package-lock=false --ignore-scripts playwright@1.58.2
npx --no-install playwright install chromium --no-shell
npm run test:browser
```

Set `BROWSER_EXE` and `EDGE_EXE` to override the Chrome for Testing and Edge paths. Outside Windows, set `EDGE_EXE` explicitly. Both scripts copy the extension without pair.json and use disposable profiles. The sync suite uses a temporary pairing key and loopback port. Never include personal data or keys in fixtures.


- `plugins/codex-insight/server.cjs` reads logs, aggregates events and serves MCP over stdio.
- `plugins/codex-insight/dashboard.html` contains shared UI code and a separate host bridge.
- `scripts/serve.cjs` swaps the host bridge for a loopback HTTP adapter.
- `scripts/demo.cjs` provides synthetic records for testing and screenshots.

Please include a minimal synthetic test case for changes to the log parser. For interface changes, check light and dark themes, narrow screens and empty datasets. Keep the marketplace ID, plugin ID and MCP server name stable. When releasing, update the version in package.json, the plugin manifest, the launcher cache path, the server and the dashboard together.

提交前请运行 `npm test`。涉及统计逻辑时请提供模拟日志测试。请勿提交真实会话、配置、访问凭据、个人路径或包含真实用量的截图。

## Publishing a stable runtime

Run `npm test` and `npm run build:runtime` at the exact release commit. Upload `dist/codex-insight-runtime-X.Y.Z.json` and the source ZIP to a draft release tagged `vX.Y.Z`. Publish only after the assets are present. Keep the two-file runtime compatible with the installed launcher. Changes to the launcher or marketplace manifest need a package upgrade.
