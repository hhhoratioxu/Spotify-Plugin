import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import vm from 'node:vm';
import {base62Hex,parseDocument,sourceCandidates,dataField as d,stringField as s,numberField as n,join as wire} from '../src/spotify-lyrics.js';
import {nativeTranslation,surgeArgument} from './translation-host.mjs';
import {createSurgeModule,surgeDefaults} from './surge-module.mjs';

// Public catalog identities only. All lines and timing below are test data.
const id='76fA8sJqN2JGonoyv474Uj',title='千里之外',album='周杰倫2007世界巡迴演唱會';
const host='https://gae2-spclient.spotify.com:443/';
const url=host+'color-lyrics/v2/track/'+id+'?clientLanguage=en-GB';
const uri='spotify:track:'+id, duration=257133,publishedMs=1201622400000;
const english=['Jay Chou','Fei Yu-ching'],local=['周杰倫','費玉清'],simple=['周杰伦','费玉清'];
const stage=fileURLToPath(new URL('../build/current-runtime/',import.meta.url));
const load=kind=>new vm.Script(readFileSync(stage+'runtime/Surge/script/SpotifyLyrics.'+kind+'.js','utf8'));
const request=load('Request'),entry=load('Entry');
const mock='[00:01.00]测试用例甲\n[00:03.50]测试用例乙';
const qqId='0011wZyw0QhSI7',neId=185733;
const singer=simple.map((name,i)=>({name,id:[4558,131][i]}));
const ar=simple.map((name,i)=>({name,id:[6452,2747][i]}));
const qq={songname:title+' (Live)',interval:257,albumname:'2007世界巡回演唱会',songmid:qqId,singer};
const ne={name:title+'(Live)',dt:duration,al:{name:'周杰伦2007世界巡回演唱会'},publishTime:publishedMs,id:neId,ar};
const encode=o=>({body:JSON.stringify(o)});
function search({date='2008-01-31T00:00:00Z',qqUnavailable=false}={}) {
  const selected=[],queries=[];
  function sourceReply(target,options) {
    const u=new URL(target);
    if(u.hostname==='open.spotify.com') {
      assert.equal(target,'https://open.spotify.com/embed/track/'+id);
      const entity={id,uri,type:'track',title,duration,artists:local.map(name=>({name})),releaseDate:{isoString:date}};
      return {body:'<script id="__NEXT_DATA__">'+JSON.stringify({props:{pageProps:{state:{data:{entity}}}}})+'</script>'};
    }
    if(u.pathname.includes('/soso/')){
      queries.push(u.searchParams.get('w'));
      if(qqUnavailable)return {status:503,body:'{}'};
      return encode({code:0,data:{song:{list:[
        {...qq,songname:title,interval:256,albumname:'依然范特西',songmid:'studio'},
        {...qq,albumname:'中国新歌声 第7期',interval:230,songmid:'other'},
        {...qq,singer:singer.slice(0,1),songmid:'solo'},qq]}}});
    }
    if(u.pathname==='/api/cloudsearch/pc'){
      queries.push(new URLSearchParams(options.body).get('s'));
      return encode({code:200,result:{songs:[
        {...ne,id:421563798,name:title,al:{name:'K情歌10'},dt:256373,publishTime:1361462400007},
        {...ne,id:2006730691,name:title,al:{name:'闪亮2006 Hit FM年度百首单曲票选'},dt:256373,publishTime:1167408000000},
        {...ne,id:185880,name:title,al:{name:'依然范特西'},dt:254373,publishTime:1157385600007},ne]}});
    }
    if(u.pathname==='/api/song/lyric'){
      selected.push(Number(u.searchParams.get('id')));
      return encode({code:200,lrc:{lyric:mock}});
    }
    if(u.pathname.includes('/lyric/')){
      selected.push(u.searchParams.get('songmid'));
      return encode({code:0,lyric:mock});
    }
    return {status:404,body:'{}'};
  }
  return {selected,queries,sourceReply};
}
const config={...surgeDefaults,TRANSLATION_ENABLED:false,FETCH_ARTWORK_COLOR:false,LOOKUP_LOG:true};
function execute(script,system,store,input) {
  const outputs=[],logs=[];
  script.runInNewContext({$environment:{system},$argument:surgeArgument(config),$done:o=>outputs.push(o),
    console:{log:s=>logs.push(s)},$persistentStore:{read:k=>store.get(k),write:(v,k)=>store.set(k,v)},...input});
  assert.equal(outputs.length,1);
  return {...outputs[0],logs};
}
function metadata(system,names=english) {
  const store=new Map(),gid=base62Hex(id);
  const bytes=Buffer.from(JSON.stringify({name:title,gid,duration,album:{name:album},artist:names.map(name=>({name})),has_lyrics:false}));
  const result=execute(entry,system,store,{$request:{method:'GET',url:host+'metadata/4/track/'+gid,headers:{}},
    $response:{status:200,headers:{'Content-Type':'application/json'},body:bytes}});
  assert.equal(JSON.parse(Buffer.from(result.body)).has_lyrics,true);
  return store;
}
function lookup(system,store,options={},extra={}) {
  const catalog=search(options);
  const run=nativeTranslation('Surge',{stage,track:id,status:404,systemLanguage:'en-GB',surgeSystem:system,requestUrl:url,
    body:Buffer.alloc(0),format:'protobuf',store,env:config,sourceReply:catalog.sourceReply,
    requestHeaders:{'Accept-Language':'en-GB',Authorization:'PRIVATE',Cookie:'PRIVATE'},...extra});
  return {catalog,run};
}
for(const system of ['iOS','macOS']){
  test(system+' exact en-GB request is covered and keeps the Spotify language and URL',()=>{
    const platform=system==='iOS'?'IOS':'MACOS';
    const hits=createSurgeModule().split('\n').filter(line=>line.includes('pattern=') &&
      (!line.endsWith('-ONLY') || line.endsWith('#!'+platform+'-ONLY')) && new RegExp(line.match(/pattern=([^,]+)/)[1]).test(url));
    assert.equal(hits.length,2);
    assert.match(hits[0],/type=http-request/); assert.match(hits[1],/type=http-response/);
    const result=execute(request,system,new Map(),{$request:{url,method:'GET',headers:{'Accept-Language':'en-GB',Accept:'*/*'}}});
    assert.equal(result.headers['Accept-Language'],'en-GB');
    assert.equal(result.url,undefined);
    assert.equal(result.headers.Accept,'application/x-protobuf');
    assert.deepEqual(result.logs,['[SpotifyLyrics] 歌词正文请求']);
  });
  test(system+' single-song diagnostics do not change the lookup or pass the configured ID to a catalog',async()=>{
    const other='3xq7azfdQ3ESaxBDnioxmS';
    for (const focus of [id,other]) {
      const store=metadata(system);
      store.delete('SpotifyLyrics.stage.t');
      const {catalog,run}=lookup(system,store,{}, {env:{...config,LOOKUP_TRACK:focus}});
      const result=await run;
      assert.equal(result.result.status,200);
      assert.deepEqual(catalog.selected,[qqId]);
      assert.equal(store.has('SpotifyLyrics.stage.l'),focus===id);
      assert.equal(result.logs.some(line=>line.includes('[SpotifyLyrics]')),focus===id);
      assert.doesNotMatch(JSON.stringify([result.calls,result.logs,store.get('SpotifyLyrics.stage.l')]),new RegExp(other));
    }
  });
  for(const mode of ['warm','QQ unavailable','cold'])test(system+' concert without a live title, '+mode,async()=>{
    const store=mode==='cold'?new Map():metadata(system,mode==='warm'?english:local);
    const {catalog,run}=lookup(system,store,{qqUnavailable:mode==='QQ unavailable'});
    const result=await run;
    assert.equal(result.result.status,200,JSON.stringify(result.logs));
    assert.deepEqual(catalog.selected,[mode==='warm'?qqId:neId]);
    assert.ok(catalog.queries.every(query=>query==='千里之外 周杰伦 费玉清'));
    assert.deepEqual(parseDocument(result.bytes,'application/x-protobuf').words,['测试用例甲','测试用例乙']);
    assert.doesNotMatch(JSON.stringify([result.calls,...result.logs,...store]),/PRIVATE/);
    assert.doesNotMatch(JSON.stringify(result.logs),/千里之外|周杰伦|76fA8s|http[s]:/);
    assert.ok(result.calls.length<=4);
    if(mode!=='cold')assert.equal(result.calls.some(c=>c.url.startsWith('https://open.spotify.com/embed/')),false);
    assert.match(store.get('SpotifyLyrics.stage.l'),/\|f\|404$/);
    const cached=await lookup(system,store).run;
    assert.equal(cached.calls.length,0);
    assert.deepEqual(cached.bytes,result.bytes);
  });
  test(system+' uses a verified complete credit offline even when the locale service is unavailable and QQ fails',async()=>{
    for(const alias of ['Fei Yu-ching','Yu-Ching Fei']) {
      const {catalog,run}=lookup(system,metadata(system,['Jay Chou',alias]),{qqUnavailable:true});
      const result=await run;
      assert.deepEqual(catalog.queries,['千里之外 周杰伦 费玉清','千里之外 周杰伦 费玉清']);
      assert.equal(result.calls.some(c=>c.url.startsWith('https://open.spotify.com/embed/')),false);
      assert.deepEqual(catalog.selected,[neId]);
      assert.equal(result.result.status,200);
    }
  });
}

const target={title,artists:local,album,duration:duration/1000};
for(const system of ['iOS','macOS'])test(system+' old albumless catalog entries refresh the release day once, bypassing old misses',async()=>{
  const key='VerseLyrics.v1.cache',catalogKey='catalog:zh-CN:'+id,old={...target,id,album:''};
  const expires=Date.now()+60000;
  const store=new Map([[key,JSON.stringify({entries:[
    {key:'meta:'+id,value:old,expires},{key:catalogKey,value:old,expires},
    {key:'lyrics:auto:'+id,value:{missing:true,sourceRevision:15},expires},
    {key:'source-miss:v1:netease:'+id,value:{revision:15},expires}
  ],cooldowns:{}})]]);
  const {catalog,run}=lookup(system,store);
  const first=await run;
  assert.equal(first.result.status,200,JSON.stringify(first.logs));
  assert.equal(first.calls.filter(c=>c.url.startsWith('https://open.spotify.com/embed/')).length,1);
  assert.deepEqual(catalog.selected,[neId]);
  assert.equal(JSON.parse(store.get(key)).entries.find(e=>e.key===catalogKey).value.releaseDay,Date.parse('2008-01-31')/86400000);
  assert.equal((await lookup(system,store).run).calls.length,0);
});
const cold={...target,album:'',releaseDay:Date.parse('2008-01-31')/86400000};
const candidate={title:ne.name,artists:simple,album:ne.al.name,duration:duration/1000,durationMs:duration,publishedMs};
const choose=(meta,rows)=>sourceCandidates(meta,rows,row=>row);
test('live suffix never authorizes a different show, arrangement, recording or roster',()=>{
  assert.deepEqual(choose(target,[candidate]),[candidate]);
  for(const patch of [{album:'2008世界巡回演唱会'},{album:'2007世界巡回演唱会 上海站'},
    {album:'依然范特西'},{album:''},{album:'2007世界巡回演唱会 Remix'},{artists:['周杰伦']},
    {artists:['周杰伦','另一位歌手']},{title:title+' (Live Remix)'},{title:title+' (Live in Taipei)'},
    {title:title+' (Acoustic) (Live)'},{title:title+' (翻唱)'},{duration:259}]){
    assert.deepEqual(choose(target,[{...candidate,...patch}]),[],JSON.stringify(patch));
  }
  assert.deepEqual(choose({...target,album:'依然范特西'},[candidate]),[]);
  assert.deepEqual(choose({...target,artists:['Jay Chou','Fei']},[candidate]),[]);
  assert.deepEqual(choose({...target,artists:['Jay Chou','Yu-ching']},[candidate]),[]);
  assert.deepEqual(choose({...target,album:'Live'},[{...candidate,album:'Live'}]),[]);
  assert.deepEqual(choose(target,[candidate,{...candidate,id:2}]),[]);
});
test('cold concert proof requires exact non-rounded milliseconds and independent release evidence',()=>{
  assert.deepEqual(choose(cold,[candidate]),[candidate]);
  for(const patch of [{durationMs:257000},{durationMs:duration-1},{durationMs:undefined},
    {publishedMs:undefined},{publishedMs:publishedMs-86400000*4},{album:'周杰伦2011世界巡回演唱会'},
    {album:'周杰伦世界巡回演唱会'},{album:'2007年度作品'},{album:'2007世界巡回演唱会 倾情翻唱'},
    {artists:['周杰伦']},{title:title+' (Live 2007)'}])
    assert.deepEqual(choose(cold,[{...candidate,...patch}]),[],JSON.stringify(patch));
  assert.deepEqual(choose({...cold,releaseDay:undefined},[candidate]),[]);
  const other={...candidate,title,album:'录音室版'};
  assert.deepEqual(choose(cold,[other,candidate]),[]);
  // QQ exposes rounded seconds only. A plausible live candidate must not
  // accidentally qualify the studio recording by being filtered out first.
  const rounded={...candidate,duration:257,durationMs:undefined,publishedMs:undefined};
  const standard={...other,duration:257,durationMs:undefined,publishedMs:undefined};
  for(const meta of [cold,{...cold,releaseDay:undefined}]) {
    assert.deepEqual(choose(meta,[standard,rounded]),[]);
    assert.deepEqual(choose(meta,[rounded,standard]),[]);
    assert.deepEqual(choose(meta,[standard,{...rounded,artists:['不同歌手']}]),[standard]);
  }
  assert.deepEqual(choose(cold,[candidate,{...candidate,album:'另一场2007年演唱会'}]),[]);
});
for(const [label,lt,version] of [['English','A Test Song',' (Live)'],['Korean','가상 제목',' (라이브)'],
  ['Japanese','試験用タイトル','（ライブ）'],['Traditional Chinese','測試名稱','（現場版）']]){
  test(label+' concert rule is independent of track and artist identity',()=>{
    const meta={title:lt,artists:['Fixture Artist'],album:'Fixture Artist World Tour 2021',duration:184.531};
    const item={title:lt+version,artists:['Fixture Artist'],album:'World Tour 2021',duration:184};
    assert.deepEqual(choose(meta,[item]),[item]);
    assert.deepEqual(choose(meta,[{...item,album:'World Tour 2022'}]),[]);
  });
}
test('invalid or missing embed dates never justify a concert solely on duration',async()=>{
  for(const date of ['2008-02-31T00:00:00Z','2008','',null]){
    const {catalog,run}=lookup('iOS',new Map(),{date},{env:{...config,FALLBACK_PROVIDER:'netease'}});
    const result=await run;
    assert.equal(result.result.status,undefined);
    assert.deepEqual(catalog.selected,[]);
  }
});

for (const system of ['iOS','macOS']) {
  test(system+' empty native containers allow a verified fallback but never replace an access notice',async()=>{
    for (const [status,body,format] of [[200,'{"lyrics":{}}','json'],[200,'{"lyrics":{"lines":null}}','json'],
      [200,'{"lyrics":{"lines":[]}}','json'],[200,Buffer.from([10,0]),'protobuf'],
      [404,'not found','json'],[404,'{"error":{"status":404}}','json']]) {
      const {catalog,run}=lookup(system,metadata(system),{},{status,format,body:Buffer.from(body)});
      const result=await run;
      assert.equal(result.result.status,200,JSON.stringify({status,format,body,logs:result.logs}));
      assert.deepEqual(catalog.selected,[qqId]);
      assert.deepEqual(parseDocument(result.bytes,result.result.headers['Content-Type']).words,['测试用例甲','测试用例乙']);
    }
    for(const [status,text,format='json'] of [
      [200,'{"lyrics":{"lines":[],"show_upsell":true}}'],[200,'{"lyrics":{"lines":[]},"showUpsell":true}'],
      [200,'{"lyrics":{"lines":[]},"contentAccessStatus":{}}'],[200,'{"lyrics":{"unknown":1}}'],
      [200,'{"lyrics":null,"error":{"status":403}}'],[200,'{"lyrics":{"lines":"broken"}}'],
      [200,Buffer.from([10,4,104,1,104,0]),'protobuf'],[200,Buffer.from([10,255]),'protobuf'],
      [404,'  {"error":{"status":403}}'],[404,'{"lyrics":{"show_upsell":true}}'],
      [401,''],[403,''],[429,''],[204,''],[304,''],[502,'']]){
      const result=await lookup(system,metadata(system),{},{status,format,body:Buffer.from(text)}).run;
      assert.equal(result.calls.length,0,status+' '+text);
      assert.equal(result.result.status,undefined);
      assert.equal(result.result.body,undefined);
      assert.match(result.store.get('SpotifyLyrics.stage.l'),new RegExp('\\|r\\|'+status+'$'));
    }
  });
  test(system+' failed 404 fallback is never reported as updated merely because a body was returned',async()=>{
    const {run}=lookup(system,new Map(),{},{env:{...config,NETWORK_MODE:'cache-only'}});
    const r=await run;
    assert.equal(r.result.status,undefined);
    assert.equal(r.calls.length,0);
    assert.match(r.store.get('SpotifyLyrics.stage.l'),/\|r\|404$/);
  });
}
test('octet-stream JSON preserves official lyric words',()=>{
  const input=Buffer.from('{"lyrics":{"lines":[{"words":"自编原文"}]}}');
  assert.deepEqual(parseDocument(input,'application/octet-stream').words,['自编原文']);
});

// Anonymous cross-track credits use the artist URI, even if a later track is
// a different duet and Spotify lists the artists in the opposite order.
const cacheKey='VerseLyrics.v1.cache',artistKey='catalog-artists:v1:zh-CN';
const sampleId=i=>String(i).padStart(22,'0');
const pair=[sampleId(7),sampleId(8)],englishPair=['Nova Birch','Robin Linden'],chinesePair=['葉南','林月'];
const fixtureAlbum='樣本集',fixtureName='灰藍天',ms=172520;
function remember(system,store,index,ids=pair,format='json'){
  const track=sampleId(index),gid=base62Hex(track);
  const artist=englishPair.map((name,i)=>({name,gid:ids[i]&&base62Hex(ids[i])}));
  let route='metadata/4/track/'+gid,method='GET',type='application/json';
  let body=Buffer.from(JSON.stringify({name:fixtureName,gid,duration:ms,album:{name:fixtureAlbum},artist,has_lyrics:false}));
  if(format!=='json') {
    type='application/x-protobuf';
    body=wire([d(1,Buffer.from(gid,'hex')),s(2,fixtureName),d(3,s(2,fixtureAlbum)),
      ...artist.map(a=>d(4,wire([...(a.gid?[d(1,Buffer.from(a.gid,'hex'))]:[]),s(2,a.name)]))),n(7,ms*2)]);
    if(format==='batch'){
      route='extended-metadata/v0/extended-metadata';method='POST';
      body=d(2,wire([n(2,10),d(3,wire([s(2,'spotify:track:'+track),d(3,wire([s(1,'type.googleapis.com/spotify.metadata.Track'),d(2,body)]))]))]));
    }
  }
  const result=execute(entry,system,store,{$request:{method,url:host+route,headers:{}},$response:{status:200,headers:{'Content-Type':type},body}});
  assert.ok(result.body?.byteLength);
  const row=JSON.parse(store.get(cacheKey)).entries.find(e=>e.key==='meta:'+track).value;
  assert.deepEqual(row.artists,englishPair);
  return row;
}
async function findPair(system,store,index,available=true,ids=pair,names=chinesePair){
  const track=sampleId(index),queries=[];
  const result=await nativeTranslation('Surge',{stage,track,status:404,format:'protobuf',store,systemLanguage:'en-GB',surgeSystem:system,
    env:{...config,FALLBACK_PROVIDER:'qq'},body:Buffer.alloc(0),
    sourceReply:target=>{
      const u=new URL(target);
      if(u.hostname==='open.spotify.com'){
        if(!available)return {status:503,body:''};
        const artists=names.map((name,i)=>({name,uri:'spotify:artist:'+ids[i]})).reverse();
        const entity={id:track,uri:'spotify:track:'+track,type:'track',duration:ms,title:fixtureName,artists};
        return {body:'<script id="__NEXT_DATA__">'+JSON.stringify({props:{pageProps:{state:{data:{entity}}}}})+'</script>'};
      }
      if(u.pathname.includes('/soso/')){
        queries.push(u.searchParams.get('w'));
        const song={songmid:'Synthetic',songname:fixtureName,albumname:fixtureAlbum,interval:173,singer:names.map((name,i)=>({name,id:i+1}))};
        return encode({code:0,data:{song:{list:[song]}}});
      }
      if(u.pathname.includes('/lyric/'))return encode({code:0,lyric:mock});
      return {status:404,body:''};
    }});
  assert.doesNotMatch(JSON.stringify(result.logs),/Nova|Robin|葉南|林月|spotify:|[0-9a-f]{32}/);
  return {...result,queries,embeds:result.calls.filter(c=>c.url.startsWith('https://open.spotify.com/')).length};
}
for(const system of ['iOS','macOS']){
  for(const format of ['json','protobuf','batch'])test(system+' '+format+' reuses public artist IDs across tracks without changing displayed names',async()=>{
    const store=new Map();
    assert.deepEqual(remember(system,store,101,pair,format).artistGids,pair.map(base62Hex));
    const first=await findPair(system,store,101);
    assert.equal(first.result.status,200,JSON.stringify(first.logs));
    assert.equal(first.embeds,1);
    assert.deepEqual(first.queries,['灰蓝天 林月 叶南']);
    assert.deepEqual(remember(system,store,102,pair,format).artistGids,pair.map(base62Hex));
    const next=await findPair(system,store,102,false);
    assert.equal(next.embeds,0,JSON.stringify(next.logs));
    assert.deepEqual(next.queries,['灰蓝天 叶南 林月']);
    assert.equal(next.result.status,200);
    assert.equal(next.calls.length,2);
  });
  test(system+' expired, conflicting and missing artist IDs never identify another performer with the same name',async()=>{
    const store=new Map();
    remember(system,store,101);
    assert.equal((await findPair(system,store,101)).result.status,200);
    for(const ids of [[pair[0],sampleId(12)],[pair[0],null],[pair[0],pair[0]],[pair[0],sampleId(0)]]) {
      const copy=new Map(store);
      remember(system,copy,102,ids);
      const output=await findPair(system,copy,102,false);
      assert.equal(output.result.status,undefined);
      assert.ok(output.embeds>0);
      assert.ok(output.queries.every(q=>!q.includes('叶南')&&!q.includes('林月')));
    }
    const data=JSON.parse(store.get(cacheKey));
    data.entries.find(e=>e.key===artistKey).value[0][2]=Date.now()-1;
    delete data.sizes;
    store.set(cacheKey,JSON.stringify(data));
    remember(system,store,103);
    assert.equal((await findPair(system,store,103,false)).result.status,undefined);
    const fresh=new Map();
    remember(system,fresh,104);
    const wrong=await findPair(system,fresh,104,true,[pair[0],sampleId(12)]);
    assert.equal(wrong.result.status,undefined);
    assert.equal(JSON.parse(fresh.get(cacheKey)).entries.some(e=>e.key===artistKey),false);
  });
}
test('the public credit table remains within 16 rows in the existing compact cache',async()=>{
  const store=new Map();
  for(let i=0;i<10;i++){
    const ids=[sampleId(i*2+1),sampleId(i*2+2)];
    remember('iOS',store,200+i,ids);
    assert.equal((await findPair('iOS',store,200+i,true,ids)).result.status,200);
  }
  const credits=JSON.parse(store.get(cacheKey)).entries.filter(e=>e.key===artistKey);
  assert.equal(credits.length,1);
  assert.equal(credits[0].value.length,16);
  assert.ok(store.get(cacheKey).length<=32000);
});
