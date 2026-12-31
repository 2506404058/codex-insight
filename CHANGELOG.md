# Changelog

## 3.2.2

- Check release metadata by default. Confirm a specific version or explicitly allow automatic installs.
- Require Ed25519 signatures and SHA-256 checks for runtime downloads. Verify cached runtimes before execution and fall back on failure.
- Add local signing, detached ZIP signatures, dashboard consent and regression tests.
- Upgrade from older launchers with a trusted full installation once.

## 3.2.1

- Continue scanning readable log folders when another folder is unavailable.
- Show account refresh and sync failures in the desktop dashboard, including filtered views.
- Exercise recovery and version consistency in unit tests. Run isolated Chrome for Testing and Edge integration checks in CI.
- Set the supported Node.js minimum to 22.13 for built-in SQLite. The standalone extension still requires no Node.js.

## 3.2.0

- Add explicit per-session account binding and separate account and client selectors.
- Verify dedicated Codex profiles around quota reads, retain previous snapshots and show unknown or expired windows.
- Import the old SQLite snapshots into a separate v2 database. Upgrade both clients together.

## 3.1.0

- Add the Chrome and Edge dashboard, local history import and optional pairing with the desktop runtime.
- Synchronize profile snapshots through a loopback service, deduplicate message IDs and show quota snapshots and token estimates separately.
- Keep the two-file desktop update format and preserve unpaired browser use.

## 2.3.2

- Refresh expired and missing quota snapshots using the signed-in Codex CLI, without waiting for a new chat.
- Support manual account refresh and show the source and timestamp on each quota card.
- Keep local statistics available offline and throttle repeated lookups. Browser and CLI reports stay offline.

## 2.3.1

- Prefer the local GitHub CLI login for scheduled and manual checks. Use anonymous access when gh is absent or signed out.
- Show the check method and anonymous quota reset time when available.
- Upgrade the complete plugin package once for the new launcher. The dashboard flags older launchers.

## 2.3.0

- Daily stable release checks while the desktop service runs. Toggle automatic updates or check manually in the dashboard.
- Verify the GitHub asset digest, test the staged runtime, preserve a backup and fall back on a failed launch.
- Update the statistics service and UI without changing the sidebar ID. Standalone browser and demo remain offline.

## 2.2.0

首个公开版本 · First public release

- Codex sidebar app with host theme support and a separate local browser dashboard.
- Model-level token and cache trends, activity heatmap, quota snapshots and tool summaries.
- Portable Node.js launcher, dedicated marketplace, install and uninstall helpers.
- Synthetic demo and automated tests for aggregation, privacy, MCP and HTTP behavior.

本地预览版使用的插件名称与本项目不同。公开版使用独立的 `codex-insight` 标识，不迁移或删除旧安装。
