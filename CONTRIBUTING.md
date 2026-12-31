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

1. Use a reviewed, trusted checkout of the exact release commit. Run `npm test`, `npm run test:browser` and `npm run build:runtime`. CI builds only a .unsigned.json candidate. Never publish that file.
2. On the local Windows signing account run `npm run sign:runtime`. Keep the DPAPI-protected key in %LOCALAPPDATA%/CodexInsightSigning outside the repository. Never put private keys in Git, CI, artifacts, or a release. Review signing scripts before use. Do not rerun init for releases. Losing the key or Windows profile requires a trusted full installer with a new public key.
3. Build a clean source ZIP from tracked files at that commit, including release-key.json. Place it at dist/codex-insight-X.Y.Z.zip. Review its contents before running `node scripts/sign.cjs archive`. Check the ZIP with scripts/verify-zip.cjs.
4. Publish only the full ZIP, its .zip.sig and the signed codex-insight-runtime-X.Y.Z.json to a draft tagged vX.Y.Z. Verify assets before publication. Format 2 embeds a Base64 Ed25519 signature over the UTF-8 JSON serialization of version, format, and files (server.cjs then dashboard.html). Key rotation and launcher changes require a trusted full package.
