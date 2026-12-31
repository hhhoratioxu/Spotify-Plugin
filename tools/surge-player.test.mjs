import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createSurgeModule,surgeDefaults,surgeVersion} from './surge-module.mjs';
import {dataField as d,stringField as s,join as wire,fields} from '../src/spotify-lyrics.js';

// Use the actual generated rule, arguments, platform and script path together.
// A direct invocation alone would miss a response skipped by Surge's max-size.
const moduleText=createSurgeModule();
const sources=new Map();
const id='3xq7azfdQ3ESaxBDnioxmS',uri='spotify:track:'+id;
const host='https://gue1-spclient.spotify.com:443/';
const page='context-resolve/v1/spotify%3Aalbum%3A'+'0'.repeat(22)+'?auth=PRIVATE';
const autoplay='context-resolve/v1/autoplay?test=PRIVATE';
const state='connect-state/v1/devices/abcdefghijklmnop';
const card='scrollsita/v1/scroll/'+uri;
const lyrics='color-lyrics/v2/track/'+id;
const track={uri,metadata:{has_lyrics:'false',artist_name:'PRIVATE'}};
const context={uri:'spotify:album:'+'0'.repeat(22),pages:[{tracks:[track]}]};
const json='application/json', pb='application/x-protobuf';
const stageKey='SpotifyLyrics.stage.';
function sized(document,size) {
  const empty=JSON.stringify({...document,padding:''});
  return Buffer.from(JSON.stringify({...document,padding:'x'.repeat(size-Buffer.byteLength(empty))}));
}
function hostFor(system='iOS',options={}) {
  const store=new Map(),logs=[],calls=[];
  const platform=system==='iOS'?'IOS':'MACOS';
  const raw=moduleText.replace(/\{\{\{([A-Z_]+)\}\}\}/g,(_,key)=>options[key]??surgeDefaults[key]);
  const rules=raw.split('\n').filter(line=>line.startsWith('SpotifyLyrics-')).flatMap(line=>{
    const marker=/ #!(IOS|MACOS)-ONLY$/.exec(line);
    if(marker && marker[1]!==platform)return [];
    const name=line.split(' = ')[0];
    const props=Object.fromEntries(line.slice(name.length+3,marker?.index).split(',').map(p=>{
      const i=p.indexOf('=');
      return [p.slice(0,i),p.slice(i+1)];
    }));
    return [{name,...props}];
  });
  const globals={
    $environment:{system,language:'en-GB'},
    console:{log:line=>logs.push(String(line))},
    $persistentStore:{read:key=>store.get(key),write:(value,key)=>value===null?store.delete(key):store.set(key,value)},
    $httpAPI:(method,path,body,cb)=>{calls.push([method,path,body]);cb({enabled:true});}
  };
  function run(path,phase,opts={}) {
    const url=host+path;
    const hits=rules.filter(r=>r.type===phase && (!r.pattern || new RegExp(r.pattern).test(url)));
    assert.equal(hits.length,1,phase+' '+path);
    const [rule]=hits;
    const file=rule['script-path'].split('/').at(-1);
    if(!sources.has(file))sources.set(file,new vm.Script(readFileSync(new URL('../build/current-runtime/runtime/Surge/script/'+file,import.meta.url),'utf8')));
    const output=[],ctx={...globals,$script:{name:rule.name},$argument:JSON.parse(rule.argument),$done:value=>output.push(value)};
    if(phase==='generic')ctx.$input={purpose:'panel',position:'policy-selection',panelName:'SpotifyLyrics'};
    else {
      const method=opts.method??(path===autoplay?'POST':path===state?'PUT':'GET');
      ctx.$request={url,method,headers:{Authorization:'PRIVATE','Accept-Language':'en-GB','If-None-Match':'PRIVATE',...opts.headers}};
      if(phase==='http-response'){
        const body=opts.body??Buffer.from(JSON.stringify(context));
        if(!opts.force && body.length>Number(rule['max-size']))return {skipped:true};
        ctx.$response={status:opts.status??200,body,headers:{'Content-Type':opts.type??json,...opts.responseHeaders}};
      }else assert.equal(rule['requires-body'],undefined);
    }
    const before=calls.length;
    sources.get(file).runInNewContext({...ctx,...opts.extra},{timeout:1500});
    assert.equal(calls.length-before,phase==='generic'?opts.expectedCalls??2:0);
    assert.equal(output.length,1,'must finish once');
    return output[0];
  }
  return {store,logs,calls,rules,run,
    request:(path,opts)=>run(path,'http-request',opts),
    response:(path,opts)=>run(path,'http-response',opts),
    panel:(extra={},expectedCalls)=>run('','generic',{expectedCalls,extra:{setTimeout,clearTimeout,...extra}})};
}

for (const system of ['iOS','macOS']) {
  for (const [label,path] of [['playlist',page],['autoplay',autoplay]]) test(system+' '+label+' replays a large context without changing a request',()=>{
    const h=hostFor(system,{LOOKUP_LOG:'true'}),max=system==='iOS'?98304:131072;
    for(const size of [32001,48000,max]){
      const input=sized(context,size);
      assert.equal(input.length,size);
      assert.deepEqual(Object.keys(h.request(path)),[]);
      assert.match(h.panel().content,/列表 仅见请求/);
      const out=h.response(path,{body:input,responseHeaders:{'Content-Encoding':'gzip','Content-Length':'4096'}});
      assert.deepEqual(Buffer.from(out.body),Buffer.from(input.toString().replace('"has_lyrics":"false"','"has_lyrics":"true"')));
      assert.equal(out.headers['Content-Encoding'],undefined);
      assert.equal(out.headers['Cache-Control'],'no-store');
      assert.match(h.panel().content,/列表 200 已更新/);
    }
    h.request(path);
    const large=sized(context,max+1);
    assert.equal(h.response(path,{body:large}).skipped,true);
    assert.match(h.panel().content,/仅见请求/);
    assert.equal(h.response(path,{force:true,body:large}).body,undefined,'independent runtime bound');
    assert.doesNotMatch(JSON.stringify([...h.logs,...h.store]),/PRIVATE|3xq7azfd|https:|en-GB|spotify:|auth=/i);
  });
  for(const [k,prev,next] of [['playerState','prevTracks','nextTracks'],['player_state','prev_tracks','next_tracks']])
    test(system+' '+k+' handles the current, previous and next tracks, including untyped JSON',()=>{
      const h=hostFor(system,{LOOKUP_LOG:'true'});
      assert.deepEqual(Object.keys(h.request(state)),[]);
      for(const type of [json,'','application/octet-stream']){
        const document={[k]:{track,[next]:[{uri}], [prev]:[{uri,metadata:{has_lyrics:false}},{uri:'spotify:episode:'+id}]}};
        const out=h.response(state,{body:Buffer.from('  '+JSON.stringify(document)),type});
        const result=JSON.parse(Buffer.from(out.body))[k];
        assert.equal(result.track.metadata.has_lyrics,'true');
        assert.equal(result[next][0].metadata.has_lyrics,'true');
        assert.equal(result[prev][0].metadata.has_lyrics,true);
        assert.deepEqual(result[prev][1],document[k][prev][1]);
        assert.match(h.panel().content,/播放状态 200 已更新/);
      }
    });
  test(system+' only an exact, supported and unrestricted playback response may change',()=>{
    const h=hostFor(system);
    for(const status of [204,304,400,401,403,404,429,500])assert.equal(h.response(page,{status}).body,undefined);
    for(const obj of [{...context,error:{}},{...context,contentAccessStatus:'restricted'}, {...context,uri:'invalid'},
      {...context,pages:[{tracks:[{...track,restrictions:['blocked']}]}]}, {...context,pages:[{tracks:[{...track,uri:'spotify:episode:'+id}]}]}])
      assert.equal(h.response(page,{body:Buffer.from(JSON.stringify(obj))}).body,undefined);
    for(const obj of [{playerState:{track},player_state:{}},{player_state:{track,prev_tracks:[],prevTracks:[]}},
      {playerState:{track,nextTracks:[],next_tracks:[]}}])
      assert.equal(h.response(state,{body:Buffer.from(JSON.stringify(obj))}).body,undefined);
    for(const opts of [{method:'GET'},{method:'PUT'},{type:'text/html'},{type:pb},{headers:{'x-verselyrics-internal':'1'}},
      {responseHeaders:{'x-verselyrics':'3.2.2'}},{body:Buffer.from('{"pages":[')}])
      assert.equal(h.response(autoplay,opts).body,undefined);
    for (const option of [{DISCOVER_MISSING:'false'},{FALLBACK_PROVIDER:'off'}])
      assert.equal(hostFor(system,option).response(autoplay).body,undefined);
    for (const path of ['context-resolve/v2/autoplay','context-resolve/v1/autoplay/more','audio/track/'+id,'context-resolve/v1/autoplayX'])
      assert.equal(h.rules.some(r=>r.pattern && new RegExp(r.pattern).test(host+path)),false);
    assert.equal(h.store.size,0);
    assert.deepEqual(h.logs,[]);
  });
  test(system+' bounded protobuf playlist preserves unknown fields and skips non-tracks',()=>{
    const h=hostFor(system),other=d(4,s(1,'spotify:episode:'+id)),opaque=d(76,new Uint8Array(49000));
    const data=wire([s(1,uri),d(5,wire([d(4,s(1,uri)),other])),opaque]);
    const root=fields(h.response(page,{body:data,type:pb}).body);
    const rows=fields(root[1].payload);
    assert.ok(Buffer.from(root[2].raw).equals(opaque));
    assert.ok(Buffer.from(rows[1].raw).equals(other));
    const flag=fields(fields(rows[0].payload)[1].payload).map(x=>Buffer.from(x.payload).toString());
    assert.deepEqual(flag,['has_lyrics','true']);
  });
}

test('manual panel works before Spotify opens and asks only two local feature questions',()=>{
  const h=hostFor();
  assert.match(moduleText,/\[Panel\]\nSpotifyLyrics = .+script-name=SpotifyLyrics-Status\n/);
  assert.doesNotMatch(moduleText,/update-interval=/);
  const generic=h.rules.filter(r=>r.type==='generic');
  assert.equal(generic.length,1);
  assert.equal(generic[0].name,'SpotifyLyrics-Status');
  assert.equal(generic[0]['script-path'],h.rules.find(r=>r.type==='http-request')['script-path']);
  const before=h.panel();
  assert.equal(before.title,'SpotifyLyrics · '+surgeVersion);
  assert.match(before.content,/脚本 开 · HTTPS 解密 开 · 日志 关/);
  assert.deepEqual(JSON.parse(JSON.stringify(h.calls)),[['GET','/v1/features/mitm',{}],['GET','/v1/features/scripting',{}]]);
  assert.equal(h.store.size,0);
  assert.deepEqual(h.logs,[]);
  const off=h.panel({$httpAPI:(_m,p,_b,cb)=>cb({enabled:!p.endsWith('/mitm'),private:'PRIVATE'})},0);
  assert.match(off.content,/HTTPS 解密 关/);
  assert.equal(off.style,'alert');
  assert.match(h.panel({$httpAPI:undefined},0).content,/脚本 未知/);
  assert.match(h.panel({$httpAPI:()=>{throw Error('PRIVATE');}},0).content,/HTTPS 解密 未知/);
  assert.match(hostFor('iOS',{FALLBACK_PROVIDER:'off'}).panel().content,/发现已关闭/);
  assert.match(hostFor('iOS',{FALLBACK_PROVIDER:'invalid'}).panel().content,/模块参数无效/);
  assert.match(hostFor('iOS',{NETWORK_MODE:'cache-only'}).panel().content,/仅缓存模式/);
});

test('a hanging local API cannot hang the panel or complete twice',()=>{
  const h=hostFor('iOS',{LOOKUP_LOG:true});
  const responses=[];
  const result=h.panel({$httpAPI:(_m,_p,_b,cb)=>responses.push(cb),
    setTimeout:(callback,ms)=>{assert.ok(ms<=1000); callback();},clearTimeout:()=>{}},0);
  assert.match(result.content,/未见匹配请求/);
  assert.match(result.content,/脚本 未知/);
  for(const cb of responses)cb({enabled:true});
  assert.equal(h.logs.length,1);
});

for(const system of ['iOS','macOS']) {
  test(system+' only the chosen song contributes card and lyric events, including concurrent preloads',()=>{
    const h=hostFor(system,{LOOKUP_LOG:'true',LOOKUP_TRACK:id});
    const other='76fA8sJqN2JGonoyv474Uj';
    const unrelated=lyrics.replace(id,other)+'?clientLanguage=en-GB&target='+id;
    h.request(unrelated);
    h.response(unrelated,{status:403});
    h.request(page);
    h.request(card.replace(id,other));
    assert.equal(h.store.size,0);
    assert.deepEqual(h.logs,[]);
    assert.match(h.panel().content,/未见指定歌曲/);
    h.request(card.replaceAll(':','%3A'));
    const patched=h.response(card,{body:Buffer.from('{"structure":{"sections":[]}}')});
    assert.equal(JSON.parse(Buffer.from(patched.body)).structure.sections[0].lyrics.entityUri,uri);
    h.request(lyrics+'?clientLanguage=en-GB');
    h.response(lyrics,{status:403});
    h.request(unrelated);
    h.response(unrelated,{status:401});
    const filtered=h.panel();
    assert.match(filtered.content,/仅指定歌曲/);
    assert.match(filtered.content,/卡片 200 已补入口 · 歌词 403 保留/);
    assert.doesNotMatch(filtered.content,/401|含预加载/);
    assert.doesNotMatch(JSON.stringify([filtered,h.logs,...h.store]),new RegExp(id+'|'+other+'|PRIVATE|clientLanguage'));
    // A changed module parameter must not display another song's old state.
    assert.match(h.panel({$argument:{LOOKUP_LOG:true,LOOKUP_TRACK:other}}).content,/未见指定歌曲/);
    assert.equal(h.store.size,0);
    h.request(lyrics);
    assert.match(h.panel({$argument:'LOOKUP_LOG=true&LOOKUP_TRACK=all'}).content,/未见匹配请求/);
    assert.equal(h.store.size,0);
  });
  test(system+' invalid or disabled single-track filter never stops the card hook',()=>{
    for(const value of ['all?invalid','%','https://open.spotify.com/track/'+id,id.slice(1)]) {
      const h=hostFor(system,{LOOKUP_LOG:true,LOOKUP_TRACK:value});
      assert.ok(h.response(card,{body:Buffer.from('{"structure":{"sections":[]}}')}).body);
      assert.equal(h.store.size,0);
      assert.match(h.panel().content,/22 位曲目 ID/);
      assert.doesNotMatch(h.logs.join(' '),/PRIVATE|https:|3xq7a/);
    }
    const h=hostFor(system,{LOOKUP_LOG:false,LOOKUP_TRACK:id});
    h.request(lyrics);
    assert.equal(h.store.size,0);
    assert.equal(h.logs.length,0);
  });
  test(system+' panel follows the request, card and lyric hooks when the console is silent',()=>{
    const h=hostFor(system,{LOOKUP_LOG:'true'});
    const extra={console:{log(){throw Error('console unavailable');}}};
    assert.match(h.panel(extra).content,/未见匹配请求/);
    h.request(card,{extra});
    assert.match(h.panel(extra).content,/卡片 仅见请求/);
    const patched=h.response(card,{body:Buffer.from('{"structure":{"sections":[]}}'),extra});
    assert.equal(JSON.parse(Buffer.from(patched.body)).structure.sections[0].lyrics.entityUri,uri);
    assert.match(h.panel(extra).content,/卡片 200 已补入口 · 未见歌词/);
    h.response(card,{body:patched.body,extra});
    assert.match(h.panel(extra).content,/卡片 200 已有入口/);
    h.request(lyrics,{extra});
    assert.match(h.panel(extra).content,/歌词 仅见请求/);
    assert.deepEqual(Object.keys(h.response(lyrics,{status:403,extra})),[]);
    assert.match(h.panel(extra).content,/歌词 403 保留/);
    assert.equal(h.store.size,2);
    assert.deepEqual(h.logs,[]);
  });
  test(system+' diagnostic slots have a fixed budget, reject unknown data and hide stale events',()=>{
    const h=hostFor(system,{LOOKUP_LOG:'true'});
    for(let i=0;i<40;i++){
      h.request(i%2?state:autoplay);
      h.response(card,{status:403});
    }
    assert.equal(h.store.size,3);
    for(const [key,value] of h.store){
      assert.ok(key.startsWith(stageKey));
      assert.ok(Buffer.byteLength(value)<=64);
    }
    h.store.set(stageKey+'l',surgeVersion+'|'+Date.now()+'|PRIVATE|200');
    h.store.set(stageKey+'t','PRIVATE'.repeat(50));
    h.store.set(stageKey+'c',surgeVersion+'|'+(Date.now()-181000)+'|i|200');
    h.store.set(stageKey+'p','old|'+Date.now()+'|k|200');
    h.store.set(stageKey+'b',surgeVersion+'|'+(Date.now()+3600000)+'|k|200');
    h.store.set('VerseLyrics.v1.cache','PRIVATE');
    const info=h.panel();
    assert.doesNotMatch(JSON.stringify([info,...h.logs]),/PRIVATE|https|3xq7az|en-GB|abcdefghijklmnop/);
    assert.match(info.content,/未见卡片 · 未见歌词/);
    assert.equal(h.store.size,2);
    h.panel({$argument:'LOOKUP_LOG=false'});
    assert.deepEqual([...h.store],[['VerseLyrics.v1.cache','PRIVATE']]);
  });
  test(system+' storage faults, missing logging and unusual argument presentation are safe',()=>{
    const h=hostFor(system);
    for(const input of ['TRUE','1','yes','ON',' true ','"LOOKUP_LOG=true"',{LOOKUP_LOG:true}]) {
      const raw=typeof input==='object'||input.startsWith('"')?input:'LOOKUP_LOG='+input;
      assert.equal(h.request(page,{extra:{$argument:raw}}).headers,undefined);
      assert.match(h.panel({$argument:raw}).content,/日志 开/);
    }
    const extra={$argument:'LOOKUP_LOG=true',$persistentStore:{read(){throw Error('PRIVATE');},write(){throw Error('PRIVATE');}}};
    assert.ok(h.response(page,{extra}).body);
    assert.match(h.panel(extra).content,/无法读取本地状态/);
    assert.doesNotMatch(JSON.stringify(h.logs),/PRIVATE/);
    const quiet=hostFor(system);
    for (const path of [state,page,autoplay,card,lyrics])quiet.request(path,{extra:{$argument:'LOOKUP_LOG=anything'}});
    assert.equal(quiet.store.size,0);
    assert.deepEqual(quiet.logs,[]);
  });
}
