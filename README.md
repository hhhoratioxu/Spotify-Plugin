# Spotify-Plugin

如果 iPhone 没有歌词按钮，请在 Surge 策略页刷新 **SpotifyLyrics** 面板。它可以显示脚本和 HTTPS 解密是否开启。临时启用 `LOOKUP_LOG=true`，可分开查看最近三分钟的卡片和歌词请求。要排除预加载的其他歌曲，给 `LOOKUP_TRACK` 填入分享链接中的 22 位曲目编号。[没有歌词卡片时怎样排查](Surge/Docs/SpotifyLyrics.md#完全没有歌词时)

**Surge 6 · 2026.12.31.2**　iPhone、iPad 和 Mac 使用同一个模块。Spotify 仍按你选择的语言显示曲名和艺人。补词时，插件在后台把繁体名称转为简体，并优先用已核实的中文名查询 QQ 音乐、网易云音乐、酷狗和酷我。中文原词保留，其他语言默认译为简体中文。[正式订阅](https://github.com/hhhoratioxu/Spotify-Plugin/releases/latest/download/SpotifyLyrics.sgmodule) · [Dev 订阅](https://raw.githubusercontent.com/hhhoratioxu/Spotify-Plugin/dev/Surge/script/SpotifyLyrics.sgmodule) · [安装与验证](Surge/Docs/SpotifyLyrics.md)

iOS 播放期间的请求和响应脚本都使用独立的 WebView 进程。插件能识别播放列表、自动续播和缺少内容的歌词卡片，允许两首不同歌曲同时补词。用《傻笑》和《千里之外》做脚本回放，分别选中《十二新作》原版和 2007 年演唱会版。回放使用公开曲目信息和自编测试文本。iPhone 卡片显示、整个 VPN 的内存峰值和 Mac 界面仍需实机验证。[验证条件和结果](docs/acceptance.md)

作者：Horatio / [hhhoratioxu](https://github.com/hhhoratioxu)。从原 [Proxy](https://github.com/hhhoratioxu/Proxy) 项目完整迁出的 Spotify 歌词补全与翻译插件，保留已有 **3.2.2** 核心、来源、匹配、时间轴、缓存和各客户端原生适配。

项目统一在 [hhhoratioxu/Spotify-Plugin](https://github.com/hhhoratioxu/Spotify-Plugin) 维护。完整迁移的安装链和历史校验见 [GitHub 迁移记录](evidence/github-migration-verification.json)。

**正式版历史：[v3.2.3 非中文歌词翻译修复](https://github.com/hhhoratioxu/Spotify-Plugin/releases/tag/v3.2.3)：中文原词保持，其他语言进入翻译；独立检查 626 项 Node / 18 项 Python、1011 项当前核心兼容与 2248 项历史基线通过。该正式版记录保留；本测试分支使用另一组经过核验的固定运行资源。** 详见 [多语言修复记录](docs/translation-2026-11-15.md)及[公开发布校验](evidence/release-v3.2.3.json)。

## 安装

| 客户端 | 订阅 / 导入文件 | 说明 |
| --- | --- | --- |
| Loon | [SpotifyLyrics.lpx](https://raw.githubusercontent.com/hhhoratioxu/Spotify-Plugin/dev/Loon/script/SpotifyLyrics.lpx) | iPhone / iPad 默认 `mobile`，Mac 选择 `macOS` |
| Surge | [正式订阅](https://github.com/hhhoratioxu/Spotify-Plugin/releases/latest/download/SpotifyLyrics.sgmodule) · [Dev 订阅](https://raw.githubusercontent.com/hhhoratioxu/Spotify-Plugin/dev/Surge/script/SpotifyLyrics.sgmodule) | [Surge 6 安装与设置](Surge/Docs/SpotifyLyrics.md)，只启用一份 |
| Egern | [SpotifyLyrics.yaml](https://raw.githubusercontent.com/hhhoratioxu/Spotify-Plugin/dev/Egern/script/SpotifyLyrics.yaml) | Egern 插件 |
| Quantumult X | [SpotifyLyrics.conf](https://raw.githubusercontent.com/hhhoratioxu/Spotify-Plugin/dev/QuantumultX/script/SpotifyLyrics.conf) | Quantumult X 重写 |
| Shadowrocket | [SpotifyLyrics.sgmodule](https://raw.githubusercontent.com/hhhoratioxu/Spotify-Plugin/dev/Shadowrocket/script/SpotifyLyrics.sgmodule) | Shadowrocket 模块 |
| Shadowrocket · 广告过滤 | [Spotify.sgmodule](https://raw.githubusercontent.com/hhhoratioxu/Spotify-Plugin/dev/Shadowrocket/script/Spotify.sgmodule) | [单独安装与设置](Shadowrocket/Docs/Spotify.md)，默认保留首页播客推荐 |

本地构建的 Surge 模块版本为 `2026.12.31.2`，Loon 的 Version Date 为 `2026-12-31 12:54:13`。远程订阅的版本以模块详情为准。[Loon 正式版安装入口](https://raw.githubusercontent.com/hhhoratioxu/Spotify-Plugin/main/Loon/script/SpotifyLyrics.lpx)

Loon 的插件名称与编号功能描述保持现有 WeatherKit 风格。五个入口的运行脚本均固定到新仓库的完整 Git 提交，哈希见 [runtime-release.json](provenance/runtime-release.json)，不再向旧 Proxy 下载运行脚本。

## 当前功能与限制

- 原有补词、逐行同步、翻译目标、来源与缓存参数保留；Spotify 原生有词时按原逻辑处理，不在迁移时更换核心。
- Loon Mac 提供原生逐行双语和无词补全适配，实际覆盖取决于来源收录情况及 Spotify 是否发出歌词请求。详见 [Dev 版本说明](docs/localized-artist-matching.md)。
- Loon 中可粘贴无法播放的曲目链接或 ISRC，手动运行「查找 Spotify 同录音版本」，从通知打开候选。Spotify 依据当前账号所在市场决定能否播放。
- iPhone 的验收目标为整个 Loon VPN 扩展峰值低于 40,000,000 字节，目前等待实机数据。
- 当前维护源码已取消整曲英语门槛：中文原词保持，其他语言使用所选翻译目标。两首反馈曲目的真实客户端显示仍待验证；v3.2.2 固定下载链接保留旧版，持续更新请使用下方新仓库 main 订阅。见 [多语言修复](docs/translation-2026-11-15.md)。
- Clash / Mihomo 没有本项目已实现的歌词正文改写入口。Spotify 路由仍由 Proxy 项目维护。

完整证据与边界见 [验收状态](docs/acceptance.md) 和 [macOS / iPhone 修复记录](docs/repair-2026-11-14.md)。

## 开发与验证

```sh
npm ci --ignore-scripts
npm run build
npm test
npm run test:baseline
npm run check:independent
```

构建使用本仓库 `src/`、锁定依赖和经过 SHA-256 核验的来源快照，不读取父 Proxy 的 Git 对象。`check:independent` 会在仓库之外、无 Git 数据库的临时目录重新安装依赖、构建并回归，不启动客户端或播放音乐。

- `src/`：当前维护源码，来自已恢复的工作基线。
- `node tools/surge-module.mjs` 生成带固定脚本的 Surge 6 本地安装文件，输出到 `build/surge6/`。
- `history/3.2.2/`：125 个原始历史文件，字节保持不变。
- 各客户端 `script/`：实际安装入口与运行脚本；`Docs/` 保存原生适配说明。
- `Loon/Development/`、`evidence/`：Mac 适配、离线测试、内存工具与实测记录，诊断不会自动部署。
- `provenance/`：191 个逻辑来源对象、恢复清单、运行脚本哈希和旧 / 新 Git 提交对照。
- `archive/`：历史 Egern 与隔离实验。默认构建不使用隔离实验核心。

原 Proxy 中的 **101 个 Spotify 相关提交**保存在 [archive/proxy-history 分支](https://github.com/hhhoratioxu/Spotify-Plugin/tree/archive/proxy-history)，并连接到当前开发历史。原作者、日期、提交说明与文件内容保留；过滤掉其他项目后提交 ID 会变化，对照见 [git-history.json](provenance/git-history.json)。历史版本中的原链接仅作来源记录保留。

私有迁移备份、node_modules、客户端配置、证书和账户凭据不上传。其他 Proxy、WeatherKit、MapKit 项目保持原状。详见 [迁移记录](docs/migration.md)、[许可证与来源](NOTICE.md)、[Loon 官方文档适配记录](Loon/Docs/OfficialReference.md)。
