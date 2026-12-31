# Codex Insight

[简体中文](README.md) · [Releases](https://github.com/2506404058/codex-insight/releases/latest) · [Privacy Policy](PRIVACY.md#en) · [MIT](LICENSE)

Compare token use and cache hits across models, check the latest recorded quota windows, and see which local projects account for your usage. The dashboard currently uses Simplified Chinese. This is an independent community project.

## Troubleshooting in 3.2.2

Skipped files or directories can leave totals incomplete. Check read permissions and refresh. A missing archive folder is normal. If an account refresh fails, the dashboard keeps the previous snapshot. Wait for other account edits to finish, check write permissions and refresh manually. For storage errors, check free space and permissions. The desktop retries listener and pairing startup failures every 30 seconds.

## Account filters and quotas

Upgrade the desktop and browser extensions together. Keep the pairing file and reload both. Run `npm run accounts -- new` for a manual label or `npm run accounts -- add "absolute path to a dedicated signed-in Codex home"` for quota checks. Bind individual sessions explicitly. Unassigned records stay separate. Only matching labels deduplicate across browsers. Paired clients can view all summaries. Use manual labels for ambiguous identities, including multiple workspaces sharing an email address. Tests use simulated accounts, not live authorization. [Setup and rollback in Chinese](docs/accounts.md)

## Local sync across Codex, Chrome and Edge

Version 3.1.0 adds an optional **跨端用量** panel. It shows logged Codex tokens, estimated ChatGPT text tokens, the last known Codex quota and per-browser activity. Combined web counts deduplicate message IDs within explicit bindings. Combined token totals are estimates.

Use Node.js 22.13+ (24 recommended). Install the desktop plugin and extension from this branch, run `npm run pair` in the repository root, restart Codex and reload the unpacked extensions. If the extension lives elsewhere, use `npm run pair -- "path to extension"` for each distinct directory. Keep the same install path to preserve existing browser records. Never share a paired folder or its `pair.json`.

Open **数据管理 → 立即同步** to request a sync. The desktop service listens on `127.0.0.1:47391`. Run `npm run sync` when using the bridge without the desktop plugin. Offline records retry about once per minute. Each profile contributes its own snapshot. Clearing one removes its contribution upon the next successful sync.

## ChatGPT extension for Chrome and Edge

Download the current branch with **Code → Download ZIP** and extract it. Open `chrome://extensions` or `edge://extensions`, enable developer mode and choose **Load unpacked**. Select the [extension](extension/) directory containing `manifest.json`. Refresh ChatGPT and click **Codex Insight** in the sidebar or use the browser toolbar icon. No Node.js or API key is required.

![ChatGPT dashboard with synthetic data](docs/extension.png)

The extension counts loaded messages and estimates tokens from visible text. Messages without timestamps use the date first seen. These estimates do not indicate account quota. Open **数据管理** to pause collection, clear records or import extracted `conversations.json` files.

Accounts in the same browser profile share statistics. With pairing enabled, each browser sends a random profile ID, browser name, message IDs, dates, timestamp availability, roles, live/import flags and token estimates to local SQLite. Conversation IDs and model names stay in the profile. The extension discards message bodies. [Detailed guide in Chinese](docs/extension.md)

## Local Codex dashboard

![Dashboard with synthetic sessions](docs/dashboard.png)

## Try it locally

Download and extract the source or clone the repository. Install [Node.js 22.13+](https://nodejs.org/). No npm packages or API keys are required. In the repository root run `npm run demo` for synthetic data or `npm start` for local logs. Open the loopback URL printed in the terminal. Press Ctrl+C to stop the server.

## Desktop sidebar

Use a Codex CLI with plugin support, Git, and a desktop client that supports local MCP sidebar apps. Review the package before installing.

```sh
codex plugin marketplace add 2506404058/codex-insight
codex plugin add codex-insight@codex-insight
```

Restart the desktop app and look for **Codex Insight** under More or Plugins. Pinning and the floating composer are controlled by the host. If the entry is missing, check `codex plugin list`, `codex mcp list` and whether the desktop process can resolve `node` on PATH. The launcher uses the host plugin root or falls back to the versioned cache under the Codex home directory.

For a local checkout instead, run `node scripts/plugin.cjs install` or double-click `install.cmd` on Windows. Keep the checkout in place, including hidden directories. To update it, refresh the checkout and run `node scripts/plugin.cjs update`. For a GitHub installation, run `codex plugin marketplace upgrade codex-insight`, then repeat the plugin add command.

To uninstall, run `node scripts/plugin.cjs remove` from a checkout, double-click `uninstall.cmd`, or use the following commands.

```sh
codex plugin remove codex-insight@codex-insight
codex plugin marketplace remove codex-insight
```

## GitHub CLI and anonymous checks

Starting with launcher v2.3.1, scheduled and manual checks prefer the current user's GitHub CLI login for github.com. Without the CLI or a login, the launcher uses the anonymous API. The status line shows GitHub CLI or 匿名. To switch to authenticated checks, run `gh auth login --hostname github.com` and click 检查更新 again.

**Coming from v3.2.1 or earlier?** Disable legacy automatic updates, manually install a trusted full package once and restart. Old launchers cannot verify the new format. See [ZIP verification](SECURITY.md).

## Automatic updates

Version 3.2.2 defaults to notifications and preserves a previous opt-out. 检查更新 checks metadata only. Confirm 安装 v… for a single version. A changed release requires fresh approval. Select 自动安装 and confirm to allow future scheduled installs. 仅手动检查 disables background checks. Demo, CLI reports and standalone web previews never auto-update.

The MCP service checks at startup and hourly while running, contacting GitHub at most once per 24 hours automatically. Only higher vX.Y.Z releases with a matching runtime asset, GitHub SHA-256 digest and valid Ed25519 signature qualify. The launcher tests a staged copy and backs up the previous runtime before switching. A broken runtime falls back on restart. Reopen the app to reload its interface.

The launcher and marketplace ID stay fixed. Update the installation separately for launcher changes, including the initial upgrade from 2.2.0. For pinned sources replace the dedicated marketplace reference first. Backups and state remain in the codex-insight-updates directory under CODEX_HOME after uninstall. No logs or usage metrics are sent to GitHub.

## Scope and privacy

- Scans JSONL logs in `sessions` and `archived_sessions` under `CODEX_HOME`, defaulting to `~/.codex`. The demo uses only synthetic records.
- Cache hit rate is total cached input divided by total input. Missing days are gaps. The two seven-day series have independent model selectors. Overview dates use local time.
- The desktop plugin uses the signed-in Codex CLI to refresh expired or missing quota snapshots, or when you click 刷新. Automatic lookups are spaced at least 60 seconds apart and manual lookups at least 3 seconds apart. Browser and CLI reports still use log snapshots only. The dashboard cannot infer separate ChatGPT web model limits or exact billing.
- Project names use the final directory segment. Skill reads are estimates. Concurrent activity can overlap. Forks, missing events, changed schemas and other devices can affect totals.
- The code sends no telemetry. The plugin returns aggregate data to the desktop host. The browser server binds to loopback and is accessible to local processes. Reports include project and tool names. Review before sharing.

See [contributing](CONTRIBUTING.md), [security](SECURITY.md) and the [changelog](CHANGELOG.md).
