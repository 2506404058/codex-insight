# Codex Insight 隐私政策 / Privacy Policy

[简体中文](#zh-cn) · [English](#en)

<a id="zh-cn"></a>

## 简体中文

更新于 2026 年 12 月 31 日，适用于 Codex Insight v3.2.2 的桌面插件、本机预览、浏览器扩展和可选同步服务。

Codex Insight 在你的设备上计算用量。项目没有运营集中收集用量的服务器，也没有内置广告或第三方分析 SDK。程序不会把聊天正文、会话日志或个人用量统计发送给项目维护者。额度查询和版本更新可能联网，具体见下文。

### 读取和保存哪些数据

下文的 `CODEX_HOME` 指当前 Codex 配置目录，默认是用户主目录下的 `.codex`。

| 功能 | 数据和用途 | 保存位置 |
| --- | --- | --- |
| 桌面统计和本机预览 | 读取 `sessions/` 和 `archived_sessions/` 中的 JSONL 日志。日志可能包含正文。程序使用会话标识、项目目录名、时间、模型、Token、缓存和额度信息生成报表。 | 日志由 Codex 管理。统计缓存在进程内存中，通过本机 MCP 客户端或预览页面展示。启用同步时还会写入摘要。 |
| 多账号与额度 | 手动绑定会话。登记独立配置时，使用 Codex CLI 返回的邮箱在本机核对身份。 | `CODEX_HOME/insight-accounts.json` 可包含配置路径、随机账号编号、会话绑定、盐值和邮箱校验摘要、套餐、额度及时间。此文件不保存明文邮箱。 |
| 网页扩展 | 默认在普通 ChatGPT 会话页本地处理已加载的消息正文，估算 Token，并按页面焦点和近期互动估算活跃时间。也可手动导入 ChatGPT 导出的 JSON。 | 浏览器配置的 `chrome.storage.local` 保存消息和会话 ID、角色、日期、来源、模型、估算值、活跃时长、绑定、设置及同步快照。扩展不保存正文、标题或导入文件的副本，不读取 Cookie。 |

标识符、路径和项目名称可能关联到个人或工作内容。请勿在公开问题、截图或安装包中附带真实记录、配对文件或数据库。

### 数据流向和访问范围

- **同机同步（可选）**。配对后，扩展约每分钟通过 `127.0.0.1:47391` 交换数据。请求包含随机配置标识、浏览器名称、版本标识、消息 ID、账号编号、日期及时间标记、角色、来源和估算值，不包含聊天正文、会话 ID、模型或项目目录。服务返回合并统计、客户端状态和桌面用量及额度摘要。所有持有配对密钥的客户端都可能看到各账号摘要，账号筛选不能隔离访问权限。
- **本机存储**。同步传输使用 AES-GCM。共享密钥位于 `CODEX_HOME/codex-insight-sync/pair.key` 和已配对扩展目录的 `pair.json`。同步目录下的 `accounts-v2.sqlite` 保存各配置最新的消息统计记录和桌面摘要，旧版 `usage.sqlite` 可能仍保留。数据库未加密，依赖设备和文件访问权限。独立网页预览仅监听本机回环地址，没有用户登录验证，共享电脑上用完请停止服务。
- **查询额度**。桌面额度快照缺失、过期或手动刷新时，插件可能启动 Codex CLI，使用已有登录状态向 OpenAI 查询账号或额度。登记的独立配置用于核对身份和额度，不扫描其中的聊天。此查询不发送聊天提示词。
- **检查更新**。桌面插件默认仅检查 GitHub 正式版元数据。选择“仅手动检查”可关闭定时联网。确认安装指定版本或明确开启自动安装后，插件才会下载并验签运行包。元数据查询可能使用本机已登录的 GitHub CLI，公开更新包单独匿名下载。更新状态、运行包和备份位于 `CODEX_HOME/codex-insight-updates/`。独立网页扩展不使用此更新器。

外部服务可能收到 IP 地址、请求时间和相应账号的请求信息。使用这些服务及其客户端时，另请参阅 [OpenAI 隐私政策](https://openai.com/policies/privacy-policy/)和 [GitHub 隐私声明](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement)。

### 保留、暂停和删除

本项目没有为本地统计设置统一的自动删除期限。退出进程会释放内存缓存。删除 ChatGPT 对话或卸载桌面插件不会自动清除所有已保存的统计。

1. 在扩展的“数据管理”中，**暂停记录**停止自动采集，仍允许手动导入。**暂停同步**只停止交换，保留已有快照。
2. 要清除某个浏览器配置的统计，选择**清空并暂停**。配置标识和暂停设置会保留。如已配对，请保持同步开启并等待成功同步后再卸载。离线时共享库仍有旧快照，其他配置的记录不受影响。恢复记录可能重新统计已打开的对话。
3. 要彻底重置本机数据，先停止桌面插件和同步服务，清空各浏览器配置并移除各扩展目录的 `pair.json`。按需删除 `CODEX_HOME` 下的 `insight-accounts.json`（绑定与额度）、`codex-insight-sync/`（全部共享记录、旧库和密钥）及 `codex-insight-updates/`（更新状态和运行包）。这会影响所有配对客户端，重新同步需要重新配对。原始 Codex 日志、导出文件及个人备份需另行管理。**不要删除整个 Codex 配置目录。**

### 联系与变更

维护者通过 [GitHub Issues](https://github.com/2506404058/codex-insight/issues) 接收一般问题。公开内容请先脱敏。涉及隐私或安全的敏感问题请按 [安全反馈说明](SECURITY.md) 请求私下联系。政策修订会在本文件更新，并可在 Git 历史中查阅。

<a id="en"></a>

## English

Updated December 31, 2026. This policy covers the Codex Insight v3.2.2 desktop plugin, local preview, browser extension and optional sync service.

Codex Insight calculates usage on your device. The project runs no central usage collection service and embeds no advertising or third-party analytics SDKs. The software does not send chat text, session logs or personal usage statistics to the maintainer. Quota checks and updates can use the internet as described below.

### What the software reads and stores

`CODEX_HOME` means the active Codex configuration directory. It defaults to `.codex` in your home directory.

| Feature | Data and purpose | Storage |
| --- | --- | --- |
| Desktop reports and local preview | Reads JSONL logs in `sessions/` and `archived_sessions/`. Logs may contain text. Reports use session identifiers, project folder names, timestamps, models, token counts, cache usage and quota information. | Codex manages the original logs. Statistics are cached in process memory and displayed through the local MCP client or preview. Sync also stores summaries when enabled. |
| Accounts and quotas | You assign sessions manually. For registered profiles, the software checks the email returned by the Codex CLI locally to verify identity. | `CODEX_HOME/insight-accounts.json` may contain profile paths, random account IDs, session bindings, a salt and email verification digest, plan, quota and timestamps. It stores no plaintext email. |
| Browser extension | By default, the extension processes loaded message text locally on ordinary ChatGPT conversation pages to estimate tokens. It estimates active time from focus and recent interaction. You can import ChatGPT JSON exports manually. | The browser profile's `chrome.storage.local` stores message and conversation IDs, roles, dates, sources, models, estimates, active time, bindings, settings and sync snapshots. The extension does not save message bodies, titles or copies of imported files, or read cookies. |

Identifiers, paths and project names may reveal personal or work information. Keep real records, pairing files and databases out of public issues, screenshots and distributed packages.

### Data flows and access

- **Optional same-device sync.** Paired extensions exchange data about once a minute over `127.0.0.1:47391`. Requests include random profile and revision IDs, browser name, message IDs, account IDs, dates and timing flags, roles, sources and estimates. They exclude message text, conversation IDs, models and project folders. Clients receive merged statistics, client status and desktop usage and quota summaries. All clients with the pairing key can access shared account summaries. Filters do not restrict access.
- **Local storage.** Sync traffic uses AES-GCM. The shared key resides in `CODEX_HOME/codex-insight-sync/pair.key` and each paired extension's `pair.json`. The sync directory contains `accounts-v2.sqlite` with each profile's latest message statistics and desktop summaries. A legacy `usage.sqlite` may remain. These databases are unencrypted and rely on device and file permissions. The standalone web preview listens only on loopback and has no user authentication. Stop it after use on shared machines.
- **Quota checks.** When a quota snapshot is missing, expired or manually refreshed, the plugin may launch the Codex CLI to query OpenAI for account or quota information using your existing login. Registered secondary profiles are used for identity and quota checks without scanning their chats. These checks send no chat prompts.
- **Updates.** The desktop plugin checks GitHub releases automatically by default. Select 仅手动检查 to disable scheduled requests. Manual checks retrieve metadata only. Downloads require confirmation of a specific version or prior opt-in to automatic installation. Metadata requests may use your signed-in GitHub CLI. Public assets are downloaded separately without authentication. Update state, runtimes and backups reside in `CODEX_HOME/codex-insight-updates/`. The standalone extension does not use this updater.

External services may receive your IP address, request time and account-related request information. See the [OpenAI Privacy Policy](https://openai.com/policies/privacy-policy/) and [GitHub General Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) for their respective services and clients.

### Retention and deletion

There is no fixed automatic expiry for local statistics. In-memory caches are released on exit. Deleting a ChatGPT conversation or uninstalling the desktop plugin does not automatically erase all stored statistics.

1. In 数据管理 (Data management), 暂停记录 pauses automatic recording. Manual imports remain available. 暂停同步 stops exchanges and retains existing snapshots.
2. Choose 清空并暂停 (Clear and pause) to clear a browser profile's statistics. The profile ID and pause preferences remain. If paired, enable sync and wait for a successful exchange before uninstalling. The shared database retains the last snapshot while offline. Other profiles keep their records. Resuming recording may count open conversations again.
3. For a full local reset, stop the desktop plugin and sync service, clear each browser profile and remove each extension's `pair.json`. Under `CODEX_HOME`, remove the relevant project data as needed. This includes `insight-accounts.json` for bindings and quotas, `codex-insight-sync/` for all shared records, legacy databases and keys, and `codex-insight-updates/` for update state and runtimes. Removing sync data affects all paired clients and requires pairing again. Manage original Codex logs, exported files and personal backups separately. **Do not delete the entire Codex configuration directory.**

### Contact and revisions

Use [GitHub Issues](https://github.com/2506404058/codex-insight/issues) for general questions. Redact personal details before posting. For sensitive matters, follow [SECURITY.md](SECURITY.md) to request a private channel. Revisions appear in this file and its Git history.
