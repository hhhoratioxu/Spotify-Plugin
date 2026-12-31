# SpotifyLyrics Dev · 录音署名与同录音版本

版本日期为 **2026-11-19 09:17:39（UTC+8）**。手机在 Loon 保留 `mobile`，Mac 选择 `macOS`。[Loon Dev 订阅](https://raw.githubusercontent.com/hhhoratioxu/Spotify-Plugin/dev/Loon/script/SpotifyLyrics.lpx)

补词先走原有匹配。遇到来源查无匹配，且 Spotify 元数据提供有效 ISRC 时，可在原请求预算内向 MusicBrainz 查一次录音署名。只接受符合曲名和时长的录音。有多个同码登记时优先验证指向同一首 Spotify 曲目的公开链接。缺少该链接时，必须核对所有 Spotify 署名和目录别名的一一对应。得到的别名按艺人分组再搜索与比对，适用于目录收录的各地区艺人和语种。仅有弱名称相似度、多人别名冲突，以及缺少录音证据的跨语种署名继续保留原响应。[MusicBrainz API](https://musicbrainz.org/doc/MusicBrainz_API) · [艺人别名](https://musicbrainz.org/doc/Aliases)

查询中文来源时优先使用已确认的中文署名。匹配仍核对曲名、全部艺人、时长、专辑和录音版本。已有有效歌词和翻译可继续复用，旧的查无结果记录按新的来源修订重新查询。中文原词保留，其他语言按插件选择的目标语种翻译。现有双语署名及 Jay Chou、Stefanie Sun 等已确认别名也可以直接匹配。

曲目无法播放时，在 Loon 的 SpotifyLyrics 设置中填入公开 Spotify 曲目链接或 ISRC，然后手动运行「查找 Spotify 同录音版本」。插件从公开目录找出同一录音的其他 Spotify 链接，最多展示三个，点击通知打开。候选是否可播由 Spotify 当前账号和地区决定。曲目下架或账号所在地区没有获授权发行时无法通过插件播放。[Spotify 曲目重新关联规则](https://developer.spotify.com/documentation/web-api/concepts/track-relinking)

补词自动查询只发送公开 ISRC，单次最大 32 KiB、等待至多 1.2 秒。版本查找只在手动运行时查询，最多两个请求。两者共用 MusicBrainz 协作限频，普通播放和原生歌词照旧运行。[MusicBrainz 限频](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting)

Loon Mac 的 Dev 构建也纳入先前的桌面适配。已有的 JSON 曲目信息可交给原有缓存，成功取得的备用歌词包含桌面所需的预览字段，Spotify 预载另一首歌时当前曲目的翻译可继续。Mac 验收以歌词功能为准，iOS 的目标为整个 Loon VPN 扩展峰值低于 40,000,000 字节。

GitHub 仓库更名为 [Spotify-Plugin](https://github.com/hhhoratioxu/Spotify-Plugin)。Loon 内现有插件名保持 SpotifyLyrics。本次按用户要求构建和发布 Dev，未运行回归或设备测试。

## 曲库实际使用的名字

### 2026-12-31 · 《千里之外》的演唱会版本

Spotify 的[这条录音](https://open.spotify.com/track/76fA8sJqN2JGonoyv474Uj)曲名没有 Live，但专辑为《周杰倫2007世界巡迴演唱會》，时长 257,133 毫秒。英语、简中和繁中公开资料里的 [Jay Chou](https://open.spotify.com/artist/2elBjNSdBE2Y3f0j1mjrql) 与[周杰倫](https://open.spotify.com/artist/2elBjNSdBE2Y3f0j1mjrql)使用同一艺人 ID，Fei Yu-ching 与[費玉清](https://open.spotify.com/artist/6aSJ9LaNaHOKiPchLDYGYl)也使用同一艺人 ID。网易云把 Yu-Ching Fei 列在费玉清的艺人别名中。完整英文署名可离线转换，省去一次网络查询。单独的 Fei 或 Yu-ching 无法确认艺人。

[QQ 音乐](https://y.qq.com/n/ryqq/songDetail/0011wZyw0QhSI7)和[网易云](https://music.163.com/song?id=185733)把演唱会录音标为 Live。歌手阵容和曲名必须一致，时长差不得超过一秒。只允许省略通用现场标记。专辑名称要能核对，包含年份的演唱会标题可省略一位署名歌手的前缀。城市、场次、翻唱和混音等差异都保留。

首次请求只有曲目 ID 时，Spotify 公开嵌入页可能没有专辑。此时需要有年份的演唱会、精确到非整秒的相同时长和相符的发行日，且结果唯一。两边发行日期允许相差一个日历日。这首歌在 Spotify 的公开日期为 2008 年 1 月 31 日，网易云为 1 月 30 日。只有整秒且同时存在合理的录音室版与现场版时，放弃该来源。[回放结果](../evidence/surge6-playback-discovery.json)

**其他歌手也使用同一套匹配规则。** Surge 在公开资料中看到艺人 URI 和中文名后，最多缓存 16 个对应关系，每项保留一天。后续曲目有可核对的 Spotify 艺人 ID 时，可以复用同一人的中文名。缓存没有取代曲名、版本、时长和全体歌手核对。缺少 ID、出现冲突或重名时，不从别人的记录推测中文名。Spotify 界面与语言请求保持原状。

### 2026-12-31 · 合唱署名

[《傻笑》](https://open.spotify.com/track/3xq7azfdQ3ESaxBDnioxmS)时长 289,960 毫秒。Spotify 的公开资料在英区英文下署名 Jay Chou 和 Cindy Yen，简中与繁中下署名周杰倫和袁詠琳。三组资料中两位艺人的 Spotify URI 分别对应[周杰伦](https://open.spotify.com/artist/2elBjNSdBE2Y3f0j1mjrql)和[袁咏琳](https://open.spotify.com/artist/3IXhSUXNXO7Z6GnYufgpKR)。插件只使用核实过的完整艺名。单独的 Cindy 不能当作 Cindy Yen。

在 QQ 音乐和网易云音乐中，搜索「傻笑 周杰伦 袁咏琳」分别命中 [003t0fFq4JbjaR](https://y.qq.com/n/ryqq/songDetail/003t0fFq4JbjaR) 和 [25653003](https://music.163.com/song?id=25653003)。歌名、两位歌手、专辑与时长共同参与判断。该曲目的编号只用于验证。运行脚本对所有曲目使用同一套署名、版本和时长检查，未知艺名优先查询同一 Spotify 曲目的公开资料。核实失败时不猜测别名。[验证记录](../evidence/surge6-iphone-discovery.json)

### 2026-12-08 · 多语种艺名

2026 年 12 月 8 日，以《First Love》核对了三个公开曲库。你可以继续使用英文系统和中文译文，插件会用曲库登记的名字识别艺人。

| 来源 | 实际查询结果 |
| --- | --- |
| 网易云音乐 | 用「宇多田光」、`Hikaru Utada` 和「宇多田ヒカル」搜索，首项都是录音 `22786083`。主名为「宇多田ヒカル」，中文名与英文名登记在艺人 `18122` 的别名栏。[网易云曲目](https://music.163.com/song?id=22786083) |
| QQ 音乐 | 单搜三种艺人名都能找到「宇多田光」。加上歌名 `First Love` 后，中文名和日文名都命中曲目 `0029CVxG4QngaW`，英文名没有歌曲建议。单搜 `Jay Chou` 和 `Stefanie Sun` 分别返回「周杰伦」和「孙燕姿」。插件的歌曲搜索接口在此次三种查询中均返回 HTTP 500。[QQ 英文艺人查询](https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?key=Hikaru%20Utada&format=json) · [QQ 曲目](https://y.qq.com/n/ryqq/songDetail/0029CVxG4QngaW) |
| LRCLIB | 《First Love》的同名专辑下有分别署中文、英文、日文艺人名的 257 秒记录，各有独立条目编号。[中文署名](https://lrclib.net/api/get/6642373) · [英文署名](https://lrclib.net/api/get/13629) · [日文署名](https://lrclib.net/api/get/13630) |

网易云的艺人别名只用于核对搜索结果里的同一艺人。合唱需要每个署名都能对应，专辑、时长和录音版本也要符合已有规则。这次核对使用公开元数据，双端自动回归使用自编的歌词样本。
