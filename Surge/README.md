# SpotifyLyrics · Surge

在 iPhone、iPad 和 Mac 的 Surge 6 中添加同一个 SpotifyLyrics 模块。Spotify 保留应用语言。补词时，插件优先用简体中文曲名和艺人名查询 QQ 音乐等曲库。此构建的版本为 `2026.12.31.2`。远端实际版本以模块详情为准。[正式订阅](https://github.com/hhhoratioxu/Spotify-Plugin/releases/latest/download/SpotifyLyrics.sgmodule) · [Dev 订阅](https://raw.githubusercontent.com/hhhoratioxu/Spotify-Plugin/dev/Surge/script/SpotifyLyrics.sgmodule) · [设置与验证范围](Docs/SpotifyLyrics.md)

没有歌词卡片时，在 iPhone 的「策略」页或 Mac 的 Panels 菜单找到 **SpotifyLyrics**，点刷新核对本机脚本和 HTTPS 解密开关。把模块的「补词日志」设为 `true`，重新打开 Spotify 并切歌，三分钟内再刷新。若只查看《傻笑》，把 `LOOKUP_TRACK` 设为 `3xq7azfdQ3ESaxBDnioxmS`。保留 `all` 可看所有请求，包括其他歌曲的预加载。排查后关掉日志，恢复 `all` 并刷新。[查看各条状态的含义](Docs/SpotifyLyrics.md#完全没有歌词时)

此版本修复播放列表、自动续播、空歌词卡片和不同歌曲同时查询时的问题。iOS 的播放脚本使用独立 WebView，并减少改写批量元数据时的内存分配。仅在有可靠录音证据时匹配现场版。iPhone 上卡片是否可见、整条 VPN 的内存峰值以及 Mac 播放界面仍需实机核对。[自动测试和回放记录](../docs/acceptance.md)
