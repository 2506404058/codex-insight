# Security / 安全反馈

Only use plugin releases and checkouts you trust. The plugin reads local logs as your user account. The optional browser server binds to 127.0.0.1 and has no user authentication. Stop it after use on shared machines.

Please use GitHub private vulnerability reporting if the Security tab offers it. Otherwise open an issue requesting a private contact channel without including sensitive details. Never post real session logs, authorization headers or credentials.

请勿公开提交真实会话、授权信息或私人路径。共享电脑用完后请及时关闭本地面板服务。

## Local pairing

The optional 3.1 sync service is separate from the unauthenticated browser preview. It uses a shared local key, AES-GCM packets and a short replay window on 127.0.0.1:47391. Keep pair.json, pair.key and usage.sqlite private. Treat all paired extension folders as trusted. SQLite data is stored in plaintext. For a compromised key, stop all bridge instances, revoke the local pair.key, pair trusted folders again and restart. Never distribute a paired extension directory.

## Quota refresh

Starting in 2.3.2, the desktop dashboard can launch the Codex CLI on PATH and request account/rateLimits/read when a snapshot is missing, expired or manually refreshed. Codex handles authentication. The dashboard uses the window lengths, reset times and usage percentages. No chat prompt, purchase or quota reset is requested. Standalone reports do not use this account query.

## Runtime trust

The launcher invokes the local GitHub CLI for public release metadata from this fixed repository only. Missing CLI authentication falls back to anonymous access. Authenticated HTTP 403/429 responses do not trigger a guest retry. The launcher does not export tokens or persist CLI diagnostics. Public downloads use a separate unauthenticated request.

Automatic updates execute the published Node.js service and dashboard with the permissions of the current account. GitHub supplies both the asset and its SHA-256 digest. This checks integrity, not independent publisher identity. Trust in the release account is required. Disable 自动更新 for manual checks only. Use the standalone dashboard for offline use.

## Account groups

Keep insight-accounts.json and accounts-v2.sqlite private. Paired clients share the local summaries. Filters are not an access-control boundary. Only register dedicated single-account homes. For ambiguous accounts, use manual labels without quota access.
