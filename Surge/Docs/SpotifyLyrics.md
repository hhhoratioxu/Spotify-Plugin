# SpotifyLyrics · Surge 6

Surge 6 模块版本为 `2026.12.01`。同一份模块自动按 iPhone、iPad 或 Mac 选择脚本规则。补词、翻译和时间轴使用 [Spotify-Plugin](https://github.com/hhhoratioxu/Spotify-Plugin) 的 3.2.2 核心。

中文原词保持，其他语言按目标设置进入翻译。中外文混合句保留中文片段，语言未知的纯汉字保留。Mac 的逐行同步和静态 JSON 歌词可在同一行记录中显示原词和译文。包含逐字时间轴的原词继续使用 Spotify 原有结构。[多语言修复记录](../../docs/translation-2026-11-15.md)

补词优先核对同专辑。列表搜索中的跨专辑结果要求歌名、歌手一致、时长差不超过 1 秒且结果唯一（LRCLIB 完全相同的重复歌词可合并）；LRCLIB 签名接口直接返回的候选经相同身份、时长与版本校验后可用，不要求 Spotify 提供专辑名，但不代表已证明全库唯一，排除混淆的现场、混音及翻唱版本。酷狗不提供专辑信息，仅接受同名、同歌手、时长吻合且录音时长唯一的结果；同一录音的重复歌词上传可合并候选。酷我的长标题只缩短搜索关键词，最终仍核对完整曲名和所有歌手。旧版本的失败缓存会自动失效，已有成功缓存继续使用。

## 安装与更新

本地安装包适用于 Surge 6。将压缩包内的 `SpotifyLyrics.sgmodule` 和 `script` 文件夹一同放到 Surge 当前配置文件所在的目录。使用 iCloud 同步配置时，可通过「文件」进入 Surge 的 iCloud 配置目录。保留 `script/SpotifyLyricsSurge6/` 下的文件路径。[Surge 模块与脚本路径](https://manual.nssurge.com/profile/module.html) · [脚本路径说明](https://manual.nssurge.com/scripting/overview.html)

1. 在 Surge 的「模块」中启用 `SpotifyLyrics`，同一台设备只启用一份歌词处理模块。
2. 使用已安装且信任的 Surge CA 证书并开启 HTTPS 解密。模块仅加入 `spclient.wg.spotify.com` 和 `*-spclient.spotify.com`。
3. 重新打开 Spotify。在 Surge 模块详情中可查看功能介绍和版本 `2026.12.01`。

已发布的远程模块可从 [GitHub Dev](https://raw.githubusercontent.com/hhhoratioxu/Spotify-Plugin/dev/Surge/script/SpotifyLyrics.sgmodule) 加载，实际版本以模块详情为准。远程模块的运行脚本使用固定提交。

## 设置

| 参数 | 默认值 | 作用 |
| --- | --- | --- |
| `TRANSLATION_ENABLED` | `true` | 中文原词保持；翻译其他语言，混合句保留中文；失败保留官方响应 |
| `TARGET_LANGUAGE` | `zh-CN` | 默认简体；`zh-TW` 繁体、`en` 英文、`ja` 日文、`ko` 韩文 |
| `FALLBACK_PROVIDER` | `auto` | 无词时核对六源；官方静态歌词尝试升级为真实同步歌词；可选 `lrclib` / `qq` / `netease` / `kugou` / `kuwo` / `lyricsovh` / `off` |
| `DISCOVER_MISSING` | `true` | 尝试适配原生入口，不保证客户端发起歌词请求 |
| `PREFERRED_SOURCE` | `auto` | 仅 auto 补词模式生效；优先尝试所选来源，其他来源继续兜底，已有成功缓存优先。 可选：`auto`, `lrclib`, `qq`, `netease`, `kugou`, `kuwo`, `lyricsovh`。 |
| `MEMORY_MODE` | `standard` | standard 为 128 条和 64000 字符；compact 为 64 条和 32000 字符，旧歌更早淘汰，较长记录可能不缓存。 可选：`standard`, `compact`。 |
| `FETCH_ARTWORK_COLOR` | `true` | 关闭可省去额外取色请求；已有配色仍可复用，否则使用中性灰，补词和翻译保留。 可选：`true`, `false`。 |
| `FALLBACK_OFFSET_MS` | `0` | 仅影响所有备用来源的逐行同步歌词。正数延后、负数提前，默认 0；不影响官方原词，无时间轴歌词不移动。 可选：`0`, `-500`, `-1000`, `-2000`, `-5000`, `500`, `1000`, `2000`, `5000`。 |
| `FALLBACK_MODE` | `synced` | synced 默认继续寻找逐行时间轴；fast 对完全无词歌曲可返回首份核对通过的纯文本。“替换官方非同步歌词”开启时，两种模式都只用真实同步歌词升级官方静态歌词。 可选：`synced`, `fast`。 |
| `NETWORK_MODE` | `online` | online 正常补词与翻译；cache-only 仅使用有效缓存，未缓存的歌曲无法补词，未缓存的句子不联网翻译。不影响 Spotify 自身联网。 可选：`online`, `cache-only`。 |
| `REPLACE_UNSYNCED` | `true` | 开启：官方只有静态歌词时尝试备用同步源；未匹配保留官方原词。关闭：保留官方静态歌词，完全无词时的补词及翻译仍正常。 可选：`true`, `false`。 |
| `SOURCE_TRANSLATIONS` | `true` | 目标为简体中文时，可复用逐行严格对齐的来源译文。关闭后使用翻译服务。 |

Surge 的模块参数页列出了每个选项的中文用途、默认值和常用填法。在该页编辑一次即可应用至所有脚本。繁体中文使用 `TARGET_LANGUAGE=zh-TW`。[Surge 模块参数表](https://manual.nssurge.com/profile/module.html#parameter-tables)

取得可用插件译文时保留原词及时间轴并写入新的译文列表；服务失败或没有可用结果时保留完整官方响应与原生译文。关闭翻译同样保留官方响应。补源核对歌名、艺人和时长，优先同专辑，跨专辑列表搜索要求唯一，LRCLIB 签名结果需通过严格身份、时长与版本校验；来源没有收录时不能凭空补全歌词。

## 正文上限与验证

| Surge 平台 | 歌词正文 | 单曲元数据与歌词卡片 | 批量元数据、启动配置与播放器状态 |
| --- | ---: | ---: | ---: |
| iPhone / iPad | 64,000 字节 | 64,000 字节 | 32,000 字节 |
| Mac | 262,144 字节 | 131,072 字节 | 131,072 字节 |

Surge 对解压后的响应应用 `max-size`，超过上限时直接透传。响应脚本使用 WebView。歌词 404 使用支持写入正文的二进制响应脚本，身份匹配成功时才写入补词。请求脚本保留压缩协商，并让播放器状态继续按 Spotify 的缓存策略运行。[Surge 响应脚本](https://manual.nssurge.com/scripting/http-response.html) · [Surge 脚本引擎](https://manual.nssurge.com/scripting/overview.html)

2026-11-30 用 Surge 官方 6.12 配置检查服务核对 iOS 与 Mac 的生效规则，用离线回放验证补词、跨语言艺人、非中文翻译、Mac 双语及超限放行。iPhone 实际播放和整个 Surge VPN 的 40 MB 目标待实机量测。[验证记录](../../evidence/surge6-validation.json)

补充歌词优先保留歌词接口已有的有效配色；没有配色时，读取同一歌曲 Spotify 公开嵌入页的背景色，验证歌曲 ID 与颜色范围。普通句用黑色、高亮句用白色，过暗或过亮的背景在保留色调的基础上调整明度，使生成颜色的普通文字 / 背景对比度至少 3.2:1、高亮文字 / 背景至少 4.8:1；这些数值针对颜色字段，不包含客户端动画或透明度。旧缓存同样在读取时修正，不增加联网和缓存写入。

取得补充歌词后才取色，单次最多占用现有总预算中的 1.5 秒；公开元数据页已提供颜色时直接复用。成功缓存一天，失败短暂缓存五分钟并使用中性灰色。取色失败仍可返回已经找到的歌词。

脚本不写入或记录 Spotify 授权令牌；仅在同一 Spotify 服务域名查询元数据时使用当前请求授权。歌词来源收到歌曲信息，Google 翻译服务收到待翻译歌词文本。取色仅向 `open.spotify.com` 发送歌曲 ID，不附带当前请求的 Spotify 授权、客户端令牌或 Cookie；无需新增解密域名。没有诊断通知或定时监测。

## 运行版本与接口

[固定运行脚本清单](../../provenance/runtime-release.json) · [维护源码](../../src/) · [独立验证](../../evidence/independence.json)

原始核心和适配逻辑为独立编写。Unicode Unihan 数据许可随运行脚本完整附带。[HTTP Response Script](https://manual.nssurge.com/scripting/http-response.html) · [HTTP / Storage API](https://manual.nssurge.com/scripting/api.html)

[其他客户端](../../README.md)
