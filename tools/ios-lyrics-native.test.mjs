import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {nativeTranslation,surgeArgument} from './translation-host.mjs';
import {encodeDocument,parseDocument} from '../src/spotify-lyrics.js';

const stage=fileURLToPath(new URL('../build/current-runtime/',import.meta.url));
const entries=Object.fromEntries(['Loon','Surge'].map(client=>[client,new vm.Script(readFileSync(new URL('../build/current-runtime/runtime/'+client+'/script/SpotifyLyrics.Entry.js',import.meta.url),'utf8'))]));
const id='0000000000000000000001',gid='00000000000000000000000000000001';
const isrc='ZZAAA2600001',title='波の手紙',originalCredit='Ada North',localCredit='北空アダ';
const meta={gid,name:title,artist:[{name:originalCredit}],album:{name:'静かな海'},duration:180000,external_ids:{isrc},keep:{unknown:true}};
const lyrics=['夜空に小さな灯が揺れる','波が岸へ帰る'];
const translated=['夜空中的小燈搖曳','海浪回到岸邊'];
const times=['1000','3500'];
const key='VerseLyrics.v1.cache';
const mode={CLIENT_PLATFORM:'mobile',FALLBACK_PROVIDER:'lrclib',FETCH_ARTWORK_COLOR:false};

function embed(title,names,overrides={}) {
  const entity={type:'track',id,uri:'spotify:track:'+id,title,artists:names.map(name=>({name})),duration:180000,...overrides};
  return '<script id="__NEXT_DATA__">'+JSON.stringify({props:{pageProps:{state:{data:{entity}}}}})+'</script>';
}

function runEntry(doc,{env=mode,store=new Map(),headers={},client='Loon',surgeSystem='iOS'}={}) {
  const body=typeof doc==='string'?doc:JSON.stringify(doc);
  const done=[];
  entries[client].runInNewContext({
    $request:{url:'https://gae2-spclient.spotify.com/metadata/4/track/'+gid,method:'GET',headers:{}},
    $response:{status:200,headers:{'Content-Type':'application/json',...headers},body:new Uint8Array(Buffer.from(body))},
    $environment:{system:surgeSystem},
    $argument:client==='Surge'?surgeArgument(env):env,$persistentStore:{read:k=>store.get(k),write:(v,k)=>store.set(k,v)},
    $done:result=>done.push(result),
  });
  assert.equal(done.length,1,'synchronous native completion');
  return {result:done[0],store};
}

for(const client of ['Loon','Surge'])test(client+' mobile track JSON retains untouched fields, marks the no-lyrics entry and caches its validated ISRC',()=>{
  for(const doc of [meta,{...meta,has_lyrics:false}]) {
    const {result,store}=runEntry(doc,{client});
    assert.deepEqual(JSON.parse(Buffer.from(result.body)),{...doc,has_lyrics:true});
    assert.equal(result.headers['Cache-Control'],'no-store');
    const identity=JSON.parse(store.get(key)).entries.find(e=>e.key==='meta:'+id).value;
    assert.deepEqual(identity,{id,title,album:meta.album.name,artists:[originalCredit],duration:180,isrc});
  }
});

for(const client of ['Loon','Surge'])test(client+' mobile entry passes through malformed, oversized, conflicting and restricted JSON and leaves the cache alone',()=>{
  for(const doc of [
    ...(client==='Loon'?[{...meta,has_lyrics:true}]:[]),{...meta,gid:'f'.repeat(32)},{...meta,hasLyrics:false},
    {...meta,has_lyrics:true,restriction:[{catalogue:'account'}]},{...meta,has_lyrics:true,keep:'x'.repeat(64000)},
    {...meta,restriction:[{catalogue:'account'}]},{...meta,duration:'180000'},
    {...meta,keep:'x'.repeat(64000)},'{"has_lyrics":false,"has_lyrics":true}', '{"gid":',
  ]) {
    const {result,store}=runEntry(doc,{client});
    assert.equal(result.body,undefined);
    assert.equal(store.size,0);
  }
  assert.equal(runEntry(meta,{client,env:{...mode,DISCOVER_MISSING:false}}).result.body,undefined);
  assert.equal(runEntry(meta,{client,headers:{'x-verselyrics':'3.2.2'}}).result.body,undefined);
});

for(const [client,surgeSystem] of [['Loon','iOS'],['Surge','iOS'],['Surge','macOS']])test(client+' '+surgeSystem+' missing lyrics use the intercepted identity for localized matching and synced translations',async()=>{
  const {store}=runEntry(meta,{client,surgeSystem});
  const catalog={isrc,recordings:[{title,length:180000,
    relations:[{'target-type':'url',url:{resource:'https://open.spotify.com/track/'+id}}],
    'artist-credit':[{name:localCredit,artist:{id:'00000000-0000-0000-0000-000000000003',name:localCredit,aliases:[{name:originalCredit,type:'Artist name'}]}}],
  }]};
  const candidate={trackName:title,artistName:localCredit,albumName:meta.album.name,duration:180,syncedLyrics:'[00:01.00]'+lyrics[0]+'\n[00:03.50]'+lyrics[1]};
  // The Surge hook requires body access even when upstream has no body.
  const output=await nativeTranslation(client,{stage,body:Buffer.alloc(0),status:404,headerOnly:client==='Loon',env:mode,store,surgeSystem,sourceReply:(target,options)=>{
    assert.ok(!Object.keys(options.headers).some(name=>/authorization|cookie|client-token/i.test(name)));
    const url=new URL(target);
    if(url.hostname==='open.spotify.com') return {body:embed(title,[originalCredit])};
    if(url.hostname==='musicbrainz.org') {
      assert.equal(url.pathname,'/ws/2/isrc/'+isrc);
      return {body:JSON.stringify(catalog)};
    }
    if(url.hostname==='lrclib.net') {
      if(url.pathname==='/api/get') return {status:404,body:'{}'};
      return {body:JSON.stringify(url.searchParams.get('artist_name')===localCredit?[candidate]:[])};
    }
    assert.equal(url.hostname,'translate.googleapis.com');
    assert.deepEqual(url.searchParams.getAll('q'),lyrics);
    return {body:JSON.stringify(translated)};
  }});
  assert.equal(output.done,1);
  assert.equal(output.result.status,200);
  assert.equal(output.maxActive,1);
  assert.equal(output.calls.filter(call=>call.url.includes('musicbrainz.org')).length,1);
  assert.ok(output.calls.length<=7);
  const doc=JSON.parse(output.bytes).lyrics;
  assert.equal(doc.syncType,'LINE_SYNCED');
  const expected=lyrics.map((line,i)=>[surgeSystem==='macOS'?line+'\n'+translated[i]:line,times[i]]);
  assert.deepEqual(doc.lines.map(line=>[line.words,line.startTimeMs]),expected);
  assert.deepEqual(doc.alternatives,[{language:'zh-CN',lines:translated}]);
  if(surgeSystem==='macOS') assert.deepEqual(doc.previewLines,[]);
});

test('mobile header-only no-match leaves the original 404 body and status with Loon',async()=>{
  const original=Buffer.from('original Spotify error body');
  const {store}=runEntry({...meta,external_ids:{}});
  const output=await nativeTranslation('Loon',{stage,body:original,status:404,headerOnly:true,env:mode,store,
    sourceReply:()=>({status:404,body:'{}'})});
  assert.equal(output.done,1);
  assert.equal(output.result.status,undefined);
  assert.equal(output.result.body,undefined);
  assert.deepEqual(output.bytes,original);
});

for(const client of ['Loon','Surge'])test(client+' mobile lyric limit checks actual bytes while Mac can translate a larger valid reply',async()=>{
  const doc={lyrics:{syncType:'LINE_SYNCED',language:'ja',lines:lyrics.map((words,i)=>({words,startTimeMs:times[i],endTimeMs:'0',syllables:[]}))},extra:'x'.repeat(64000)};
  const original=Buffer.from(encodeDocument(doc,'json'));
  const sourceReply=()=>({body:JSON.stringify(translated)});
  const mobile=await nativeTranslation(client,{stage,body:original,env:{CLIENT_PLATFORM:'mobile'},sourceReply});
  assert.equal(mobile.done,1);
  assert.equal(mobile.calls.length,0);
  assert.deepEqual(mobile.bytes,original);
  const mac=await nativeTranslation(client==='Loon'?'Mac':'Surge',{stage,body:original,surgeSystem:'macOS',sourceReply});
  assert.equal(mac.done,1);
  assert.equal(mac.calls.length,1);
  const displayed=parseDocument(mac.bytes,'application/json');
  assert.deepEqual(displayed.words,lyrics.map((line,i)=>line+'\n'+translated[i]));
  assert.deepEqual(displayed.lyrics.lines.map(line=>line.startTimeMs),times);
  assert.equal(displayed.hasAlternatives,true);
});

const noTranslation={...mode,TRANSLATION_ENABLED:false};
function sourceRecord(name,artist) {
  return {trackName:name,artistName:artist,albumName:meta.album.name,duration:180,syncedLyrics:'[00:01.00]一盏灯\n[00:03.50]两扇窗'};
}
function fallback(store,sourceReply,options={}) {
  return nativeTranslation('Surge',{stage,body:Buffer.alloc(0),status:404,store,sourceReply,
    env:noTranslation,systemLanguage:'en-GB',...options});
}

for (const platform of ['iOS','macOS']) for (const [label,name,artist,localName,localArtist,locale] of [
  ['Mandarin','Northern Station','Lin Bei','北站','林北','en-GB'],
  ['Japanese','First Love','Hikaru Utada','First Love','宇多田光','en-GB'],
  ['Korean','Winter Letter','Min Ha','겨울 편지','민하','fr-FR'],
  ['Arabic','The Harbour','Mira Layl','المرفأ','ميرا ليل',undefined],
]) test(platform+' uses same-track Spotify labels for '+label+' independently of the system locale',async()=>{
  const {store}=runEntry({...meta,name,artist:[{name:artist}],external_ids:{}},{client:'Surge',surgeSystem:platform});
  const searched=[];
  const reply=(target,options)=>{
    const url=new URL(target);
    if(url.hostname==='open.spotify.com') return {body:embed(localName,[localArtist])};
    searched.push([url.searchParams.get('track_name'),url.searchParams.get('artist_name')]);
    const ok=searched.at(-1)[0]===localName && searched.at(-1)[1]===localArtist;
    return url.pathname==='/api/get'?{status:404,body:'{}'}:{body:JSON.stringify(ok?[sourceRecord(localName,localArtist)]:[])};
  };
  const output=await fallback(store,reply,{surgeSystem:platform,systemLanguage:locale});
  assert.equal(output.done,1);assert.equal(output.result.status,200);
  const native=JSON.parse(output.bytes).lyrics;
  assert.deepEqual(native.lines.map(line=>line.startTimeMs),times);
  if(platform==='macOS') assert.deepEqual(native.previewLines,[]);
  assert.deepEqual(searched,[[name,artist],[localName,localArtist]]);
  const lookups=output.calls.filter(x=>new URL(x.url).hostname==='open.spotify.com');
  assert.equal(lookups.length,1);
  assert.equal(lookups[0].url,'https://open.spotify.com/embed/track/'+id);
  assert.equal(lookups[0].options.headers['Accept-Language'],'zh-CN');
  assert.equal(lookups[0].options['auto-cookie'],false);
  assert.equal(lookups[0].options['auto-redirect'],false);
  assert.ok(!Object.keys(lookups[0].options.headers).some(h=>/cookie|authorization|client-token/i.test(h)));
  assert.equal(output.maxActive,1);
  assert.equal((await fallback(store,()=>{throw Error('unexpected warm lookup');},{surgeSystem:platform})).calls.length,0);
});

for(const surgeSystem of ['iOS','macOS']) test(surgeSystem+' remembers a valid native availability=true identity for a later 404 without modifying its metadata',async()=>{
  const {result,store}=runEntry({...meta,has_lyrics:true},{client:'Surge',surgeSystem});
  assert.deepEqual(Object.keys(result),[]);
  const entries=JSON.parse(store.get(key)).entries;
  assert.equal(entries.find(e=>e.key==='availability:'+id).value,true);
  assert.equal(entries.find(e=>e.key==='meta:'+id).value.isrc,isrc);
  const output=await fallback(store,target=>{
    const url=new URL(target);
    if(url.hostname==='open.spotify.com') return {body:embed(title,[localCredit])};
    return {body:JSON.stringify(sourceRecord(title,originalCredit))};
  },{surgeSystem});
  assert.equal(output.result.status,200);
  if(surgeSystem==='macOS') assert.deepEqual(JSON.parse(output.bytes).lyrics.previewLines,[]);
  assert.ok(output.calls.every(x=>!x.url.includes('spclient.')));
});

for (const [label,original,localized,overrides,singers] of [
  ['different Spotify ID','Mist','晨雾',{id:'0000000000000000000002'},[localCredit]],
  ['different URI','Mist','晨雾',{uri:'spotify:track:0000000000000000000002'},[localCredit]],
  ['different duration','Mist','晨雾',{duration:183000},[localCredit]],
  ['different ISRC','Mist','晨雾',{external_ids:{isrc:'ZZAAA2600099'}},[localCredit]],
  ['incomplete credit','Mist','晨雾',{},[localCredit,'Another Artist']],
  ['live versus studio','Mist - Live','晨雾',{},[localCredit]],
  ['remix versus studio','Mist','晨雾（リミックス）',{},[localCredit]],
  ['cover versus studio','Mist','晨雾 (커버)',{},[localCredit]],
]) test('locale lookup rejects '+label,async()=>{
  const {store}=runEntry({...meta,name:original},{client:'Surge'});
  const output=await fallback(store,target=>{
    const url=new URL(target);
    if(url.hostname==='open.spotify.com') return {body:embed(localized,singers,overrides)};
    if(url.hostname==='musicbrainz.org' || url.pathname==='/api/get') return {status:404,body:'{}'};
    return {body:JSON.stringify([sourceRecord(localized,localCredit)])};
  });
  assert.equal(output.done,1);assert.equal(output.result.status,undefined);
  assert.ok(output.calls.filter(x=>x.url.includes('lrclib.net')).every(x=>new URL(x.url).searchParams.get('track_name')===original));
});

test('an unavailable or oversized localized page still permits the exact original recording',async()=>{
  for (const response of [{status:503,body:''},{body:'x'.repeat(49153)},{body:'<html>unavailable</html>'}]) {
    const {store}=runEntry(meta,{client:'Surge'});
    const output=await fallback(store,target=>{
      const url=new URL(target);
      if(url.hostname==='open.spotify.com') return response;
      if(url.pathname==='/api/get') return {status:404,body:'{}'};
      return {body:JSON.stringify([sourceRecord(title,originalCredit)])};
    });
    assert.equal(output.result.status,200);
    assert.equal(output.calls.filter(call=>call.url.includes('open.spotify.com/')).length,1);
    assert.deepEqual(JSON.parse(output.bytes).lyrics.lines.map(l=>l.startTimeMs),times);
  }
});

test('an exact recording in the source needs one request even with an en-GB system',async()=>{
  const {store}=runEntry(meta,{client:'Surge'});
  const output=await fallback(store,()=>({body:JSON.stringify(sourceRecord(title,originalCredit))}));
  assert.equal(output.result.status,200);
  assert.equal(output.calls.length,1);
  assert.equal(new URL(output.calls[0].url).pathname,'/api/get');
});

for(const provider of ['qq','netease']) for(const platform of ['iOS','macOS']) test(platform+' '+provider+' uses verified Simplified Chinese on the first search for an English title and artist',async()=>{
  const {store}=runEntry({...meta,name:'Night Ferry',artist:[{name:'River Song'}],external_ids:{}},{client:'Surge',surgeSystem:platform});
  const phases=[];
  const output=await fallback(store,(target,options)=>{
    const url=new URL(target);
    if(url.hostname==='open.spotify.com') {phases.push('locale');return {body:embed('夜渡',['江聲'])};}
    if(url.pathname.includes('cloudsearch') || url.pathname.includes('/soso/')) {
      const query=provider==='qq'?url.searchParams.get('w'):new URLSearchParams(options.body).get('s');
      const localized=query==='夜渡 江声';phases.push(localized?'Chinese search':'original search');
      const song=provider==='qq'?{songmid:'Fixture',songname:'夜渡',singer:[{name:'江声'}],albumname:meta.album.name,interval:180}:
        {id:42,name:'夜渡',ar:[{name:'江声'}],al:{name:meta.album.name},dt:180000};
      const matches=localized?[song]:[];
      return {body:JSON.stringify(provider==='qq'?{code:0,data:{song:{list:matches}}}:{code:200,result:{songs:matches}})};
    }
    phases.push('lyrics');
    const lyric='[00:01.00]一盏灯\n[00:03.50]两扇窗';
    return {body:JSON.stringify(provider==='qq'?{code:0,lyric}:{code:200,lrc:{lyric}})};
  },{surgeSystem:platform,format:'protobuf',env:{...noTranslation,FALLBACK_PROVIDER:provider}});
  assert.equal(output.result.status,200);
  assert.deepEqual(parseDocument(output.bytes,'application/x-protobuf').words,['一盏灯','两扇窗']);
  assert.deepEqual(phases,['locale','Chinese search','lyrics']);
  assert.equal(output.calls[0].options.headers['Accept-Language'],'zh-CN');
  assert.ok(output.calls.every(c=>!Object.keys(c.options.headers).some(k=>/cookie|authorization|client-token/i.test(k))));
  const saved=JSON.parse(store.get(key)).entries.find(e=>e.key==='meta:'+id).value;
  assert.equal(saved.title,'Night Ferry');
  assert.deepEqual(saved.artists,['River Song']);
  assert.equal(output.maxActive,1);
});

// Simulate the native requests with public-style catalog fields only. All
// timed text is synthetic; no source, Spotify client or account is required.
const qqList=list=>({body:JSON.stringify({code:0,data:{song:{list}}})});
const qqSong=(songname,name,albumname=meta.album.name)=>({songmid:'Fixture',songname,singer:[{name}],albumname,interval:180});
const qqLines={body:JSON.stringify({code:0,lyric:'[00:01.00]一盏灯\n[00:03.50]两扇窗'})};
const qqOptions={env:{...noTranslation,FALLBACK_PROVIDER:'qq'}};
// The Spotify ID for this recording belongs to a compilation. Using QQ's
// album here would skip the cross-album path that failed on a cold start.
const encounter={...meta,name:'遇見',duration:209760,album:{name:'上一首情歌 (國語精選)'},
  artist:[{name:'Stefanie Sun'}],has_lyrics:true,external_ids:{}};
const registered={songmid:'001xJbdb2MBaaz',songname:'遇见',singer:[{id:109,name:'孙燕姿'}],albumname:'The Moment',interval:210};
const placeholder={...registered,songmid:'001vkrXV3BAGwV',singer:[{id:0,name:'孙燕姿'}],albumname:'香港电台2003年度十大金曲奖'};
const autoLookup={...noTranslation,FALLBACK_PROVIDER:'auto',LOOKUP_LOG:true};
for(const surgeSystem of ['iOS','macOS']) for(const origin of ['empty','en-GB','zh-TW']) test(surgeSystem+' QQ auto uses a valid singer ID from a different album with '+origin,async()=>{
  const doc=origin==='zh-TW'?{...encounter,artist:[{name:'孫燕姿'}]}:encounter;
  const store=origin==='empty'?new Map():runEntry(doc,{client:'Surge',surgeSystem}).store;
  const output=await fallback(store,target=>{
    const u=new URL(target);
    if(u.hostname==='open.spotify.com')return {body:embed('遇見',['孙燕姿'],{duration:209760})};
    if(u.pathname.includes('/soso/'))return qqList([placeholder,{...registered,songname:'遇见 (Live)'},registered]);
    if(u.searchParams.get('songmid')===registered.songmid)return qqLines;
    throw Error('unexpected source');
  },{env:autoLookup,format:'protobuf',systemLanguage:origin==='zh-TW'?'zh-TW':'en-GB',surgeSystem});
  assert.equal(output.result.status,200);
  assert.equal(output.maxActive,1);
  const search=output.calls.find(c=>c.url.includes('/soso/'));
  assert.equal(new URL(search.url).searchParams.get('w'),'遇见 孙燕姿');
  assert.ok(search.options.timeout>2 && search.options.timeout<=2.5);
  assert.equal(new URL(output.calls.at(-1).url).searchParams.get('songmid'),registered.songmid);
  assert.deepEqual(output.logs,['[SpotifyLyrics] 歌词响应 HTTP 404','[SpotifyLyrics] QQ 音乐 已匹配','[SpotifyLyrics] 已生成补充歌词']);
  assert.deepEqual(parseDocument(output.bytes,'application/x-protobuf').words,['一盏灯','两扇窗']);
});

test('QQ rejects a lone placeholder, an invalid duet and two genuinely ambiguous recordings',async()=>{
  for(const list of [[placeholder],[{...registered,singer:[...registered.singer,...placeholder.singer]}],
    [registered,{...placeholder,singer:[{id:82,name:'孙燕姿'}]}],[registered,{...placeholder,singer:registered.singer}]]) {
    const {store}=runEntry(encounter,{client:'Surge'});
    const output=await fallback(store,target=>new URL(target).hostname==='open.spotify.com'?
      {body:embed('遇見',['孙燕姿'],{duration:209760})}:qqList(list),qqOptions);
    assert.equal(output.result.status,undefined);
    assert.equal(output.calls.filter(c=>c.url.includes('/lyric/')).length,0);
    assert.deepEqual(output.logs,[]);
  }
});

test('NetEase accepts compilation copies only with independent recording evidence for every row',async()=>{
  const record={name:'遇见',ar:[{id:9272,name:'孙燕姿'}],dt:209760,mv:34755363,h:{size:8392664}};
  const songs=['白羽毛之恋 华语典藏情歌 Vol.2','The Moment','2 Her','My Story,Your Song'].map((name,i)=>({...record,id:123+i,al:{name}}));
  for(const change of [null,{mv:0},{mv:800},{dt:209761},{h:null},{h:{size:9000000}},{ar:[{id:42,name:'孙燕姿'}]}]) {
    const {store}=runEntry(encounter,{client:'Surge'});
    const candidates=[...songs.slice(0,-1),{...songs.at(-1),...change}];
    const output=await fallback(store,target=>{
      const u=new URL(target);
      if(u.hostname==='open.spotify.com')return {body:embed('遇見',['孙燕姿'],{duration:209760})};
      if(u.pathname.includes('cloudsearch'))return {body:JSON.stringify({code:200,result:{songs:candidates}})};
      return {body:JSON.stringify({code:200,lrc:{lyric:JSON.parse(qqLines.body).lyric}})};
    },{env:{...noTranslation,FALLBACK_PROVIDER:'netease'}});
    assert.equal(output.result.status,change?undefined:200);
    assert.equal(output.calls.filter(c=>c.url.includes('/api/song/lyric')).length,change?0:1);
  }
});

test('Surge lookup logging is opt-in and never prints exceptions, track data, URLs or credentials',async()=>{
  for (const enabled of [true,false]) {
    const {store}=runEntry(encounter,{client:'Surge'});
    const output=await fallback(store,()=>{throw Error('timeout confidential');},
      {env:{...qqOptions.env,LOOKUP_LOG:enabled}});
    assert.equal(output.result.status,undefined);
    assert.deepEqual(output.logs,enabled?['[SpotifyLyrics] 歌词响应 HTTP 404','[SpotifyLyrics] QQ 音乐 超时','[SpotifyLyrics] 未补词，保留原响应']:[]);
    assert.doesNotMatch(JSON.stringify(output.logs),/confidential|Stefanie|遇見|https|0000000000000000000001|synthetic-never-forward/);
  }
});

for(const surgeSystem of ['iOS','macOS']) for(const [lang,name,artist,album,query,albumCN] of [
  ['zh-TW','夢裡花','張韶涵','夢裡花','梦里花 张韶涵','梦里花'],
  ['zh-Hant-HK','從開始到現在','張信哲','心願','从开始到现在 张信哲','心愿'],
  ['en-GB','遇見','Stefanie Sun','The Moment','遇见 孙燕姿','The Moment'],
  ['zh-TW','晴天','周杰倫','葉惠美','晴天 周杰伦','叶惠美'],
  ['en-GB','線索','River Song (江聲)','餘韻','线索 江声','余韵'],
]) test(surgeSystem+' '+lang+' searches QQ for '+query+' offline-normalized with the exact album',async()=>{
  const {result,store}=runEntry({...meta,name,artist:[{name:artist}],album:{name:album},has_lyrics:true,external_ids:{}},{client:'Surge',surgeSystem});
  assert.deepEqual(Object.keys(result),[]);
  const [title,singer]=query.split(' '),song=qqSong(title,singer,albumCN);
  const reply=target=>{
    const url=new URL(target);
    if(url.pathname.includes('/soso/')) return qqList([
      {...song,songmid:'Compilation',albumname:'Compilation'}, {...song,songmid:'Live',songname:title+' (Live)'},
      {...song,songmid:'Other',singer:[{name:'另一人'}]}, song,
    ]);
    return qqLines;
  };
  const options={...qqOptions,surgeSystem,systemLanguage:lang,format:'protobuf'};
  const out=await fallback(store,reply,options);
  assert.equal(out.result.status,200);
  assert.equal(out.calls.length,2);
  assert.equal(new URL(out.calls[0].url).searchParams.get('w'),query);
  assert.equal(new URL(out.calls[1].url).searchParams.get('songmid'),'Fixture');
  const saved=JSON.parse(store.get(key)).entries.find(e=>e.key==='meta:'+id).value;
  assert.deepEqual([saved.title,saved.artists[0],saved.album],[name,artist,album]);
  const warm=await fallback(store,reply,options);
  assert.equal(warm.calls.length,0);
  assert.equal(warm.result.status,200);
});

test('QQ keeps the original search available after a verified Chinese search misses',async()=>{
  const {store}=runEntry({...meta,name:'Blue Sky',external_ids:{}},{client:'Surge'});
  const terms=[];
  const out=await fallback(store,target=>{
    const url=new URL(target);
    if(url.hostname==='open.spotify.com') return {body:embed('藍天',['北雲'])};
    if(url.pathname.includes('/soso/')) {
      const q=url.searchParams.get('w');terms.push(q);
      return qqList(q==='Blue Sky Ada North'?[qqSong('Blue Sky',originalCredit)]:[]);
    }
    return qqLines;
  },qqOptions);
  assert.equal(out.result.status,200);
  assert.deepEqual(terms,['蓝天 北云','Blue Sky Ada North']);
});

test('QQ uses the original identity when the public locale is invalid, too large, or down',async()=>{
  for(const value of [embed('别名',['另一个人'],{duration:185000}),embed('别名',['另一个人'],{id:'0'.repeat(22)}),
    embed('别名 (Live)',['另一个人']),'x'.repeat(49153),null]) {
    const {store}=runEntry({...meta,name:'微風',external_ids:{}},{client:'Surge'});
    const out=await fallback(store,target=>{
      const url=new URL(target);
      if(url.hostname==='open.spotify.com') return value?{body:value}:{status:503,body:''};
      return url.pathname.includes('/soso/')?qqList([qqSong('微风',originalCredit)]):qqLines;
    },qqOptions);
    assert.equal(out.result.status,200);
    assert.equal(new URL(out.calls[1].url).searchParams.get('w'),'微风 Ada North');
    assert.ok(!JSON.parse(store.get(key)).entries.some(e=>e.key==='catalog:zh-CN:'+id));
  }
});

test('QQ only searches once when both labels simplify to the same query',async()=>{
  const {store}=runEntry({...meta,name:'夢裡花',artist:[{name:'張韶涵'}],external_ids:{}},{client:'Surge'});
  const out=await fallback(store,target=>new URL(target).hostname==='open.spotify.com'?
    {body:embed('梦里花',['张韶涵'])}:qqList([]),qqOptions);
  assert.equal(out.result.status,undefined);
  assert.equal(out.calls.filter(c=>new URL(c.url).searchParams.has('w')).length,1);
});

test('Auto keeps the simplified identity across a QQ failure, then NetEase can match it',async()=>{
  const {store}=runEntry({...meta,name:'回聲',external_ids:{}},{client:'Surge'});
  const out=await fallback(store,target=>{
    const url=new URL(target);
    if(url.hostname==='open.spotify.com') return {body:embed('回聲',['北雲'])};
    if(url.hostname==='c.y.qq.com') return {status:500,body:''};
    if(url.pathname.includes('cloudsearch')) return {body:JSON.stringify({code:200,result:{songs:[
      {id:42,name:'回声',ar:[{name:'北云'}],al:{name:meta.album.name},dt:180000},
    ]}})};
    return {body:JSON.stringify({code:200,lrc:{lyric:JSON.parse(qqLines.body).lyric}})};
  },{env:{...noTranslation,FALLBACK_PROVIDER:'auto'}});
  assert.equal(out.result.status,200);
  assert.deepEqual(out.calls.map(c=>new URL(c.url).hostname),['open.spotify.com','c.y.qq.com','music.163.com','music.163.com']);
  assert.equal(new URL(out.calls[1].url).searchParams.get('w'),'回声 北云');
  assert.equal(new URLSearchParams(out.calls[2].options.body).get('s'),'回声 北云');
  assert.equal(out.maxActive,1);
});

test('A verified ISRC can supply a registered Chinese artist when Spotify only has English',async()=>{
  const {store}=runEntry({...meta,name:'Sky'},{client:'Surge'});
  const catalog={isrc,recordings:[{title:'Sky',length:180000,'artist-credit':[{name:originalCredit,artist:{
    id:'00000000-0000-0000-0000-000000000003',name:originalCredit,aliases:[
      {name:'无效',locale:'zh',ended:true},{name:'不采用',locale:'zh',type:'Search hint'},
      {name:'北雲',locale:'zh-Hant',type:'Artist name'},
    ]}}]}]};
  const terms=[];
  const out=await fallback(store,target=>{
    const url=new URL(target);
    if(url.hostname==='open.spotify.com') return {body:embed('Sky',[originalCredit])};
    if(url.hostname==='musicbrainz.org') return {body:JSON.stringify(catalog)};
    if(url.pathname.includes('/soso/')) {
      const q=url.searchParams.get('w');terms.push(q);
      return qqList(q==='Sky 北云'?[qqSong('Sky','北云')]:[]);
    }
    return qqLines;
  },qqOptions);
  assert.equal(out.result.status,200);
  assert.deepEqual(terms,['Sky Ada North','Sky 北云']);
});

test('QQ verifies bilingual Japanese credits, rejects qualifiers, different surnames and incomplete duets',async()=>{
  for(const [credit,ok,guest] of [['宇多田光 (宇多田ヒカル)',true],['宇多田光 (他人ヒカル)',false],['宇多田光 (宇多田ライブ)',false],['宇多田光 (Cover)',false],['宇多田光 (宇多田ヒカル)',false,true]]) {
    const {store}=runEntry({...meta,name:'First Love',artist:[{name:'Hikaru Utada'}],external_ids:{}},{client:'Surge'});
    const song=qqSong('First Love',credit);
    if(guest) song.singer.push({name:'Another Artist'});
    const out=await fallback(store,target=>{
      const url=new URL(target);
      if(url.hostname==='open.spotify.com') return {body:embed('First Love',['宇多田光'])};
      return url.pathname.includes('/soso/')?qqList([song]):qqLines;
    },qqOptions);
    assert.equal(new URL(out.calls[1].url).searchParams.get('w'),'First Love 宇多田光');
    assert.equal(out.result.status,ok?200:undefined);
  }
});

// The public catalog lists a Japanese artist name and its Chinese and Latin
// aliases on the same artist ID. Lyric text below is a synthetic fixture.
const utada={id:18122,name:'宇多田ヒカル',tns:['宇多田光'],alias:['Hikaru Utada'],alia:['Hikaru Utada']};
const firstLove={id:22786083,name:'First Love',ar:[utada],al:{name:'First Love'},dt:257893};
async function neteaseLookup(artists,songs,platform='iOS') {
  const {store}=runEntry({...meta,name:'First Love',artist:artists.map(name=>({name})),album:{name:'First Love'},duration:257293,external_ids:{}},
    {client:'Surge',surgeSystem:platform});
  return fallback(store,target=>{
    const url=new URL(target);
    if(url.hostname==='open.spotify.com') return {status:404,body:''};
    assert.equal(url.hostname,'music.163.com');
    if(url.pathname==='/api/cloudsearch/pc') return {body:JSON.stringify({code:200,result:{songs}})};
    assert.equal(url.pathname,'/api/song/lyric');
    return {body:JSON.stringify({code:200,lrc:{lyric:'[00:01.00]一盏灯\n[00:03.50]两扇窗'}})};
  },{surgeSystem:platform,format:'protobuf',env:{...noTranslation,FALLBACK_PROVIDER:'netease'}});
}

for(const platform of ['iOS','macOS']) test(platform+' matches NetEase Japanese credits and their registered Chinese and English names',async()=>{
  const songs=[
    {...firstLove,id:1,name:'First Love (2022 Mix)'},
    {...firstLove,id:2,ar:[utada,{id:19,name:'David Sanborn'}]},
    {...firstLove,id:3,ar:[{id:20,name:'A Different Singer'}]},
    firstLove,
  ];
  for(const name of ['Hikaru Utada','宇多田光','宇多田ヒカル']) {
    const out=await neteaseLookup([name],songs,platform);
    assert.equal(out.result.status,200,name);
    assert.deepEqual(parseDocument(out.bytes,'application/x-protobuf').words,['一盏灯','两扇窗']);
    assert.deepEqual(out.calls.map(c=>new URL(c.url).pathname),['/embed/track/'+id,'/api/cloudsearch/pc','/api/song/lyric']);
    assert.equal(new URL(out.calls[2].url).searchParams.get('id'),String(firstLove.id));
  }
});

test('NetEase aliases keep one artist per credit across reordered duets',async()=>{
  const guest={id:42,name:'두리',alia:['River Lee']};
  const out=await neteaseLookup(['River Lee','宇多田光'],[{...firstLove,ar:[utada,guest]}]);
  assert.equal(out.result.status,200);
  assert.deepEqual(out.calls.map(c=>new URL(c.url).pathname),['/embed/track/'+id,'/api/cloudsearch/pc','/api/song/lyric']);
});

test('NetEase rejects missing or ambiguous artist evidence and different recordings',async()=>{
  const guest={id:42,name:'두리',alias:['River Lee']};
  for(const [reason,names,song] of [
    ['uncredited guest',['宇多田光'],{ar:[utada,guest]}],
    ['missing guest',['宇多田光','River Lee'],{ar:[utada]}],
    ['duplicate artist ID',['宇多田光','River Lee'],{ar:[utada,{...guest,id:utada.id}]}],
    ['shared alias',['宇多田光','River Lee'],{ar:[utada,{...guest,tns:['宇多田光']}]}],
    ['missing artist ID',['宇多田光'],{ar:[{...utada,id:0}]}],
    ['alias on song only',['宇多田光'],{ar:[{id:42,name:'Another Singer'}],alia:['宇多田光']}],
    ['untyped artist alias',['宇多田光'],{ar:[{id:42,name:'Another Singer',alias:'宇多田光'}]}],
    ['overlong artist alias list',['宇多田光'],{ar:[{...utada,alias:Array(40).fill('extra')}]}],
    ['live recording',['宇多田光'],{name:'First Love (Live)'}],
    ['different duration',['宇多田光'],{dt:261123}],
  ]) {
    const out=await neteaseLookup(names,[{...firstLove,...song}]);
    assert.equal(out.result.status,undefined,reason);
    assert.ok(!out.calls.some(c=>new URL(c.url).pathname==='/api/song/lyric'),reason);
  }
});

test('NetEase checks conflicting artist IDs across otherwise identical search results',async()=>{
  const name='Hikaru Utada';
  const duplicate={...firstLove,id:22786084};
  const sameArtist=await neteaseLookup([name],[firstLove,duplicate]);
  assert.equal(sameArtist.result.status,200);
  for(const other of [{id:77,name:'Another Singer',alias:[name]},{id:77,name}]) {
    const out=await neteaseLookup([name],[{...duplicate,ar:[other]},firstLove]);
    assert.equal(out.result.status,undefined);
    assert.ok(!out.calls.some(c=>new URL(c.url).pathname==='/api/song/lyric'));
  }
});

test('an English-only list can match after the album signature and Chinese list miss',async()=>{
  const {store}=runEntry({...meta,name:'Moon Station',external_ids:{}},{client:'Surge'});
  const output=await fallback(store,target=>{
    const url=new URL(target);
    if(url.hostname==='open.spotify.com') return {body:embed('月台',[localCredit])};
    if(url.pathname==='/api/get') return {status:404,body:'{}'};
    return {body:JSON.stringify(url.searchParams.get('artist_name')===originalCredit?
      [{...sourceRecord('Moon Station',originalCredit),albumName:'Compilation'}]:[])};
  });
  assert.equal(output.result.status,200);assert.equal(output.calls.length,4);
});

test('a confirmed Chinese title still requires every credited artist for the same track',async()=>{
  const group=['Ada North','Ren West'],local=['北空アダ','西蓮'];
  const {store}=runEntry({...meta,name:'Moon Station',artist:group.map(name=>({name})),external_ids:{}},{client:'Surge'});
  const output=await fallback(store,target=>{
    const url=new URL(target);
    if(url.hostname==='open.spotify.com') return {body:embed('月台',local)};
    if(url.pathname==='/api/get') return {status:404,body:'{}'};
    return {body:JSON.stringify([sourceRecord('月台',local[0]),sourceRecord('月台','Another Singer')])};
  });
  assert.equal(output.result.status,undefined);
});

test('official synced lyrics, denied requests and offline lookups make no locale fetch',async()=>{
  const {store}=runEntry(meta,{client:'Surge'});
  const doc={lyrics:{syncType:'LINE_SYNCED',language:'zh',lines:[{words:'一盏灯',startTimeMs:'1000'}]}};
  for (const [status,body,env] of [[200,Buffer.from(JSON.stringify(doc)),mode],[403,Buffer.from('denied'),mode],
    [404,Buffer.alloc(0),{...mode,NETWORK_MODE:'cache-only'}]]) {
    const output=await fallback(store,()=>{throw Error('unexpected network');},{status,body,env});
    assert.equal(output.calls.length,0);assert.deepEqual(output.bytes,body);
  }
});

test('only a linked same-duration recording can supply a different catalog title after Spotify omits a translation',async()=>{
  for (const linked of [true,false]) {
    const {store}=runEntry({...meta,name:'Station Letter'},{client:'Surge'});
    const output=await fallback(store,target=>{
      const url=new URL(target);
      if(url.hostname==='open.spotify.com') return {body:embed('Station Letter',[originalCredit])};
      if(url.hostname==='musicbrainz.org') return {body:JSON.stringify({isrc,recordings:[{title,length:180000,
        relations:linked?[{'target-type':'url',url:{resource:'https://open.spotify.com/track/'+id}}]:[],
        'artist-credit':[{name:localCredit,artist:{id:'00000000-0000-0000-0000-000000000003',name:localCredit,aliases:[{name:originalCredit}]}}]}]})};
      if(url.pathname==='/api/get') return {status:404,body:'{}'};
      const found=url.searchParams.get('track_name')===title && url.searchParams.get('artist_name')===localCredit;
      return {body:JSON.stringify(found?[sourceRecord(title,localCredit)]:[])};
    });
    assert.equal(output.result.status,linked?200:undefined);assert.ok(output.calls.length<=12);
  }
});
