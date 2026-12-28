# Contributing / 贡献指南

For paired sync, use Node.js 22.13+ or 24. Run `npm test` with the built-in SQLite module. With Playwright available, set BROWSER_EXE to Chrome for Testing and EDGE_EXE to Edge, then run `node tests/sync-browser.cjs`. It uses temporary profiles, a test-only pairing key, synthetic records and an ephemeral loopback port. Keep real pair.json files, pairing keys, databases and browser records out of test fixtures and archives.

Use Node.js 22 or newer. Run `npm test` and `npm run demo` from the repository root. There is no dependency installation step.

- `plugins/codex-insight/server.cjs` reads logs, aggregates events and serves MCP over stdio.
- `plugins/codex-insight/dashboard.html` contains shared UI code and a separate host bridge.
- `scripts/serve.cjs` swaps the host bridge for a loopback HTTP adapter.
- `scripts/demo.cjs` provides synthetic records for testing and screenshots.

Please include a minimal synthetic test case for changes to the log parser. For interface changes, check light and dark themes, narrow screens and empty datasets. Keep the marketplace ID, plugin ID and MCP server name stable. When releasing, update the version in package.json, the plugin manifest, the launcher cache path, the server and the dashboard together.

提交前请运行 `npm test`。涉及统计逻辑时请提供模拟日志测试。请勿提交真实会话、配置、访问凭据、个人路径或包含真实用量的截图。

## Publishing a stable runtime

Run `npm test` and `npm run build:runtime` at the exact release commit. Upload `dist/codex-insight-runtime-X.Y.Z.json` and the source ZIP to a draft release tagged `vX.Y.Z`. Publish only after the assets are present. Keep the two-file runtime compatible with the installed launcher. Changes to the launcher or marketplace manifest need a package upgrade.
