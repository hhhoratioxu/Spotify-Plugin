# Spotify 过滤模块 · Shadowrocket

[订阅 Spotify.sgmodule](https://raw.githubusercontent.com/hhhoratioxu/Spotify-Plugin/dev/Shadowrocket/script/Spotify.sgmodule) · [固定版本 2027.01.02](https://github.com/hhhoratioxu/Spotify-Plugin/releases/download/shadowrocket-2027.01.02/Spotify.sgmodule)

本模块过滤首页、搜索和播放页的部分广告，并处理 Spotify 客户端的启动配置与账号属性响应。它不会开通 Premium。离线下载和音质等权限仍由 Spotify 决定。

## 安装

1. 复制上方订阅链接，在 Shadowrocket 的「配置 → 模块 → ＋」中粘贴并下载。选择订阅或固定版本中的一个即可。
2. 启用模块，使用「配置」路由模式。当前配置需开启 HTTPS 解密并信任自己在 Shadowrocket 生成的证书。模块仅追加 `spclient.wg.spotify.com` 和 `*-spclient.spotify.com`。请勿安装他人提供的证书。
3. 重新打开 Spotify。已有 [SpotifyLyrics](SpotifyLyrics.md) 或其他 Spotify 模块时，建议先单独测试。多个模块可能同时改写 `bootstrap`、`customize` 和 `scrollsita` 响应。

## 编辑参数

点开模块的「编辑参数」即可调整。保存后重新应用配置，无需手动放置 JavaScript 文件。

| 参数 | 默认行为 | 如何调整 |
| --- | --- | --- |
| `discovery_match` | 隐藏播放页发现推荐 | `^` 隐藏，`(?!)` 显示 |
| `membership_match` | 隐藏设置页会员信息 | `^` 隐藏，`(?!)` 显示 |
| `ai_dj_match` | 隐藏 AI DJ 入口 | `^` 隐藏，`(?!)` 显示 |
| `hide_podcast_recs` | 保留首页播客推荐 | `false` 保留，`true` 隐藏。播客分类页不受影响 |

## 实现与验证

- 仅对 `spotify.com` 及其子域的 UDP 443 使用 `REJECT-NO-DROP` 来促使常用的 HTTP/3 连接回退。此规则也会影响这些域名在该端口上的其他 UDP 流量，不覆盖其他端口的 QUIC。
- Gabo 用 `REJECT-200` 直接返回空响应，省去请求脚本和模拟服务器响应头。四条空对象规则使用 `REJECT-DICT`。保留两条删除 `If-None-Match` 的请求头规则。
- 五条响应规则共用四个[固定版本脚本](https://github.com/hhhoratioxu/Spotify-Plugin/tree/39b70a3a2e4b61c31ce3ceb8044a881d8ba67e43/Shadowrocket/script/Spotify)，每条上限 4 MiB，超时 10 秒。脚本适配二进制正文、状态码和首页参数。[原始与适配后脚本的 SHA-256](../../provenance/shadowrocket-spotify.json)
- 可在仓库根目录执行 `node --test tools/shadowrocket-spotify.test.mjs`，用合成响应检查过滤范围、参数组合、二进制处理与异常放行。尚未用 Shadowrocket 实机验证导入和播放效果。

原作者为 [devchristian1337](https://github.com/devchristian1337/loon-plugins/blob/b887f0db834cd91412dfbc69f7e09ff1f1a0bc1c/Plugins/Spotify.lpx)，基于 2026-12-06 版及其 Surge 转换配置制作。[上游 MIT 许可](../script/Spotify/LICENSE) · [Shadowrocket 使用手册](https://github.com/LOWERTOP/Shadowrocket/wiki)
