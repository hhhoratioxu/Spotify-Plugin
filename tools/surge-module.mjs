import {copyFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {runtimeURL,verifyRuntimeArtifacts} from './runtime-release.mjs';
import {surgeVersion} from '../src/surge-status.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const runtimeDir='Surge/script/';
const localPath='script/SpotifyLyricsSurge6/';
const names={request:'SpotifyLyrics.Request.js',lyrics:'SpotifyLyrics.js',entry:'SpotifyLyrics.Entry.js'};
export {surgeVersion};
const settings={
  TRANSLATION_ENABLED:{value:'true',label:'歌词翻译',help:'翻译非中文歌词，保留中文原词。'},
  TARGET_LANGUAGE:{value:'zh-CN',label:'翻译语言',help:'zh-CN 简体中文、zh-TW 繁体中文、en 英文、ja 日文、ko 韩文。'},
  FALLBACK_PROVIDER:{value:'auto',label:'备用歌词源',help:'auto 自动查找，off 关闭补词。可指定 LRCLIB（lrclib）、QQ 音乐（qq）、网易云（netease）、酷狗（kugou）、酷我（kuwo）或 lyrics.ovh（lyricsovh）。'},
  DISCOVER_MISSING:{value:'true',label:'发现无词歌曲',help:'补全缺失或空白的歌词卡片，保留已有卡片。仅在 Spotify 发出歌词请求后查词。'},
  SOURCE_TRANSLATIONS:{value:'true',label:'复用来源译文',help:'目标为简体中文时，复用可逐行对齐的来源译文，减少翻译请求。'},
  REPLACE_UNSYNCED:{value:'true',label:'升级静态歌词',help:'官方歌词没有时间轴时，尝试换成匹配的同步歌词，匹配不到则保留官方原词。'},
  NETWORK_MODE:{value:'online',label:'联网模式',help:'online 可联网补词和翻译，cache-only 只使用已有缓存。'},
  FALLBACK_MODE:{value:'synced',label:'补词策略',help:'synced 优先找同步歌词，fast 在完全缺词时可先显示核对通过的纯文本。'},
  FALLBACK_OFFSET_MS:{value:'0',label:'补词时间校正',help:'单位为毫秒，正数延后、负数提前，例如 500 延后半秒。只调整补充歌词。'},
  FETCH_ARTWORK_COLOR:{value:'true',label:'读取封面配色',help:'缺少配色时联网取色。关闭后使用已缓存配色或中性灰。'},
  MEMORY_MODE:{value:'standard',label:'缓存容量',help:'standard 最多 128 条、64,000 字符，compact 最多 64 条、32,000 字符。'},
  PREFERRED_SOURCE:{value:'auto',label:'优先歌词源',help:'备用歌词源设为 auto 时，可填写一个来源代码优先查询，其他来源继续尝试。'},
  LOOKUP_LOG:{value:'false',label:'补词日志',help:'排查时设为 true，切歌后在策略页刷新 SpotifyLyrics 面板，可查看最近 3 分钟的处理状态。默认关闭，不记录歌名、歌词、网址或凭据。'},
  LOOKUP_TRACK:{value:'all',label:'单曲筛选',help:'仅对补词日志和面板生效。all 查看全部，填入 22 位 Spotify 曲目 ID 只看该歌的卡片和歌词请求。无需填分享链接，不影响其他歌曲补词。'},
};
export const surgeDefaults=Object.fromEntries(Object.entries(settings).map(([name,{value}])=>[name,value]));
const overview=[
  '适用 Surge 6 的 iPhone、iPad 和 Mac。',
  '1. 同步补词。后台优先用简体中文曲名和艺人名搜索 QQ 音乐等曲库，Spotify 显示语言不变。',
  '2. 歌词翻译。中文原词保留，其他语言可翻译。',
  '3. 手机正文限量。播放时的自动脚本在独立 WebView 进程运行，超大响应原样放行。',
  '4. Mac 逐行双语。在可兼容的歌词中同时显示原词和译文。',
  '5. 歌词入口。识别播放列表和自动续播，补全空白卡片，保留已有歌词入口。',
  '6. 版本识别。用完整艺人署名、演唱会专辑和时长区分现场与录音室版本。',
  '7. 状态面板。在策略页点刷新，查看脚本和 HTTPS 解密开关。排查时开启补词日志。',
  '使用时需开启 Surge 的 HTTPS 解密。',
  '更新于 2026-12-31 12:54:13（UTC+8）。',
].join('　');

const host=String.raw`^https://(?:spclient\.wg|[a-z0-9-]+-spclient)\.spotify\.com(?::443)?/`;
const lyrics=String.raw`color-lyrics/v2/track/[0-9A-Za-z]{22}(?:/image/[^?#\s]+)?/?`;
const track=String.raw`metadata/4/track/[0-9a-f]{32}`;
const scroll=String.raw`scrollsita/v1/scroll/spotify(?::|%3[aA])track(?::|%3[aA])[0-9A-Za-z]{22}/?`;
const batch=String.raw`extended-metadata/v0/extended-metadata/?`;
const startup=[String.raw`user-customization-service/v1/customize/?`,String.raw`bootstrap/v1/bootstrap/?`,String.raw`v1/customize/?`];
const context=String.raw`context-resolve/v1/(?:spotify(?::|%3[aA])[^?#\s/]+|autoplay)/?`;
const state=String.raw`connect-state/v1/devices/[0-9A-Za-z_-]{16}[0-9A-Za-z_-]*/?`;
const pattern=paths=>host+'(?:'+paths.join('|')+String.raw`)(?:\?.*)?$`;

export function createSurgeModule(scriptPath=name=>runtimeURL(runtimeDir+name)) {
  const parameters=Object.entries(surgeDefaults).map(([name,value])=>name+':'+value).join(',');
  const args=Object.keys(surgeDefaults).map(name=>name+'={{{'+name+'}}}').join('&');
  // Surge displays one description for the entire parameter table.
  const help=Object.entries(settings).map(([name,{value,label,help}],index)=>
    `${index+1}. ${label}（${name}，默认 ${value}）${help}`);
  // On iOS JSC shares the VPN process. Isolate every automatic hook from
  // that process, including the small request hook. It never reads a body.
  const request=(tag,platform,engine)=>
    `SpotifyLyrics-${tag}-Request = type=http-request,pattern=${pattern([lyrics,track,scroll,batch,...startup,context,state])},script-path=${scriptPath(names.request)},timeout=3,argument="${args}",engine=${engine} #!${platform}-ONLY`;
  const response=(tag,paths,script,size,timeout,platform)=>
    `SpotifyLyrics-${tag} = type=http-response,pattern=${pattern(paths)},script-path=${scriptPath(script)},requires-body=true,binary-body-mode=true,max-size=${size},timeout=${timeout},argument="${args}",engine=webview #!${platform}-ONLY`;
  return [
    '#!name=SpotifyLyrics',
    '#!desc='+overview,
    '#!version='+surgeVersion,
    '#!author=Horatio Xu',
    '#!homepage=https://github.com/hhhoratioxu/Spotify-Plugin/blob/dev/Surge/Docs/SpotifyLyrics.md',
    "#!requirement=SYSTEM == 'iOS' || SYSTEM == 'macOS'",
    '#!arguments='+parameters,
    '#!arguments-desc='+['true 表示开启，false 表示关闭。',...help].join('　'),
    '',
    '[Script]',
    request('iOS','IOS','webview'),
    request('Mac','MACOS','jsc'),
    response('iOS-Lyrics',[lyrics],names.lyrics,64000,12,'IOS'),
    response('iOS-Track',[track,scroll],names.entry,64000,3,'IOS'),
    response('iOS-Batch',[batch,context],names.entry,98304,3,'IOS'),
    response('iOS-Startup',[...startup,state],names.entry,32000,3,'IOS'),
    response('Mac-Lyrics',[lyrics],names.lyrics,262144,12,'MACOS'),
    response('Mac-Entry',[track,scroll,batch,...startup,context,state],names.entry,131072,3,'MACOS'),
    '',
    `SpotifyLyrics-Status = type=generic,script-path=${scriptPath(names.request)},timeout=3,argument="${args}",engine=jsc`,
    '',
    '[Panel]',
    `SpotifyLyrics = title="SpotifyLyrics · ${surgeVersion}",content="点刷新，检查本机脚本和 HTTPS 解密开关。",style=info,script-name=SpotifyLyrics-Status`,
    '',
    '[MITM]',
    'hostname = %APPEND% spclient.wg.spotify.com, *-spclient.spotify.com',
    '',
  ].join('\n');
}

// The module and these scripts are placed in Surge's profile directory with
// their relative paths intact. Only generated, hash-verified runtime files are
// copied so the package can be installed independently of a GitHub push.
export function writeLocalSurgePackage(directory=join(root,'build/surge6/SpotifyLyrics-Surge6')) {
  verifyRuntimeArtifacts();
  mkdirSync(join(directory,localPath),{recursive:true});
  for (const name of Object.values(names)) copyFileSync(join(root,runtimeDir,name),join(directory,localPath,name));
  writeFileSync(join(directory,'SpotifyLyrics.sgmodule'),createSurgeModule(name=>localPath+name));
  writeFileSync(join(directory,'INSTALL.txt'),[
    'SpotifyLyrics · Surge 6 · '+surgeVersion,
    '',
    'QQ 音乐、网易云音乐、酷狗、酷我优先按核实过的简体中文名称找词。Spotify 里的歌名和艺人名保持原样。',
    '本地版与订阅版只启用一份。切换回订阅时，请停用本地版。',
    '',
    '将 SpotifyLyrics.sgmodule 与 script 文件夹放到 Surge 当前配置文件的目录，保留 script/SpotifyLyricsSurge6/ 结构。',
    '启用模块 SpotifyLyrics。使用已信任的 Surge CA 证书并开启 HTTPS 解密，再打开 Spotify。',
    '没有卡片时，把 LOOKUP_LOG 设为 true。只看《傻笑》可把 LOOKUP_TRACK 从 all 改为 3xq7azfdQ3ESaxBDnioxmS。只填曲目编号，不填分享链接。',
    '完全退出 Spotify 再打开并切歌。3 分钟内在 iPhone 的 Surge 策略页或 Mac 的 Panels 菜单刷新 SpotifyLyrics。排查后将 LOOKUP_LOG 关闭、LOOKUP_TRACK 恢复为 all，再刷新一次。',
    '模块内列出了每个设置的用途和默认值。TARGET_LANGUAGE 默认为 zh-CN，填 zh-TW 可显示繁体译文。',
    '',
  ].join('\n'));
  return directory;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const directory=process.argv[2] ? resolve(process.argv[2]) : undefined;
  console.log(writeLocalSurgePackage(directory));
}
