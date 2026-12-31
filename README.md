<p align="center"><img src="plugins/codex-insight/assets/mark.svg" width="78" alt=""></p>
<h1 align="center">Codex Insight</h1>
<p align="center">查看 Codex 本机用量，或在 ChatGPT 网页追踪聊天活跃度。</p>
<p align="center"><a href="README.en.md">English</a> · <a href="#安装到-codex">安装</a> · <a href="https://github.com/2506404058/codex-insight/releases">下载版本</a> · <a href="PRIVACY.md#zh-cn">隐私政策</a> · <a href="LICENSE">MIT</a></p>

| 使用场景 | 入口 | 数据来源 |
| --- | --- | --- |
| [ChatGPT 网页](#在-chatgpt-网页使用) | Chrome / Edge 扩展 | 已加载的消息和手动导入的历史记录 |
| [Codex 桌面端](#安装到-codex) | 侧栏插件 | 本机 Codex 日志和 CLI 额度查询 |
| [浏览器查看 Codex 日志](#在本机预览-codex-仪表盘) | Node.js 本机服务 | 本机 Codex 日志或模拟数据 |

## 3.2.2 刷新与同步排错

- **跳过文件或目录**：统计可能不完整。检查本机日志目录的读取权限后刷新。没有归档目录属于正常情况。
- **账号额度刷新未完成**：当前仍展示上次快照。等待其他账号管理操作结束，检查配置目录写入权限，再手动刷新。
- **同步存储不可用**：检查磁盘空间和同步目录权限，然后刷新。同步端口被占用或配对文件异常时，桌面端每 30 秒重试。请勿公开配对文件或数据库。

## 多账号与额度

在完整包目录运行 `npm run accounts -- new` 创建匿名编号，或用 `npm run accounts -- add "独立配置的绝对路径"` 登记已授权账号。桌面和浏览器可分别筛选账号与客户端。在“数据管理”按会话绑定，未确认的历史记录不自动分配。额度显示套餐、来源、更新时间、恢复时间及有效状态。

**升级请同时更新桌面和扩展，保留本机配对文件。** 同邮箱多工作区请仅手动分类。已使用模拟账号验证，未测试真实多账号登录。[查看详细命令、身份限制及回退步骤](docs/accounts.md)

## 同一台电脑上的三端同步

从 3.1.0 开始，Codex 桌面插件、Chrome 和 Edge 可以共用一个本机统计库。打开 **跨端用量**，按当前日期范围切换全部、Codex、ChatGPT、Chrome 或 Edge。同一条网页消息在两个浏览器明确绑定同一账号时，ChatGPT 总数只计一次。Codex 的日志 Token 与网页文本估算分列，合计仍为估算值。

1. 使用 Node.js 22.13+（推荐 24），从同一份 3.2.2 源码安装桌面插件和下方的网页扩展。如果正式版尚未包含此功能，请按“从下载的目录安装”操作。
2. 在包含 `package.json` 的目录运行 `npm run pair`。如果浏览器加载的是另一份解压目录，运行 `npm run pair -- "扩展目录的完整路径"`。两个浏览器加载同一目录只需配对一次。
3. 重新启动 Codex，重新加载两个浏览器的扩展并刷新 ChatGPT。打开“数据管理 → 设备与同步”，点击“立即同步”。首次连接自动读取本配置原有的统计，升级时请保留安装路径，避免卸载。

服务只监听 `127.0.0.1:47391`。浏览器约每分钟同步一次。桌面插件未运行时可在仓库根目录运行 `npm run sync`，按 Ctrl+C 停止。离线时继续记录，恢复连接后自动重试。额度为最近可用的 Codex 快照，过期时请在桌面插件刷新。

**请勿共享配对后的扩展目录。** 其中的 `pair.json` 是这台电脑的配对凭证。分发请使用未配对的源码。详见[数据范围、暂停、清空和排错](docs/extension.md)。

## 在 ChatGPT 网页使用

无需 Node.js 或 API Key。请使用包含 [extension](extension/) 目录的源码，旧版桌面安装包不含网页扩展。

1. 在 GitHub 当前分支选择 **Code → Download ZIP** 并解压，或克隆当前分支。
2. 打开 `chrome://extensions` 或 `edge://extensions`，开启开发者模式，点击“加载已解压的扩展程序”，选择直接包含 `manifest.json` 的 `extension` 目录。
3. 刷新 ChatGPT，在侧栏点击 **Codex Insight**。侧栏收起时可用浮动按钮或浏览器工具栏图标。

![ChatGPT 扩展使用模拟数据展示消息量、模型分布和活跃热力图](docs/extension.png)

扩展默认在本地记录消息与会话 ID、日期、角色、模型和统计值，不保存正文。可在“数据管理”暂停、清空或导入解压后的 `conversations.json`。配对客户端共享各账号摘要。

**统计范围**　仅覆盖已加载或导入的消息。缺少时间的消息按首次看到的日期记录。Token 根据可见文本粗估，无法据此判断官方额度。网页记录与 Codex 日志分别存储。[查看导入、隐私和排错说明](docs/extension.md)

## 在本机预览 Codex 仪表盘

![使用模拟数据的 Codex Insight 仪表盘，展示用量卡片、活跃日、Token 构成和七日趋势](docs/dashboard.png)

**先体验**　安装 [Node.js 22.13 或更高版本](https://nodejs.org/)，下载并解压 [最新版本](https://github.com/2506404058/codex-insight/releases/latest)，在包含 `package.json` 的目录运行以下命令。无需安装 npm 依赖。

```sh
npm run demo
```

打开终端显示的本机网址。演示模式只使用模拟数据。想查看真实用量时，按 Ctrl+C 停止演示，运行 `npm start` 并打开新网址。浏览器模式无需安装插件。

## 安装到 Codex

需要 Node.js 22.13+、Git，以及支持 `codex plugin` 的 [Codex CLI](https://developers.openai.com/codex/cli/)。桌面端需要支持本地 MCP 插件和侧栏应用。请先检查源码，再安装本地插件。

```sh
codex plugin marketplace add 2506404058/codex-insight
codex plugin add codex-insight@codex-insight
```

重新启动桌面端，在「更多」或插件列表中查找 **Codex Insight**。如果客户端提供固定选项，可将它固定到侧栏。插件仅声明应用入口，不给每个聊天添加命令。宿主可能仍会显示聊天输入框。

### 从下载的目录安装

与上面的 GitHub 安装方式二选一。Windows 双击 `install.cmd`，其他系统在解压目录运行 `node scripts/plugin.cjs install`。保留该目录，它是本地插件市场的来源。不要把隐藏的 `.agents` 和 `.codex-plugin` 目录漏掉。

### 版本检查使用哪个账号？

从 **v2.3.1** 开始，自动检查和手动检查都优先使用本机 GitHub CLI 的 github.com 登录。未安装 CLI 或未登录时，插件自动使用公开匿名接口。无需填写令牌。想切换到登录方式，可以运行 `gh auth login --hostname github.com`，然后点「检查更新」。

结果会显示「GitHub CLI」或「匿名」。匿名额度用完时，如果 GitHub 提供了恢复时间，面板会显示该时间。插件不提取或保存 CLI 令牌，公开更新包下载不携带登录凭据。

**从 v3.2.1 或更早版本升级时，请先关闭旧版自动更新，手动安装一次可信的完整包并重启。** 旧启动器无法验证新运行包。安装前可按 [签名说明](SECURITY.md) 核验 ZIP。

### 更新和卸载

v3.2.2 默认「仅检查更新」，保留旧版关闭自动检查的选择。点击「检查更新」只读取版本信息，点击「安装 v…」并确认后才下载并运行所示版本。若正式版已变化，请重新确认。选择「自动安装」并确认后，今后定时检查可自动安装已签名的新版本。「仅手动检查」停止定时联网。浏览器预览、演示和命令行报表不会自动更新。

- 插件服务启动时检查是否到期，持续运行时每小时判断一次。两次自动联网检查间隔至少 24 小时，关闭 Codex 后不会唤醒电脑。
- 只接受本仓库 GitHub Releases 最新发布的更高版本 vX.Y.Z。跳过草稿和预发布。更新器只请求公开版本元数据和更新包，不上传日志或统计信息。
- 安装前核对 GitHub SHA-256 与启动器内置公钥对应的 Ed25519 签名，临时目录自检通过后才备份切换。失败继续用原版。重启时先验签再加载下载的版本，失败则回退至可用的旧版或内置版。
- 启动器、市场注册和侧栏标识保持不变。Codex 插件列表显示安装包版本，仪表盘显示实际运行版本。更新目录为 CODEX_HOME 下的 codex-insight-updates（默认 ~/.codex/codex-insight-updates），包含状态、已下载版本和备份。卸载不会删除这些文件。
- 升级启动器或从 2.2.0 迁移时需要更新安装包。若安装时指定了 --ref，请先移除专用市场，再按新标签重新添加并安装插件。不要移除其他市场。

通过 GitHub 安装且未指定版本的用户可运行以下命令更新安装包。

```sh
codex plugin marketplace upgrade codex-insight
codex plugin add codex-insight@codex-insight
```

本地安装的用户请先更新源码，再运行 `node scripts/plugin.cjs update`。卸载可双击 `uninstall.cmd`，或运行以下命令。只移除本插件及其专用市场，不清除会话日志。

```sh
codex plugin remove codex-insight@codex-insight
codex plugin marketplace remove codex-insight
```

## 如何读图

| 面板 | 统计口径 |
| --- | --- |
| 用量总览 | 默认近 30 天。可选今天、近 7 天、全部或自定义日期，按本机时区分日。 |
| 额度 | 桌面插件在快照缺失或过期时向 Codex 查询账户额度。点击「刷新」也会主动查询。卡片标注数据来源和时间。 |
| 七日趋势 | 两张图独立选模型。命中率为缓存输入总量除以输入总量，无输入的日期留空。 |
| 构成和活跃度 | 缓存已计入输入，推理已计入输出。热力图可按会话或 Token 切换。 |
| 项目和工具 | 按项目目录名归组，同名项目可能合并。命令按程序名统计，技能读取根据可识别的命令估算。 |
| 耗时 | 已完成轮次和分类事件分别累计，可能并行。缺少时间字段的记录无法贡献耗时。 |

总览日期不改变固定七日图，模型明细有自己的筛选器。日志缺失、格式变化、分叉会话及跨设备使用可能导致结果与官方统计不一致。这里没有 ChatGPT 网页端各模型独立剩余次数，也不推算费用。

## 额度重置后如何刷新

从 v2.3.2 开始，桌面插件打开或可见时会在刷新周期中检查快照。查询依赖已登录且可从 PATH 启动的 Codex CLI。自动查询最短间隔 60 秒，手动查询最短间隔 3 秒。断网或登录失效时保留日志统计并标明过期状态，不会把未知额度记为 100%。独立浏览器和命令行报表仍只读取日志。

## 数据与隐私

- 只扫描 `CODEX_HOME`（默认 `~/.codex`）下的 `sessions` 和 `archived_sessions`。不需要 API Key。统计数据不会随更新请求发送。
- 插件将统计结果交给桌面宿主显示。浏览器面板只监听本机回环地址，运行期间本机其他进程也可能读取统计数据。退出时按 Ctrl+C。
- 汇总包含项目名、模型名、工具名、程序名和技能名。截图或分享 `npm run report` 的输出前请检查隐私。不要上传会话文件、令牌或账户配置。

## 常见问题

**未看到入口**　运行 `codex plugin list` 和 `codex mcp list`，确认插件已启用、桌面端能找到 `node`，并重新启动客户端。如果版本暂不支持侧栏入口，使用 `npm start`。

**统计为空**　确认当前用户的 Codex 日志目录，必要时在启动前设置 `CODEX_HOME`。仅使用网页端不会在本机生成这些日志。日志量较大时首次读取可能较慢。

**旧版本兼容**　优先使用宿主提供的 `${PLUGIN_ROOT}`。若 CLI 未展开它，则从默认插件缓存布局定位本版本。自定义缓存布局请使用浏览器模式。

[贡献指南](CONTRIBUTING.md) · [更新记录](CHANGELOG.md) · [安全反馈](SECURITY.md)

独立社区项目，与 OpenAI 无官方隶属关系。界面当前为简体中文。
