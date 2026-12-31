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

Since 3.2.2, scheduled checks default to metadata only. Explicitly opt in to unattended installs or approve a specific release. Downloads run with your local account permissions. Before testing or loading a downloaded runtime, the launcher checks GitHub SHA-256 and verifies an Ed25519 signature using the public key shipped in the trusted installation. Cached code is checked against its signature again at startup. Missing signatures, legacy format and incorrect versions are rejected. Verification does not protect a compromised local account, signing host or initial installation.

### 完整安装包验签 / Verify the full ZIP

首次升级需手动安装完整包。请从独立可信渠道核对公钥指纹，再用已信任的本地副本验证 ZIP 和同名 .sig，验证失败请停止安装。不要直接信任待验证压缩包里的公钥或脚本。

Use a previously trusted checkout and key. Compare the SHA-256 fingerprint of the DER-encoded SPKI with a trusted independent copy. Keep the ZIP and its binary .sig together. Run from that checkout before extracting the new archive. A missing or invalid signature must stop installation.

```sh
node scripts/verify-zip.cjs /path/to/codex-insight-3.2.2.zip
```

Pinned public key fingerprint (SHA-256 SPKI): `a091d94061d7cc85f1a97c985b87aceaf4b9ba1bd897a9247fd50e6a8dace60c`.

## Account groups

Keep insight-accounts.json and accounts-v2.sqlite private. Paired clients share the local summaries. Filters are not an access-control boundary. Only register dedicated single-account homes. For ambiguous accounts, use manual labels without quota access.
