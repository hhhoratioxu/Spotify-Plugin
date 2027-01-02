# Spotify 过滤模块 · Shadowrocket

[持续更新订阅](https://raw.githubusercontent.com/hhhoratioxu/Spotify-Plugin/dev/Shadowrocket/script/Spotify.sgmodule) · [固定版本 2027.01.02.1](https://github.com/hhhoratioxu/Spotify-Plugin/releases/download/shadowrocket-2027.01.02.1/Spotify.sgmodule)

本模块过滤首页、搜索和播放页的部分广告，并处理 Spotify 客户端的启动配置与账号属性响应。它不会开通 Premium。离线下载和音质等权限仍由 Spotify 决定。

## 安装或从上一版更新

1. 打开 Shadowrocket 的「配置 → 模块」。已添加持续更新订阅时，更新原模块即可。安装了旧版固定附件时，请停用旧版，点「＋」粘贴上方订阅地址。确认模块说明开头显示 **Shadowrocket 2027.01.02.1**。
2. 使用「配置」路由模式。当前配置需开启 HTTPS 解密并信任自己在 Shadowrocket 生成的证书。模块仅追加 `spclient.wg.spotify.com` 和 `*-spclient.spotify.com`。请勿安装他人提供的证书。
3. 重新应用当前配置。先单独测试本模块，其他 Spotify 模块（包括 [SpotifyLyrics](SpotifyLyrics.md)）可能处理相同的启动和播放页响应。
4. 按[上游安装说明](https://github.com/devchristian1337/loon-plugins/blob/b887f0db834cd91412dfbc69f7e09ff1f1a0bc1c/Plugins/Spotify.lpx)，在模块生效后从 Spotify 退出账号并重新登录一次，再完全关闭并重新打开应用。确认自己可以重新登录后再退出。

## 已启用但没效果

在「配置 → 当前配置 → 编辑配置 → 脚本 URL」里检查本模块的四个脚本是否下载成功。若有失败项，重新下载并对当前配置执行「使用配置」或「编译配置」。详见 [Shadowrocket 使用手册](https://github.com/LOWERTOP/Shadowrocket/wiki)。

需要排查时，在「配置 → 模块 → Spotify → 编辑参数」把 `check_config` 改为 `true`。允许 Shadowrocket 显示通知，保存并重新应用配置，再打开 Spotify 触发配置刷新。提示只显示配置接口类别、HTTP 状态和处理结果，**检查结束后改回 `false`**。

| 本机提示 | 含义与下一步 |
| --- | --- |
| 没有提示 | 先检查版本、通知权限、四个脚本下载状态和当前配置的 HTTPS 解密。应用可能尚未请求配置。 |
| HTTP 304 | 本次使用缓存，脚本没有收到正文。检查其他重写是否冲突，再重新登录。 |
| 没有二进制正文、未解压、未识别响应 | 脚本保留了原响应。排查时提供提示文字、Spotify 和小火箭版本即可。 |
| HTTP 200 · 已改写响应 | 该配置响应已被脚本处理。若仍有广告，请区分歌曲间插播、首页、搜索和播放页，记录提示中的接口类别。 |

无需提供账号、令牌、证书或完整请求内容。

## 过滤设置

| 参数 | 默认行为 | 如何调整 |
| --- | --- | --- |
| `discovery_match` | 隐藏播放页发现推荐 | `^` 隐藏，`(?!)` 显示 |
| `membership_match` | 隐藏设置页会员信息 | `^` 隐藏，`(?!)` 显示 |
| `ai_dj_match` | 隐藏 AI DJ 入口 | `^` 隐藏，`(?!)` 显示 |
| `hide_podcast_recs` | 保留首页播客推荐 | `false` 保留，`true` 隐藏。播客分类页不受影响 |

## 实现与验证

- 只在 `spotify.com` 及其子域的 UDP 443 使用 `REJECT-NO-DROP`，同一端口的其他 UDP 流量也会受影响。Gabo 返回空的 HTTP 200，四条空对象规则使用 `REJECT-DICT`。
- 启动、个性化、远程配置和属性请求共用同一组匹配条件。移除 `If-None-Match`、`If-Modified-Since`，请求未压缩正文。兼容路径尾斜杠、GET 和 POST 配置读取、带附加字段的配置外层消息及跨执行环境的二进制缓冲区。
- 四条响应规则使用[四个固定脚本](https://github.com/hhhoratioxu/Spotify-Plugin/tree/cffeeb1dfed91f56bded06b941c5984665d52c6c/Shadowrocket/script/Spotify)，每条上限 4 MiB，超时 10 秒。[原始与适配后脚本的 SHA-256](../../provenance/shadowrocket-spotify.json)
- 在仓库根目录执行 `node --test tools/shadowrocket-spotify.test.mjs` 可用合成响应复测。已完成离线测试，实体设备上的过滤效果仍待确认。

原作者为 [devchristian1337](https://github.com/devchristian1337/loon-plugins/blob/b887f0db834cd91412dfbc69f7e09ff1f1a0bc1c/Plugins/Spotify.lpx)，基于 2026-12-06 版及其 Surge 转换配置制作。[上游 MIT 许可](../script/Spotify/LICENSE)
