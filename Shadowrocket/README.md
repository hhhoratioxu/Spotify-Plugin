# Spotify · Shadowrocket

| 模块 | 用途 | 安装与设置 |
| --- | --- | --- |
| [Spotify.sgmodule](https://raw.githubusercontent.com/hhhoratioxu/Spotify-Plugin/dev/Shadowrocket/script/Spotify.sgmodule) | 过滤广告和推荐，默认保留首页播客推荐 | [四项过滤设置](Docs/Spotify.md) |
| [SpotifyLyrics.sgmodule](https://raw.githubusercontent.com/hhhoratioxu/Spotify-Plugin/dev/Shadowrocket/script/SpotifyLyrics.sgmodule) | 补全并翻译歌词 | [歌词设置](Docs/SpotifyLyrics.md) |

两个模块都处理部分启动和播放页响应。测试时请先单独启用需要的模块，方便判断效果。

## SpotifyLyrics

原生入口为 `script/SpotifyLyrics.sgmodule`，保留自身适配，不移入 Surge engine 参数。[安装与兼容说明](Docs/SpotifyLyrics.md)。本轮未做设备验收，见[验收状态](../docs/acceptance.md)。
