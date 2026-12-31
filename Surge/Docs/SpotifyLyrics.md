# SpotifyLyrics · Surge 6

本地构建版本为 `2026.12.31.2`，更新时间为 2026-12-31 12:54:13（UTC+8）。iPhone、iPad 和 Mac 使用同一个 Surge 6 模块，插件自动选择各平台的规则。远程订阅的版本以模块详情为准。[正式订阅](https://github.com/hhhoratioxu/Spotify-Plugin/releases/latest/download/SpotifyLyrics.sgmodule) · [Dev 订阅](https://raw.githubusercontent.com/hhhoratioxu/Spotify-Plugin/dev/Surge/script/SpotifyLyrics.sgmodule)

可以继续使用 English (UK)、繁体中文或其他语言。插件保留 Spotify 的语言请求，曲名、艺人名和专辑名按应用原样显示。搜索用的名字只在后台处理，歌词译文语言仍由 `TARGET_LANGUAGE` 决定。

## 后台怎样找词

1. 向 QQ 音乐、网易云音乐、酷狗和酷我搜索前，插件在本地把繁体曲名和艺人名转为简体。例如 `夢裡花 張韶涵` 会用 `梦里花 张韶涵` 查找，返回的专辑名也按相同规则核对。
2. 遇到缺少中文名的英文署名或歌名，优先用同一曲目 ID 查询 Spotify 公开的中文资料。插件核对曲目 ID、URI、时长、署名人数和录音版本。两份资料都提供 ISRC 时，该录音编号也必须一致。中文语言偏好只用于插件自己的后台查询。核实后的中文资料可在缓存容量内复用一天。
3. 找不到可靠的中文名时保留原名。若有经过核对的录音署名，也可用该艺人登记的中文别名。对同名歌曲仍逐一核对完整署名、版本和时长。无法区分时放弃该来源。原有歌词和翻译功能不受搜索失败影响。

已有可用的同步歌词或命中缓存时不为搜索另查中文资料。国际来源 LRCLIB 仍先按原始曲名、艺人和专辑精确查找。插件不把英文名交给机器翻译猜测音译。 不同曲目的艺人 ID 完全可核对时，可以在本机复用已验证的中文署名。共享缓存内最多保存 16 个艺人 ID 与中文名，每项最多一天。

网易云的曲库可能用日文作艺人主名，把中文名和英文名放在同一艺人的别名栏。插件核对这些署名和每位合唱者，再核对歌名、时长与录音版本。两位不同的艺人共用一个别名且录音无法区分时，会保留原响应。识别别名使用已有搜索结果，无需额外联网。[跨语言曲库示例](../../docs/localized-artist-matching.md#曲库实际使用的名字)

中文原词保持，其他语言按目标设置进入翻译。中外文混合句保留中文片段，语言未知的纯汉字保留。Mac 的逐行同步和静态 JSON 歌词可在同一行记录中显示原词和译文。包含逐字时间轴的原词继续使用 Spotify 原有结构。[多语言修复记录](../../docs/translation-2026-11-15.md)

优先核对同一专辑。跨专辑搜索要求曲名和全部艺人相符、时长差不超过 1 秒，且能确定唯一录音。现场、混音和翻唱版本继续分开核对。 如果 Spotify 曲名省略了 Live，仍需核对具体演唱会。缺专辑时，仅在毫秒时长、发行日期、年份和所有歌手能交叉验证且录音唯一时才接受。[《千里之外》实测的曲库差异](../../docs/localized-artist-matching.md#曲库实际使用的名字)

- QQ 音乐会出现同名艺人编号为 0 的记录。插件排除明确无效的署名。剩下多个无法区分的录音时，继续尝试其他来源。
- 网易云音乐的精选集可能重复收录同一首歌。只有候选曲名、每位艺人的编号、有效 MV 编号及曲库登记的高音质文件大小都相同，且时长与 Spotify 精确到毫秒一致时，才合并这些跨专辑候选。核对只用搜索结果里的元数据，无需下载音频或视频。
- LRCLIB 可合并时长和歌词证据完全相同的候选。酷狗只接受可核实的唯一时长。酷我只缩短搜索词，最终仍核对完整曲名和所有歌手。

自动模式为 QQ 音乐搜索预留最多 2.4 秒，剩余时间不足时缩短。所有来源共用原有的 7 秒搜索预算，串行查询。旧版未命中的缓存会自动失效，已有成功缓存继续使用。 iPhone 优先保留当前查询。另一首歌收到 404 时最多可并行补查一首，同一首歌不会重复联网。额外的冷请求忙时原样返回。Mac 最多允许四首歌独立查询。

## 安装与更新

本地安装包适用于 Surge 6。将压缩包内的 `SpotifyLyrics.sgmodule` 和 `script` 文件夹一同放到 Surge 当前配置文件所在的目录。使用 iCloud 同步配置时，可通过「文件」进入 Surge 的 iCloud 配置目录。保留 `script/SpotifyLyricsSurge6/` 下的文件路径。[Surge 模块与脚本路径](https://manual.nssurge.com/profile/module.html) · [脚本路径说明](https://manual.nssurge.com/scripting/overview.html)

1. 在 Surge 的「模块」中启用 `SpotifyLyrics`，同一台设备只启用一份歌词处理模块。
2. 使用已安装且信任的 Surge CA 证书并开启 HTTPS 解密。模块仅加入 `spclient.wg.spotify.com` 和 `*-spclient.spotify.com`。
3. 在 Surge 模块详情中确认版本 `2026.12.31.2`，再重新打开 Spotify 并切换歌曲。无需选择手机版或 Mac 版。

已使用[正式订阅](https://github.com/hhhoratioxu/Spotify-Plugin/releases/latest/download/SpotifyLyrics.sgmodule)的设备可直接更新原模块。使用 [Dev 订阅](https://raw.githubusercontent.com/hhhoratioxu/Spotify-Plugin/dev/Surge/script/SpotifyLyrics.sgmodule) 时也只更新原模块。两个地址的更新进度可能不同。远程模块的三个运行脚本均指向固定提交，更新时请先确认模块版本号和脚本下载状态。

## 设置

| 参数 | 默认值 | 作用 |
| --- | --- | --- |
| `TRANSLATION_ENABLED` | `true` | 中文原词保持；翻译其他语言，混合句保留中文；失败保留官方响应 |
| `TARGET_LANGUAGE` | `zh-CN` | 默认简体；`zh-TW` 繁体、`en` 英文、`ja` 日文、`ko` 韩文 |
| `FALLBACK_PROVIDER` | `auto` | 无词时核对六源；官方静态歌词尝试升级为真实同步歌词；可选 `lrclib` / `qq` / `netease` / `kugou` / `kuwo` / `lyricsovh` / `off` |
| `DISCOVER_MISSING` | `true` | 尝试补全原生歌词入口，保留已有卡片。只有 Spotify 发出歌词请求后才能查词 |
| `PREFERRED_SOURCE` | `auto` | 仅 auto 补词模式生效；优先尝试所选来源，其他来源继续兜底，已有成功缓存优先。 可选：`auto`, `lrclib`, `qq`, `netease`, `kugou`, `kuwo`, `lyricsovh`。 |
| `MEMORY_MODE` | `standard` | standard 为 128 条和 64000 字符；compact 为 64 条和 32000 字符，旧歌更早淘汰，较长记录可能不缓存。 可选：`standard`, `compact`。 |
| `FETCH_ARTWORK_COLOR` | `true` | 关闭可省去额外取色请求；已有配色仍可复用，否则使用中性灰，补词和翻译保留。 可选：`true`, `false`。 |
| `FALLBACK_OFFSET_MS` | `0` | 仅影响所有备用来源的逐行同步歌词。正数延后、负数提前，默认 0；不影响官方原词，无时间轴歌词不移动。 可选：`0`, `-500`, `-1000`, `-2000`, `-5000`, `500`, `1000`, `2000`, `5000`。 |
| `FALLBACK_MODE` | `synced` | synced 默认继续寻找逐行时间轴；fast 对完全无词歌曲可返回首份核对通过的纯文本。“替换官方非同步歌词”开启时，两种模式都只用真实同步歌词升级官方静态歌词。 可选：`synced`, `fast`。 |
| `NETWORK_MODE` | `online` | online 正常补词与翻译；cache-only 仅使用有效缓存，未缓存的歌曲无法补词，未缓存的句子不联网翻译。不影响 Spotify 自身联网。 可选：`online`, `cache-only`。 |
| `REPLACE_UNSYNCED` | `true` | 开启：官方只有静态歌词时尝试备用同步源；未匹配保留官方原词。关闭：保留官方静态歌词，完全无词时的补词及翻译仍正常。 可选：`true`, `false`。 |
| `SOURCE_TRANSLATIONS` | `true` | 目标为简体中文时，可复用逐行严格对齐的来源译文。关闭后使用翻译服务。 |
| `LOOKUP_LOG` | `false` | 临时开启日志和面板记录。显示最近三分钟的阶段、结果与 HTTP 状态码。关闭后刷新面板可清除本地状态。 |
| `LOOKUP_TRACK` | `all` | 只筛选诊断记录。填入一个 22 位 Spotify 曲目 ID 后，日志和面板只显示该曲的卡片与歌词请求。默认 `all` 包含全部阶段和预加载歌曲。 |

Surge 的模块参数页列出了每个选项的中文用途、默认值和常用填法。在该页编辑一次即可应用至所有脚本。繁体中文使用 `TARGET_LANGUAGE=zh-TW`。[Surge 模块参数表](https://manual.nssurge.com/profile/module.html#parameter-tables)

取得可用插件译文时保留原词及时间轴并写入新的译文列表；服务失败或没有可用结果时保留完整官方响应与原生译文。关闭翻译同样保留官方响应。补源核对歌名、艺人和时长，优先同专辑，跨专辑列表搜索要求唯一，LRCLIB 签名结果需通过严格身份、时长与版本校验；来源没有收录时不能凭空补全歌词。

## 正文上限与验证

本次用 macOS 的 Surge 6.13.1 脚本测试器分别回放[《傻笑》](https://open.spotify.com/track/3xq7azfdQ3ESaxBDnioxmS)和[《千里之外》](https://open.spotify.com/track/76fA8sJqN2JGonoyv474Uj)。九组回放均选中对应录音。原版《傻笑》与演唱会版《千里之外》使用不同的公开曲目编号。后者的 `clientLanguage=en-GB` 与显式端口 `:443` 可以匹配本模块。测试用的歌词 404、卡片、歌词和时间点均为模拟输入。没有播放音乐，无法由此判断手机真实状态码、卡片显示或是否会自动请求歌词。[逐项记录](../../evidence/surge6-playback-discovery.json)

入口支持单曲及批量元数据、卡片、播放列表、自动续播与播放状态。批量响应可为 Protobuf 或带有明确 Track 类型的 ProtoJSON。只接受能核对歌曲 URI 和 GID 的 TRACK_V4。异常、重复的控制字段、受限响应和不支持的结构会保留原文。最多处理 100 条批量曲目和 300 个播放列表曲目，入口不等待联网搜索。[批量结构](https://github.com/librespot-org/librespot/blob/dev/protocol/proto/extended_metadata.proto) · [曲目扩展](https://github.com/librespot-org/librespot/blob/dev/protocol/proto/entity_extension_data.proto) · [ProtoJSON](https://protobuf.dev/programming-guides/json/)

批量预载超过 16 首时，曲目信息只使用部分缓存，给已有歌词和译文留出空间。macOS JavaScriptCore 的 48 组入口测试中最高约 28.3 MB。另 16 组测试同时运行三个脚本，顺序切换 40 首时最高约 10.3 MB，保留 8 个不同曲目的执行环境时最高约 31.5 MB。这些桌面测量不含 iPhone 的 VPN、WebView 和网络缓冲，不能据此判定整个 iPhone VPN 峰值低于 40,000,000 字节。[入口测试](../../evidence/surge6-entry-playlists.json) · [连续及并发测试](../../evidence/surge6-playback-overlap.json)

### 之前的验证

在 Mac 的 Surge 脚本测试器中，用《遇见》的真实 Spotify 专辑《上一首情歌 (國語精選)》和空缓存分别核对了 QQ 歌曲搜索结果。模拟 QQ 返回 503 时，网易云也能匹配。测试只联网查公开曲目信息，歌词和时间轴使用自编样本。iOS 分支在 Mac 上回放，实机播放与 iPhone VPN 内存峰值仍待验证。[本次验证记录](../../evidence/surge6-catalog-replay.json)

上一版的《遇见》回放手动指定了 QQ 专辑 `The Moment`，没有覆盖 Spotify 收录在另一张精选集的情况。[旧版回放范围](../../evidence/surge6-simplified-lookup.json)

## 完全没有歌词时

先在 Surge 的模块详情中确认版本是 `2026.12.31.2`，只启用一份 SpotifyLyrics。检查 `DISCOVER_MISSING=true`、`FALLBACK_PROVIDER=auto` 和 `NETWORK_MODE=online`。

1. 在 iPhone 的「策略 / Policy」页或 Mac 的 Panels 菜单找到 **SpotifyLyrics**，点刷新。确认标题中的版本正确，并查看脚本和 HTTPS 解密开关。这一步只读本机 Surge 功能状态，不会改设置。[Surge 面板](https://manual.nssurge.com/tools/panel.html)
2. 临时把「补词日志」设为 `true`。排查单曲时，将「单曲筛选」设为分享链接中 `/track/` 后的 22 位编号，保留大小写，去掉问号和后面的参数。查[《傻笑》](https://open.spotify.com/track/3xq7azfdQ3ESaxBDnioxmS)填 `3xq7azfdQ3ESaxBDnioxmS`。编号 `76fA8sJqN2JGonoyv474Uj` 对应的是[《千里之外》演唱会版](https://open.spotify.com/track/76fA8sJqN2JGonoyv474Uj)。
3. 完全退出 Spotify 再打开，切到另一首歌后切回目标曲目。三分钟内刷新面板，查看「卡片」与「歌词」。面板显示「仅指定歌曲」时，两项都按路径中的完整曲目编号筛选。其他歌曲照常处理。
4. 想确认一般流量是否命中插件时，恢复 `LOOKUP_TRACK=all`。这个视图还会列出启动、单曲元数据、批量曲目或播放状态。每个阶段仅保留最近一次结果，不同阶段可能来自不同歌曲。

| 看到的记录 | 说明 |
| --- | --- |
| 没有面板或标题版本较旧 | 确认本设备已启用新版模块，且三个脚本都能加载。脚本列表中的名称均以 `SpotifyLyrics-` 开头。 |
| 脚本或 HTTPS 解密显示「关」 | 对应的全局开关处于关闭状态。两项都开启也不能证明对应域名的请求已成功解密。 |
| 日志已开但近三分钟没有记录 | 可能只读了客户端缓存，或没有命中脚本。检查 spclient 解密、脚本下载和其他可能先匹配同一请求的模块。[Surge 响应规则](https://manual.nssurge.com/scripting/http-response.html) |
| 「未见指定歌曲的卡片或歌词请求」 | 这三分钟没有观察到该曲的两个目标路径。核对编号，恢复 `all` 再试。如果只有其他歌曲的请求，不能据此判断目标曲是否有歌词。 |
| 「仅见请求」 | 还没有看到响应脚本完成。响应可能没有返回、超出正文上限，或由其他脚本处理。 |
| 「歌词卡片 HTTP 200 已补入入口」或「已有入口」 | 卡片阶段已完成。接着查找「歌词正文请求」。如果没有这条记录，客户端尚未触发补词。 |
| 「歌词 404 已补词」 | 原请求返回 404，插件生成了补充响应。显示结果仍由 Spotify 决定。 |
| 「歌词 404 保留」或「查询忙」 | 未得到可靠歌词、当前仅使用缓存或正在处理其他歌曲。可查看来源搜索日志。401、403、限流和权限提示均保留原响应。 |
| 「已生成补充歌词」但页面空白 | 已生成响应，仍需核对当前 Spotify 的显示行为。 |

在 Mac 版 Spotify 1.3.14.3042 的隔离测试里，客户端将歌词可用性查询结果视为新鲜的时间为 10 分钟。已缓存的无词结果可能阻止再次请求。查询闲置后 30 分钟回收缓存，与前一个时间值用途不同。这些时间只在这个 Mac 版本上确认。iPhone 的实际行为仍需验证。[桌面检查记录](../../Loon/Development/SpotifyMacMetadata20261114/evidence/desktop-contract-1.3.14.3042.json)

排查结束后关闭日志，将 `LOOKUP_TRACK` 恢复为 `all` 并刷新。你填写的编号保存在 Surge 的模块参数中。诊断记录最多七条，只含版本、时间、阶段状态、HTTP 状态码和筛选设置的校验值。插件不会将曲目编号、歌名、歌词、网址或凭据写入诊断记录。刷新面板时会移除超过三分钟或与当前设置不符的记录。反馈时只需发送面板状态文字。

| Surge 平台 | 歌词正文 | 单曲信息与歌词卡片 | 批量曲目、播放列表及自动续播 | 启动配置与播放状态 |
| --- | ---: | ---: | ---: | ---: |
| iPhone / iPad | 64,000 字节 | 64,000 字节 | 98,304 字节 | 32,000 字节 |
| Mac | 262,144 字节 | 131,072 字节 | 131,072 字节 | 131,072 字节 |

iOS 的一条请求脚本与四条响应脚本全部使用独立的 WebView 进程。Mac 请求脚本与两端手动刷新的面板使用 JSC，Mac 响应脚本使用 WebView。Surge 的 WebView 最多同时运行三个会话。VPN 进程仍需承担网络及缓冲开销，请勿把单个脚本或模拟器的读数当作整个 VPN 的内存峰值。[Surge 脚本引擎说明](https://manual.nssurge.com/scripting/overview.html#script-engine)

Surge 对解压后的响应应用 `max-size`，超过上限时直接透传。歌词 404 使用支持写入正文的二进制响应脚本，身份匹配成功时才写入补词。请求脚本保留压缩协商，并让播放器状态继续按 Spotify 的缓存策略运行。[Surge 响应脚本](https://manual.nssurge.com/scripting/http-response.html) · [Surge 脚本引擎](https://manual.nssurge.com/scripting/overview.html)

2026-11-30 用 Surge 官方 6.12 配置检查服务核对 iOS 与 Mac 的生效规则，用离线回放验证补词、跨语言艺人、非中文翻译、Mac 双语及超限放行。iPhone 实际播放和整个 Surge VPN 的 40 MB 目标待实机量测。[验证记录](../../evidence/surge6-validation.json)

2026-12-08 用同一曲目的英区英文和简体中文资料核对了《First Love》。Spotify 返回同一个 ID 和时长，艺人名分别为 Hikaru Utada 和宇多田光。Mac 上的 Surge 6.13 收到模拟歌词 404 后，从空缓存开始查询真实 Spotify 和 LRCLIB，取得 35 行有序的同步歌词，桌面预览字段也完整。另一次回放验证已有英文身份可以直接命中来源。运行过程没有播放音乐，Spotify 界面显示和 iPhone 整个 VPN 扩展峰值仍待实机验证。[歌曲](https://open.spotify.com/track/39HrUxcvKF3jtLz7fUDWXc)

仅在需要补词或尝试升级静态歌词时查询中文资料。没有缓存时，Surge 直接使用公开的 Spotify 嵌入页，不复制认证头或 Cookie。每次最多读取 48 KiB，等待上限 1.2 秒。若请求已结束并明确返回超时，且总预算充足，可串行重试一次。收到 HTTP 错误或格式异常时不重试。资料不完整时不会写入整曲未命中缓存。[早期 Mac 验证记录](../../evidence/surge6-locale-2026-12-08.json)

补充歌词优先保留歌词接口已有的有效配色；没有配色时，读取同一歌曲 Spotify 公开嵌入页的背景色，验证歌曲 ID 与颜色范围。普通句用黑色、高亮句用白色，过暗或过亮的背景在保留色调的基础上调整明度，使生成颜色的普通文字 / 背景对比度至少 3.2:1、高亮文字 / 背景至少 4.8:1；这些数值针对颜色字段，不包含客户端动画或透明度。旧缓存同样在读取时修正，不增加联网和缓存写入。

取得补充歌词后才取色，单次最多占用现有总预算中的 1.5 秒；公开元数据页已提供颜色时直接复用。成功缓存一天，失败短暂缓存五分钟并使用中性灰色。取色失败仍可返回已经找到的歌词。

Surge 版查曲目身份和配色时只请求公开的 Spotify 嵌入页，不重放 Spotify 授权、客户端令牌或 Cookie。歌词来源收到查询所需的公开曲目信息。启用在线翻译时，Google 翻译服务收到需要翻译的歌词文本。状态面板只在手动刷新时读本机功能开关和本地记录，不发送诊断通知或上传请求记录。

## 运行版本与接口

[固定运行脚本清单](../../provenance/runtime-release.json) · [维护源码](../../src/) · [独立验证](../../evidence/independence.json)

原始核心和适配逻辑为独立编写。Unicode Unihan 数据许可随运行脚本完整附带。[HTTP Response Script](https://manual.nssurge.com/scripting/http-response.html) · [HTTP / Storage API](https://manual.nssurge.com/scripting/api.html)

[其他客户端](../../README.md)
