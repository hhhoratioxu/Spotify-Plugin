import {minify} from 'terser';
import {localUntilIO,runner,extractFunctions} from './native-flow.mjs';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {macMetadataEntry} from './mac-metadata.mjs';
import {boundedJSON} from './bounded-json.mjs';
import {surgeLogging,surgeScope,surgeNote,surgePanel,surgeVersion} from './surge-status.mjs';
import {surgeTrackBatch} from './surge-tracks.mjs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const core=read('./core/spotify-lyrics.js'),notice=read('./core/NOTICE-UNICODE.txt'),adapter=read('./native-adapter.js');
const gitSHA=s=>createHash('sha1').update(`blob ${Buffer.byteLength(s)}\0`).update(s).digest('hex');
function fn(name){const m=core.match(new RegExp('^function '+name+'\\([^]*?^}', 'm'));if(!m)throw Error('Missing function '+name);return m[0];}
const names=['INTERNAL','HOST','LYRIC_URL','META_URL','EXTENDED_URL','SCROLL_URL','LANGUAGES','SOURCES','LYRICS_GATE_URL','PLAYER_ENTRY_URL','str','truth'];
const declarations=names.map(n=>{const m=core.match(new RegExp('^const '+n+' = .+$','m'));if(!m)throw Error(n);return m[0];});
const request=`/* VerseLyrics 3.2.2 lightweight request hook. Generated from the shared core. */
${declarations.join('\n')}
${['header','settings','fallbackFormat'].map(fn).join('\n')}
export default async function(ctx) {
  if (!ctx.request || ctx.response || header(ctx.request.headers, INTERNAL)) return;
  const url=str(ctx.request.url), lyric=LYRIC_URL.test(url);
  if(!lyric && ![META_URL,EXTENDED_URL,SCROLL_URL,LYRICS_GATE_URL,PLAYER_ENTRY_URL].some(r=>r.test(url)))return;
  let config;try{config=settings(ctx.env);}catch{return;}
  if(lyric ? !config.translate && config.provider === "off" : !config.discover || config.provider === "off")return;
  const headers=ctx.request.headers;
  for(const name of ["If-None-Match","If-Modified-Since","Accept-Encoding","Cache-Control"])headers.delete(name);
  headers.set("Accept-Encoding","identity");headers.set("Cache-Control","no-cache");
  if(lyric && fallbackFormat(ctx)==="protobuf" && !/protobuf|octet-stream|json/i.test(header(headers,"Accept")))headers.set("Accept","application/x-protobuf");
  return {headers};
}
`;
writeFileSync(new URL('./request-core.js',import.meta.url),request);
const clean=core.replace(/^export\s*\{[^}]*\};\s*/gm,'');
const strip=s=>{const r=s.replace(/^export default (async )?function\(ctx\)/m,(_,a)=>(a||'')+'function verseLyricsCore(ctx)');if(/^export\s/m.test(r))throw Error('Unhandled export');return r;};
const requestAdapter=adapter.slice(0,adapter.indexOf('function nativeBytes'))+adapter.slice(adapter.indexOf('function nativeArguments'),adapter.indexOf('function nativeHTTP'))+`
try {
  if(typeof $request === "undefined" || !$request?.url || (typeof $response !== "undefined" && $response)) nativeDone({});
  else Promise.resolve(verseLyricsCore({request:{url:$request.url,headers:new NativeHeaders($request.headers)},env:nativeArguments()}))
    .then(r=>nativeDone(r?.headers?{headers:r.headers.native()}:{}),()=>nativeDone({}));
} catch { nativeDone({}); }
`;
// Small entry-only bundle: no lyric providers, translation engine or Han tables.
const requestNativeAdapter = requestAdapter.replace(/const allowed = \[[^\n]+\];/, 'const allowed = ["TRANSLATION_ENABLED", "TARGET_LANGUAGE", "FALLBACK_PROVIDER", "DISCOVER_MISSING"];');
let entry = clean.replace(/^  const preferred = .+\n/m,'').replace(/fetchArtwork: [^\n]+?, preferred, translate:/, 'translate:').replace(/, sourceTranslations: [^\n]+(?= };)/,'');
entry = entry.replace(/^    if \(scope\.(?:translations|translate)[^\n]+\n/gm,'');
// Entry hooks only stage metadata/availability. Existing translations remain
// serialized, and no pending translation row can need a conflict merge here.
entry = entry.replace('const combined = e.key.startsWith("translations:v1:") ? combineTranslations(materialize(merged.get(e.key),latest.ranges),e) : null;', 'const combined = null;');
entry = entry.replace(/function relevantKey\(key\) \{[^]*?\n  }/, 'function relevantKey(key) { return key.startsWith("meta:") || key.startsWith("availability:"); }');
entry = entry.slice(0,entry.indexOf('// BEGIN GENERATED HAN VARIANTS')) + entry.slice(entry.indexOf('function header('));
entry = entry.slice(0,entry.indexOf('function checkTranslationRows(')) + entry.slice(entry.indexOf('function parseMetadata('));
entry = entry.slice(0,entry.indexOf('function cooldown(')) + clean.match(/^async function readBody\([^]*?^}/m)[0] + '\n' + entry.slice(entry.indexOf('function cacheMetadata('));
entry = entry.slice(0,entry.indexOf('async function metadata(')) + entry.slice(entry.indexOf('function responseHeaders('));
entry = entry.replace('  state.network = networkLease(ctx,state.deadline,Boolean(lyric));','');
entry = entry.replace('  if (lyric) {\n    const busy = busyLyricResponse(ctx,lyric[2],state,cacheScope);\n    if (busy) return busy;\n  }\n','');
entry = entry.replace('finally { try { state.cache.save(); } finally { state.network?.release(); } }','finally { state.cache.save(); }');
entry = entry.replace('  if (lyric) state.work = lyricWork(ctx,lyric[2]);','');
const lyricStart = entry.indexOf('    const contentType = header(ctx.response.headers, "Content-Type");');
const lyricEnd = entry.indexOf('  } catch { status(ctx, "响应结构不支持或处理失败',lyricStart);
entry = entry.slice(0,lyricStart) + '    return unchanged();\n' + entry.slice(lyricEnd);
entry = entry.replace('export default async function(ctx) {','export default async function(ctx) {\n  if (LYRIC_URL.test(str(ctx.request?.url))) return;');
const manual = entry.indexOf('  if (!ctx.request) {'), manualEnd = entry.indexOf('  if (PLAYER_ENTRY_URL.test',manual);
if(manual < 0 || manualEnd < 0)throw Error('Missing legacy widget boundaries');
entry = entry.slice(0,manual) + '  if (!ctx.request) return;\n' + entry.slice(manualEnd);
const entryAdapter = (adapter.slice(0,adapter.indexOf('function nativeHTTP(')) + adapter.slice(adapter.indexOf('const nativeStorage')))
  .replace('ctx.response ? 12000 : 2500','2500')
  .replace(', \"SOURCE_TRANSLATIONS\"','').replace(', \"PREFERRED_SOURCE\"','').replace(', \"FETCH_ARTWORK_COLOR\"','').replace(', \"FALLBACK_OFFSET_MS\"','').replace(', \"FALLBACK_MODE\"','')
  .replace(', \"NETWORK_MODE\"','').replace(', \"REPLACE_UNSYNCED\"','')
  .replace(/,\n    http: \{[^]*?\n  };/,'\n  };')
  .replace(/^    boundedText\(limit\).*\n/m,'');
// Native response hooks already receive the complete body. Entry processing is
// entirely local: finish before returning to the host instead of retaining a
// response/VM across promise jobs during Spotify's cold-start response burst.
// Egern keeps its native asynchronous Response/stream contract below.
const nativeEntry = 'function readNativeEntryBody(response,limit) {\n  if (Number(header(response.headers,"Content-Length")) > limit) throw new Error("body-limit");\n  return response.boundedBytes(limit);\n}\n' + entry
  .replace(/^export default async function\(ctx\)/m,'export default function(ctx)')
  .replace(/^async function (handleLyricGate|handlePlayerEntry)\(/gm,'function $1(')
  .replaceAll('await readBody(ctx.response,','readNativeEntryBody(ctx.response,')
  .replace(/^async function readBody\([^]*?^}\n/m,'');
if (/\bawait\s/.test(nativeEntry)) throw Error('Native entry must not retain asynchronous work');
const nativeEntryAdapter = entryAdapter
  .replace('boundedBytes,\n    arrayBuffer: async () => nativeBuffer(boundedBytes())};','boundedBytes};')
  .replace('async function nativeMain()','function nativeMain()')
  .replace('const result = await verseLyricsCore(ctx);','const result = verseLyricsCore(ctx);')
  .replace('nativeMain().catch(() => nativeDone({}));','try { nativeMain(); } catch { nativeDone({}); }');
// Reuse the validated track JSON format from the desktop adapter and write
// only the checked catalog identity into the existing shared cache.
function trackMetadataAdapter(limit, rememberAvailable='false') {
  return nativeEntryAdapter.replace('const result = verseLyricsCore(ctx);', `
  ctx.scanCardJSON = boundedJSON;
  if (CLIENT === "Surge") {
    ctx.catalogLanguage="zh-CN";
    ctx.extendedJSON=bytes=>surgeTrackBatch(text(bytes),boundedJSON,base62Hex,utf8);
  }
  if (ctx.response?.status === 200) {
    const track = META_URL.test(ctx.request.url);
    const direct = track || SCROLL_URL.test(ctx.request.url);
    const body = readNativeEntryBody(ctx.response,${limit});
    if (track && /json/i.test(header(ctx.response.headers,"Content-Type"))) {
      if (header(ctx.response.headers, MARKER)) return nativeDone({});
      const patched = macMetadataEntry($request,{status:ctx.response.status,headers:$response.headers,body},ctx.env,{
        settings,utf8Size,utf8,text,scanJSON:boundedJSON,catalogISRC,rememberAvailable:${rememberAvailable},allowOmittedBase64Flag:CLIENT==="Surge",
        rememberArtistGids:CLIENT==="Surge",
        remember({gid,title,album,artists,duration,isrc,artistGids},hasLyrics) {
          const cache=loadCache(ctx,{metadata:true});
          const meta={id:hexBase62(gid),title,album,artists,duration};
          if (artistGids) meta.artistGids=artistGids;
          if (isrc) meta.isrc=isrc;
          cacheMetadata({cache},{meta,hasLyrics});
          cache.save();
        }
      });
      return nativeDone(patched);
    }
  }
  const result = verseLyricsCore(ctx);
`);
}
const loonEntryAdapter = trackMetadataAdapter('direct ? 64000 : 32000');
const surgeIOS = 'typeof $environment !== "undefined" && $environment?.system === "iOS"';
const surgeDiagnostics = `const surgeVersion=${JSON.stringify(surgeVersion)};
${surgeLogging}
${surgeScope}
${surgeNote}
`;
function surgeOptions(source) {
  return source.replace('const allowed = [','const allowed = ["LOOKUP_LOG","LOOKUP_TRACK",')
    .replace('if (allowed.includes(key)) env[key] = decodeURIComponent(item.slice(equal + 1));',
      'if (key==="LOOKUP_TRACK") env[key]=item.slice(equal+1); else if (allowed.includes(key)) env[key] = decodeURIComponent(item.slice(equal + 1));')
    .replace('if (typeof $argument !== "undefined") add($argument);',
      'if (typeof $argument !== "undefined") add(typeof $argument === "string" ? $argument.trim().replace(/^"([^"]*)"$/, "$1") : $argument);');
}
// A phone can fail to request lyrics at all. Trace the lightweight request
// and entry stages as well, with the same opt-in setting and no payload data.
function surgeTrace(adapter, response) {
  const traced=surgeOptions(adapter)
    .replace('return env;', 'if (surgeLogging(env.LOOKUP_LOG)) traceEnv=env; return env;')
    .replace('  $done(value || {});','  if (traceEnv) { try { traceStage(value); } catch {} }\n  $done(value || {});');
  if (!traced.includes('traceEnv=env') || !traced.includes('traceStage(value)')) throw Error('Missing Surge trace adapter');
  return surgeDiagnostics+`
let traceEnv, traceCardPresent=false;
function traceStage(value) {
  if (!$request?.url || header($request.headers, INTERNAL)) return;
  const url=$request.url;
  const card=SCROLL_URL.exec(url);
  const lyric=LYRIC_URL.exec(url);
  const scope=surgeScope(traceEnv,card?.[2] || lyric?.[2] || "");
  if (!scope) return;
  const key=card ? "c" : META_URL.test(url) ? "t" : EXTENDED_URL.test(url) ? "b" :
    lyric ? "l" : LYRICS_GATE_URL.test(url) ? "g" :
    PLAYER_ENTRY_URL.test(url) ? (url.split("?",1)[0].includes("/connect-state/") ? "a" : "p") : "";
  if (!key) return;
  const prefix="[SpotifyLyrics] "+({c:"歌词卡片",t:"单曲信息",b:"批量曲目信息",l:"歌词正文",g:"播放器配置",p:"播放列表",a:"播放状态"})[key];
  ${response ? `
  const code=nativeStatus($response?.statusCode ?? $response?.status);
  const state=traceEnv.DISCOVER_MISSING==="false" || traceEnv.FALLBACK_PROVIDER==="off" ? "d" :
    value?.body ? (card ? "i" : "k") : traceCardPresent ? "n" : "r";
  surgeNote(key,state,code,scope);
  const result=({d:"发现已关闭",i:"已补入入口",k:"已更新入口",n:"已有入口",r:"保留原响应"})[state];
  console.log(prefix+" HTTP "+code+" "+result);` :
    'surgeNote(key,"q",0,scope); console.log(prefix+"请求");'}
}
`+traced;
}
const surgeEntryAdapter = surgeTrace(trackMetadataAdapter(`(${surgeIOS}) ? (direct ? 64000 : EXTENDED_URL.test(ctx.request.url) || PLAYER_ENTRY_URL.test(ctx.request.url) && ctx.request.url.split("?",1)[0].includes("/context-resolve/") ? 98304 : 32000) : PLAYER_LIMIT`,
  'typeof $environment !== "undefined" && ($environment?.system === "macOS" || $environment?.system === "iOS")')
  .replace('if (ctx.response?.status === 200) {', `if (ctx.request.method && !["GET","POST","PUT"].includes(ctx.request.method)) return nativeDone({});
  if (traceEnv) ctx.cardPresent=()=>{traceCardPresent=true;};
  if (ctx.response?.status === 200) {`),true);
// The lyric hook does not need bootstrap/card/context entry rewriting. Keep
// metadata decoders used by fallback lookups, and preserve the exact lyric path.
let lyrics = clean.slice(0,clean.indexOf('// Original, narrowly scoped iOS lyric-entry'));
lyrics = lyrics.replace(/^function scrollDocument\([^]*?^}\n/m,'');
const main = lyrics.indexOf('export default async function(ctx) {');
const guards = lyrics.indexOf('  const url = str(ctx.request.url), lyric = LYRIC_URL.exec(url), metaURL',main);
if(main < 0 || guards < 0)throw Error('Missing lyric main boundaries');
lyrics = lyrics.slice(0,main)+'export default async function(ctx) {\n  if (!ctx.request) return;\n'+lyrics.slice(guards);
lyrics = lyrics.replace('const url = str(ctx.request.url), lyric = LYRIC_URL.exec(url), metaURL = META_URL.exec(url), extended = EXTENDED_URL.exec(url), scroll = SCROLL_URL.exec(url);','const url = str(ctx.request.url), lyric = LYRIC_URL.exec(url);');
lyrics = lyrics.replace('(!lyric && !metaURL && !extended && !scroll)','!lyric');
const entryStart = lyrics.indexOf('    if (scroll) {',lyrics.indexOf('export default'));
const entryEnd = lyrics.indexOf('    const contentType = header(ctx.response.headers, "Content-Type");',entryStart);
if(entryStart < 0 || entryEnd < 0)throw Error('Missing entry branch boundaries');
lyrics = lyrics.slice(0,entryStart)+lyrics.slice(entryEnd);
lyrics = lyrics.replace('const url = str(ctx.request?.url), lyric = LYRIC_URL.exec(url), meta = META_URL.exec(url), scroll = SCROLL_URL.exec(url);','const url = str(ctx.request?.url), lyric = LYRIC_URL.exec(url);');
lyrics = lyrics.replace(/^      route: lyric \? "lyrics"[^\n]+/m,'      route: lyric ? "lyrics" : "manual",');
lyrics = lyrics.replace('...(lyric || scroll ? { trackId: (lyric || scroll)[2] } : {})','...(lyric ? { trackId: lyric[2] } : {})');
for(const name of ['LYRICS_SECTION','META_URL','EXTENDED_URL','SCROLL_URL'])lyrics=lyrics.replace(new RegExp('^const '+name+' = .+\\n','m'),'');
// Keep the shared translator's Chinese-preservation and multilingual paths.
// The old English-only optimizer removed these as unreachable; foreign songs
// and mixed Chinese/Latin rows now require the real shared implementation.
// Native HTTP is the only asynchronous boundary. Remove the stream reader
// (Egern retains it) and lower local awaits without allocating resolved Promises.
// A busy/cache-only response can finish inside the original host evaluation.
// Providers are a static, lazy lexical scope. Ordinary official lyric/cache
// responses do not instantiate dozens of unused source functions. No eval,
// external JavaScript, background initialization or additional persistent data.
const providerNames = ['conversionEqual','comparisonHan','hanTables','hanPlane0','hanPlane2','hanPlane3','hanVariant','foldHan','metadataNormal','base62Hex','hexBase62','parseMetadata','catalogISRC','extendedIdentity',
  'artistLabels','artists','metadataArtist','latinArtistName','asianArtistName','bilingualArtistPair','bilingualArtistNames','sameArtists','sameCreditGroups','sourceArtistsMatch','sourceArtistCredits','artistKey','sourceArtistName',
  'recordingTitle','sourceTitleMatches','matches','concertMatch','sourceCandidates','alternateVersion','catalogVariant','chineseLabel','domesticArtist','domesticLookup','sourceSearch','lyricBase64',
  'kugouCandidates','kugouLyrics','kuwoCandidates','kuwoLyrics','ovhCandidate','ovhLyrics','entities','lrc',
  'fallbackDoc','withSourceTranslation','simplifiedSourceLine','matchedCandidate','qqArtistName','qqCandidates','neteaseArtistAliasesMatch','sameNeteaseRecording','neteaseCandidates','sourceLyrics',
  'sourceHintKey','sourceOrder','linkedSpotifyRecording','compatibleTitleAlias','verifiedRecordingCredits','recordingCredits','backup','spotifyHeaders','cacheMetadata','metadata','anonymousMetadata','publicMetadata','publicTrackIdentity','catalogCredits','localizedSearchMetadata'];
const extracted = extractFunctions(lyrics,providerNames);
const providerDefinitions = extracted.definitions; lyrics = extracted.source;
for (const name of ['metadata','backup','conversionEqual']) lyrics = lyrics.replaceAll(name+'(', 'lyricProviders().'+name+'(');
lyrics = lyrics.replace('let HAN_TABLES;','');
lyrics += '\nlet PROVIDER_API;\nfunction lyricProviders() {return PROVIDER_API || (PROVIDER_API = createLyricProviders());}\nfunction createLyricProviders() {\nlet HAN_TABLES;\n'+providerDefinitions.join('\n')+'\n  return {metadata,backup,conversionEqual};\n}\n';
const nativeReader = 'function readBody(resp,maxBytes = BODY_LIMIT) {\n  if (Number(header(resp.headers,"Content-Length")) > maxBytes) throw new Error("body-limit");\n  return resp.boundedBytes(maxBytes);\n}';
const nativeLyrics=strip(lyrics).replace(/^async function readBody\([^]*?^}/m,nativeReader)
  .replace('async acquire() { enter(); return false; }','acquire() { enter(); return false; }');
// Bind only the anonymous metadata provider. Unreachable credential-handling
// paths and both private metadata decoders disappear from this script.
const surgeLyrics=nativeLyrics.replace('return {metadata,backup,conversionEqual};','return {metadata:anonymousMetadata,backup,conversionEqual};');
if(surgeLyrics===nativeLyrics)throw Error('Surge metadata provider was not bound');
const flowAdapter=adapter.replace('nativeMain().catch(() => nativeDone({}));',
  'try { const pending = nativeMain(); if (pending && typeof pending.then === "function") pending.then(undefined,() => nativeDone({})); } catch { nativeDone({}); }')
  .replace('boundedBytes,\n    boundedText','boundedBytes,\n    boundedText')
  .replace(',\n    arrayBuffer: async () => nativeBuffer(boundedBytes())','');
// A header-only 404 may generate a replacement body. If fallback fails,
// leave the upstream body in Loon's control.
const loonLyricsAdapter = flowAdapter
  .replace('nativeDeadline = Date.now() + 12000;', `
  if (ctx.response?.status === 200 && typeof $argument === "object" && $argument?.CLIENT_PLATFORM === "mobile") {
    ctx.response.boundedBytes(64000);
  }
  nativeDeadline = Date.now() + 12000;`)
  .replace('if (result.body !== undefined && ctx.response) {',
    'if (result.body !== undefined && ctx.response && ($response.body !== undefined || result.status === 200)) {');
const surgeLyricsAdapter = surgeDiagnostics + 'let tracedStatus, tracedScope;\n' + surgeOptions(flowAdapter)
  .replace('  $done(value || {});', `
  if (tracedStatus !== undefined) surgeNote("l", value?.body && header(value.headers,MARKER) ? (value.status === 200 ? "f" : "k") : "r", tracedStatus, tracedScope);
  $done(value || {});`)
  .replace('CLIENT === "Loon" ? {getText:', 'CLIENT === "Surge" ? {getText:')
  .replace('nativeDeadline = Date.now() + 12000;', `
  ctx.catalogLanguage = "zh-CN";
  const traceRoute=surgeLogging(ctx.env.LOOKUP_LOG) && LYRIC_URL.exec(ctx.request.url);
  if (traceRoute && !header(ctx.request.headers, INTERNAL) && (tracedScope=surgeScope(ctx.env,traceRoute[2]))) {
    tracedStatus = ctx.response?.status;
    ctx.lookupLog = message => { try { console.log("[SpotifyLyrics] " + message); } catch {} };
    ctx.lookupLog("歌词响应 HTTP " + ctx.response?.status);
  }
  if (ctx.response && (ctx.response.status === 200 || ctx.response.status === 404) && ${surgeIOS}) {
    ctx.response.boundedBytes(64000);
  }
  nativeDeadline = Date.now() + 12000;`);
const syncRequest=strip(request).replace('async function verseLyricsCore','function verseLyricsCore');
// Surge supplies the decompressed bytes to response scripts. Only lyrics and
// entry discovery need revalidation; keep compression and player-state caching.
// Preserve the app's language. The lyric lookup alone requests catalog aliases.
const surgeRequest = syncRequest
  .replace(',LYRICS_GATE_URL,PLAYER_ENTRY_URL]', ',LYRICS_GATE_URL]')
  .replace(',"Accept-Encoding"', '')
  .replace('headers.set("Accept-Encoding","identity");', '');
const syncRequestAdapter=requestNativeAdapter.replace('else Promise.resolve(verseLyricsCore({request:{url:$request.url,headers:new NativeHeaders($request.headers)},env:nativeArguments()}))\n    .then(r=>nativeDone(r?.headers?{headers:r.headers.native()}:{}),()=>nativeDone({}));',
  'else { const r=verseLyricsCore({request:{url:$request.url,headers:new NativeHeaders($request.headers)},env:nativeArguments()}); nativeDone(r?.headers?{headers:r.headers.native()}:{}); }');
// A panel and the request hook share a pinned file. No HTTP feature query,
// timer or panel storage read may run in the request path.
const surgeRequestAdapter = surgeTrace(syncRequestAdapter
  .replace('"DISCOVER_MISSING"];','"DISCOVER_MISSING","NETWORK_MODE"];')
  .replace('|| (typeof $response',
  '|| ($request.method && !["GET","POST","PUT"].includes($request.method)) || (typeof $response')
  .replace('try {\n  if(typeof $request === "undefined"', `
${surgePanel}
try {
  if ((typeof $request === "undefined" || !$request?.url) &&
      ((typeof $input !== "undefined" && $input?.purpose === "panel") ||
       (typeof $script !== "undefined" && $script?.name === "SpotifyLyrics-Status"))) {
    let env = {}, valid = false;
    try { env = nativeArguments(); valid = Boolean(settings(env)); } catch {}
    traceEnv = undefined;
    surgePanel(env,valid,nativeDone);
  } else if(typeof $request === "undefined"`),false);
if (!surgeRequestAdapter.includes('surgePanel(env,valid,nativeDone)')) throw Error('Missing Surge status panel');
// A cold busy response must not instantiate the full lyric bundle merely to
// discover the existing owner. Generate this small synchronous gate from the
// same settings/cache/lease implementations; warm caches enter the full core.
// Wrap AFTER minification so the optimizer cannot hoist the heavy declarations
// back ahead of admission. No eval, downloaded code, timers or extra HTTP.
const admissionNames=['KEY','INTERNAL','MARKER','HOST','LYRIC_URL','LANGUAGES','SOURCES','str','truth'];
const admissionDeclarations=admissionNames.map(n=>{const m=core.match(new RegExp('^const '+n+' = .+$','m'));if(!m)throw Error(n);return m[0];});
const admissionAdapter=extractFunctions(adapter,['nativeArguments','nativeStatus']).definitions.join('\n');
const admissionHeaders=adapter.slice(adapter.indexOf('class NativeHeaders'),adapter.indexOf('function nativeBytes'));
const admissionStorage=adapter.slice(adapter.indexOf('const nativeStorage'),adapter.indexOf('async function nativeMain'));
const admission=`(() => {
const CLIENT="__CLIENT__",nativeQX=CLIENT==="QuantumultX",nativeFinished=false;
${admissionDeclarations.join('\n')}
${['header','settings','networkLease','possibleCachedLyrics'].map(fn).join('\n')}
${admissionAdapter}
${admissionHeaders}
${admissionStorage}
function nativeMemoryAdmission() {
  if(typeof $request==="undefined" || !$request?.url || typeof $response==="undefined" || !$response)return null;
  const lyric=LYRIC_URL.exec(str($request.url));
  if(!lyric || header($request.headers,INTERNAL) || header($response.headers,MARKER))return null;
  const code=nativeStatus($response.statusCode??$response.status);
  if(code!==200 && code!==404)return null;
  const env=nativeArguments(),config=settings(env);
  if(env.NETWORK_MODE==="cache-only" || config.provider==="off" && (code===404 || !config.translate))return null;
  const ctx={request:{url:$request.url},env,storage:nativeStorage};
  const network=networkLease(ctx,Date.now()+10000,true);
  if(!network.busy() || possibleCachedLyrics(ctx,lyric[2],config))return null;
  try { network.enter();network.release();return null; } catch { }
  const trace=CLIENT==="Surge" && surgeLogging(env.LOOKUP_LOG) && surgeScope(env,lyric[2]);
  if(trace) {
    surgeNote("l","u",code,trace);
    try { console.log("[SpotifyLyrics] 歌词响应 HTTP "+code+" 已有查询进行中，保留原响应"); } catch {}
  }
  const headers=new NativeHeaders($response.headers);
  for(const name of ["Cache-Control","Expires","ETag","Last-Modified"])headers.delete(name);
  headers.set("Cache-Control","no-store");
  return {headers:headers.native()};
}
let handled=false;
try { const result=nativeMemoryAdmission();if(result){handled=true;$done(result);} } catch { }
return handled;
})()`;
const manifest=[];
async function save(path,body){
  const originalBytes=Buffer.byteLength(body);
  if(path.endsWith('.js')) {
    // Production has no status-history I/O. Keep diagnostic/source behavior in
    // the readable core, and all host globals/properties in the compiled bundle.
    body=body.replace(/^function status\([^]*?^}\n/m,'function status() {}\n');
    const result=await minify(body,{module:path.startsWith('Egern/'),compress:{passes:2,pure_funcs:['status','sourceReport']},mangle:true,format:{comments:/VerseLyrics|UNICODE LICENSE/}});
    if(!result.code)throw Error('Empty compiled script '+path);
    body=result.code+'\n';
    if(/^(Surge|Loon|Shadowrocket|QuantumultX)\/script\/SpotifyLyrics\.js$/.test(path)) {
      const client=path.split('/')[0];
      const admissionSource=client==='Surge' ? surgeOptions(admission).replace('const CLIENT=',surgeDiagnostics+'const CLIENT=') :
        admission.replace('const allowed = [','const allowed = ["LOOKUP_LOG",');
      const gate=await minify('var nativeMemoryHandled='+admissionSource.replace('__CLIENT__',client)+';',{module:false,compress:{passes:2},mangle:true,format:{comments:false}});
      if(!gate.code)throw Error('Empty native memory admission gate');
      body='/* VerseLyrics synchronous memory admission; shared core 3.2.2. */\n(() => {\n'+gate.code+'\nif (!nativeMemoryHandled) {\n'+body+'}\n})();\n';
    }
  }
  const url=new URL('./runtime/'+path,import.meta.url);mkdirSync(new URL('./',url),{recursive:true});writeFileSync(url,body);
  manifest.push({path,bytes:Buffer.byteLength(body),originalBytes,sha:gitSHA(body),sha256:createHash('sha256').update(body).digest('hex')});
}
for(const client of ['Surge','Loon','Shadowrocket','QuantumultX']){
  const lyricsAdapter = {Loon:loonLyricsAdapter,Surge:surgeLyricsAdapter}[client] || flowAdapter;
  const responseAdapter = {Loon:loonEntryAdapter,Surge:surgeEntryAdapter}[client] || nativeEntryAdapter;
  const entryCodec = responseAdapter === nativeEntryAdapter ? '' : macMetadataEntry.toString()+'\n'+boundedJSON.toString()+
    (client==='Surge'?'\n'+surgeTrackBatch.toString():'');
  const lyricsSource=client==='Surge'?surgeLyrics:nativeLyrics;
  await save(client+'/script/SpotifyLyrics.js',`/* VerseLyrics ${client} adapter 18; core 3.2.2.\n * Original host bridge. No external JavaScript runtime.\n */\n/*\n${notice}*/\n(() => {\n"use strict";\n${runner}\n${localUntilIO(lyricsSource,["verseLyricsCore","translate","fallbackPalette"])}\n${localUntilIO(lyricsAdapter.replace('__CLIENT__',client),["nativeMain"])}\n})();\n`);
  await save(client+'/script/SpotifyLyrics.Entry.js',`/* VerseLyrics ${client} lightweight entry 3.2.2. */\n(() => {\n"use strict";\n${strip(nativeEntry)}${entryCodec ? '\n'+entryCodec : ''}\n${responseAdapter.replace('__CLIENT__',client)}\n})();\n`);
  if(client !== 'Loon') {
    const requestCore = client === 'Surge' ? surgeRequest : syncRequest;
    const adapter = client === 'Surge' ? surgeRequestAdapter : syncRequestAdapter;
    await save(client+'/script/SpotifyLyrics.Request.js',`(() => {\n"use strict";\n${requestCore}\n${adapter.replace('__CLIENT__',client)}\n})();\n`);
  }
}
await save('Egern/script/SpotifyLyrics/spotify-lyrics.js',`/* VerseLyrics 3.2.2 — Egern native ctx module. */\n/*\n${notice}*/\n${lyrics}`);
await save('Egern/script/SpotifyLyrics/spotify-lyrics-entry.js',entry);
await save('Egern/script/SpotifyLyrics/spotify-lyrics-request.js',request);
await save('Egern/script/SpotifyLyrics/NOTICE-UNICODE.txt',notice);
writeFileSync(new URL('./runtime-manifest.json',import.meta.url),JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify(manifest.map(({path,bytes})=>({path,bytes}))));
