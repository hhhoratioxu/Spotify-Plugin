import {copyFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {runtimeURL,verifyRuntimeArtifacts} from './runtime-release.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const runtimeDir='Surge/script/';
const localPath='script/SpotifyLyricsSurge6/';
const names={request:'SpotifyLyrics.Request.js',lyrics:'SpotifyLyrics.js',entry:'SpotifyLyrics.Entry.js'};
export const surgeDefaults={
  TRANSLATION_ENABLED:'true',TARGET_LANGUAGE:'zh-CN',FALLBACK_PROVIDER:'auto',DISCOVER_MISSING:'true',
  SOURCE_TRANSLATIONS:'true',REPLACE_UNSYNCED:'true',NETWORK_MODE:'online',FALLBACK_MODE:'synced',
  FALLBACK_OFFSET_MS:'0',FETCH_ARTWORK_COLOR:'true',MEMORY_MODE:'standard',PREFERRED_SOURCE:'auto',
};

const host=String.raw`^https://(?:spclient\.wg|[a-z0-9-]+-spclient)\.spotify\.com(?::443)?/`;
const lyrics=String.raw`color-lyrics/v2/track/[0-9A-Za-z]{22}(?:/image/[^?#\s]+)?/?`;
const track=String.raw`metadata/4/track/[0-9a-f]{32}`;
const scroll=String.raw`scrollsita/v1/scroll/spotify(?::|%3[aA])track(?::|%3[aA])[0-9A-Za-z]{22}/?`;
const startup=[String.raw`extended-metadata/v0/extended-metadata/?`,
  String.raw`user-customization-service/v1/customize/?`,String.raw`bootstrap/v1/bootstrap/?`,String.raw`v1/customize/?`];
const playback=[String.raw`context-resolve/v1/spotify(?::|%3[aA])[^?#\s/]+/?`,String.raw`connect-state/v1/devices/[0-9A-Za-z_-]{16}[0-9A-Za-z_-]*/?`];
const pattern=paths=>host+'(?:'+paths.join('|')+String.raw`)(?:\?.*)?$`;

export function createSurgeModule(scriptPath=name=>runtimeURL(runtimeDir+name)) {
  const parameters=Object.entries(surgeDefaults).map(([name,value])=>name+':'+value).join(',');
  const args=Object.keys(surgeDefaults).map(name=>name+'={{{'+name+'}}}').join('&');
  const response=(tag,paths,script,size,timeout,platform)=>
    `VerseLyrics-${tag} = type=http-response,pattern=${pattern(paths)},script-path=${scriptPath(script)},requires-body=true,binary-body-mode=true,max-size=${size},timeout=${timeout},argument="${args}",engine=webview #!${platform}-ONLY`;
  return [
    '#!name=SpotifyLyrics',
    '#!desc=Surge 6 · 同步补词与翻译 · 中文原词保留 · iPhone 正文限量 · Mac 逐行双语',
    '#!version=2026.11.30',
    '#!author=Horatio Xu',
    '#!homepage=https://github.com/hhhoratioxu/Spotify-Plugin/blob/dev/Surge/Docs/SpotifyLyrics.md',
    "#!requirement=SYSTEM == 'iOS' || SYSTEM == 'macOS'",
    '#!arguments='+parameters,
    '#!arguments-desc=目标语言默认 zh-CN，繁体使用 zh-TW。其他参数请参考模块主页。',
    '',
    '[Script]',
    `VerseLyrics-Request = type=http-request,pattern=${pattern([lyrics,track,scroll,...startup])},script-path=${scriptPath(names.request)},timeout=3,argument="${args}",engine=jsc`,
    response('iOS-Lyrics',[lyrics],names.lyrics,64000,12,'IOS'),
    response('iOS-Track',[track,scroll],names.entry,64000,3,'IOS'),
    response('iOS-Startup',[...startup,...playback],names.entry,32000,3,'IOS'),
    response('Mac-Lyrics',[lyrics],names.lyrics,262144,12,'MACOS'),
    response('Mac-Entry',[track,scroll,...startup,...playback],names.entry,131072,3,'MACOS'),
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
    'SpotifyLyrics · Surge 6 · 2026.11.30',
    '',
    '将 SpotifyLyrics.sgmodule 与 script 文件夹放到 Surge 当前配置文件的目录，保留 script/SpotifyLyricsSurge6/ 结构。',
    '启用模块 SpotifyLyrics。使用已信任的 Surge CA 证书并开启 HTTPS 解密，再打开 Spotify。',
    '模块参数 TARGET_LANGUAGE 默认为 zh-CN。选择 zh-TW 可显示繁体译文。',
    '',
  ].join('\n'));
  return directory;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const directory=process.argv[2] ? resolve(process.argv[2]) : undefined;
  console.log(writeLocalSurgePackage(directory));
}
