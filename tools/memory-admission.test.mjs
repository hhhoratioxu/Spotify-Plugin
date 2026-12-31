import test from 'node:test';
import assert from 'node:assert/strict';
import run,{loadCache,encodeDocument,parseDocument,packLyrics} from '../src/spotify-lyrics.js';
import {nativeTranslation} from './translation-host.mjs';
import {fileURLToPath} from 'node:url';

const id='0000000000000000000001',other='0000000000000000000002';
const slot='VerseLyrics.v1.network',macSlot='VerseLyrics.v1.network.mac',key='VerseLyrics.v1.cache';
const words=['The paper lantern lights the sea.','I walk beside the quiet shore.'];
const doc={lyrics:{syncType:'LINE_SYNCED',provider:'lrclib',providerDisplayName:'Synthetic LRCLIB',language:'en',lines:words.map((words,i)=>({words,startTimeMs:String(1000+i*2000),endTimeMs:'0',syllables:[]})),alternatives:[{language:'zh-CN',lines:['官方甲','官方乙']}]},colors:{background:-10985626,text:-16777216,highlightText:-1}};
function setup({format='json',status=200,env={},owner=id,expired=false}={}){
  const body=Buffer.from(encodeDocument(doc,format)),store=new Map();
  store.set(slot,JSON.stringify([{owner:'existing',track:owner,expires:Date.now()+(expired?-1:10000)}]));
  let reads=0,calls=0;
  const ctx={env:{FALLBACK_PROVIDER:'lrclib',FETCH_ARTWORK_COLOR:false,...env},request:{url:'https://spclient.wg.spotify.com/color-lyrics/v2/track/'+id,headers:new Headers({Accept:format==='json'?'application/json':'application/x-protobuf'})},
    response:{status,headers:new Headers({'Content-Type':format==='json'?'application/json':'application/x-protobuf','Cache-Control':'public, max-age=86400',ETag:'old',Expires:'tomorrow','Last-Modified':'yesterday','X-Test':'preserve'}),arrayBuffer:async()=>{reads++;return body.buffer.slice(body.byteOffset,body.byteOffset+body.byteLength);}},
    storage:{get:k=>store.get(k),set:(k,v)=>store.set(k,v),getJSON:k=>store.has(k)?JSON.parse(store.get(k)):null,setJSON:(k,v)=>store.set(k,JSON.stringify(v))},
    http:{get:async()=>{calls++;throw Error('No new network work expected');}}};
  return {ctx,store,body,get reads(){return reads;},get calls(){return calls;}};
}
for(const format of ['json','protobuf'])for(const status of [200,404])test(`${format} ${status}: cold contention completes before reading the original body`,async()=>{
  const x=setup({format,status});
  const result=await run(x.ctx);
  assert.equal(x.reads,0);assert.equal(x.calls,0);assert.equal(result.body,undefined);assert.equal(result.status,undefined);
  assert.equal(result.headers.get('Cache-Control'),'no-store');assert.equal(result.headers.get('X-Test'),'preserve');
  for(const name of ['ETag','Expires','Last-Modified'])assert.equal(result.headers.get(name),null);
  assert.equal(x.store.has(key),false);
  assert.equal(JSON.parse(x.store.get(slot))[0].retired,undefined);
});
for(const format of ['json','protobuf'])test(`${format}: partial warm translations remain available while network admission is busy`,async()=>{
  const x=setup({format}),cache=loadCache(x.ctx);
  cache.put('translations:v1:zh-CN:'+id,{pairs:[[words[0],'紙燈照亮海面。']]});cache.save();
  const result=await run(x.ctx),out=parseDocument(result.body,format==='json'?'application/json':'application/x-protobuf');
  assert.equal(x.reads,1);assert.equal(x.calls,0);assert.deepEqual(out.words,words);assert.equal(out.hasAlternatives,true);
  assert.ok(Buffer.from(result.body).includes(Buffer.from('紙燈照亮海面。')));
});
test('a warm fallback remains available under contention with its real timestamps',async()=>{
  const x=setup({status:404,env:{TRANSLATION_ENABLED:false}}),cache=loadCache(x.ctx);
  cache.put('lyrics:lrclib:'+id,packLyrics(doc));cache.put('palette:v1:'+id,{colors:doc.colors});cache.save();
  const result=await run(x.ctx),out=JSON.parse(Buffer.from(result.body));
  assert.equal(result.status,200);assert.equal(x.calls,0);
  assert.deepEqual(out.lyrics.lines.map(l=>[l.words,l.startTimeMs]),doc.lyrics.lines.map(l=>[l.words,l.startTimeMs]));
});
test('legacy per-line translation caches retain their compatibility under contention',async()=>{
  const x=setup(),cache=loadCache(x.ctx);cache.put('translation:zh-CN:'+words[0],'保留舊譯文');cache.save();
  const result=await run(x.ctx);assert.equal(x.calls,0);assert.ok(Buffer.from(result.body).includes(Buffer.from('保留舊譯文')));
});
test('Unicode-escaped legacy cache keys take the validating reader instead of being dropped',async()=>{
  const x=setup(),cache=loadCache(x.ctx);cache.put('translations:v1:zh-CN:'+id,{pairs:[[words[0],'保留轉義鍵譯文']]});cache.save();
  x.store.set(key,x.store.get(key).replace('translations:v1:','\\u0074ranslations:v1:'));
  const result=await run(x.ctx);assert.equal(x.calls,0);assert.ok(Buffer.from(result.body).includes(Buffer.from('保留轉義鍵譯文')));
});
test('cache-only processing does not retire an unrelated active network owner',async()=>{
  const x=setup({owner:other,env:{NETWORK_MODE:'cache-only'}});await run(x.ctx);
  assert.equal(x.reads,1);assert.equal(x.calls,0);assert.equal(JSON.parse(x.store.get(slot))[0].retired,undefined);
});
test('disabled fallback preserves an upstream 404 and its headers even during contention',async()=>{
  const x=setup({status:404,owner:other,env:{FALLBACK_PROVIDER:'off'}}),result=await run(x.ctx);
  assert.equal(x.calls,0);assert.deepEqual(Buffer.from(result.body),x.body);
  assert.equal(x.ctx.response.headers.get('Cache-Control'),'public, max-age=86400');
  assert.equal(JSON.parse(x.store.get(slot))[0].retired,undefined);
});
test('a cold different-track contender retires only the existing owner and never starts HTTP',async()=>{
  const x=setup({owner:other});await run(x.ctx);assert.equal(x.reads,0);assert.equal(x.calls,0);
  const rows=JSON.parse(x.store.get(slot));assert.equal(rows.length,1);assert.equal(rows[0].owner,'existing');assert.equal(rows[0].retired,true);
});
test('an expired owner cannot block ordinary processing',async()=>{
  const x=setup({expired:true,env:{TRANSLATION_ENABLED:false}});const result=await run(x.ctx);
  assert.equal(x.reads,1);assert.deepEqual(Buffer.from(result.body),x.body);assert.equal(x.calls,0);
});
test('an owner settling during the cache probe does not leak a newly acquired lease',async()=>{
  const x=setup({env:{TRANSLATION_ENABLED:false}}),read=x.ctx.storage.get;
  x.ctx.storage.get=k=>{if(k===key)x.store.set(slot,'[]');return read(k);};
  const result=await run(x.ctx);assert.equal(x.reads,1);assert.deepEqual(Buffer.from(result.body),x.body);
  assert.deepEqual(JSON.parse(x.store.get(slot)),[]);
});
test('malformed or expired cached rows do not permit body decoding during cold contention',async()=>{
  const x=setup();x.store.set(key,JSON.stringify({entries:[{key:'translations:v1:zh-CN:'+id,value:{pairs:[[words[0],'過期']]},expires:Date.now()-1}],cooldowns:{}}));
  await run(x.ctx);assert.equal(x.reads,0);assert.equal(x.calls,0);
});
test('an unrelated cached song cannot make cold contention decode the body',async()=>{
  const x=setup(),cache=loadCache(x.ctx);cache.put('translations:v1:zh-CN:'+other,{pairs:[[words[0],'其他歌曲']]});cache.save();
  await run(x.ctx);assert.equal(x.reads,0);assert.equal(x.calls,0);
});
for(const path of ['metadata/4/track/'+'0'.repeat(32),'extended-metadata/v0/extended-metadata','bootstrap/v1/bootstrap','user-customization-service/v1/customize','v1/customize'])test(`startup JSON ${path}: the existing core is a proven no-op, so Loon can omit the body script`,async()=>{
  const x=setup();x.ctx.request.url='https://spclient.wg.spotify.com/'+path;
  const result=await run(x.ctx);assert.deepEqual(Buffer.from(result.body),x.body);assert.equal(result.headers,undefined);assert.equal(result.status,undefined);assert.equal(x.calls,0);assert.equal(x.store.has(key),false);
});

const stage=fileURLToPath(new URL('../build/current-runtime/',import.meta.url));
for(const client of ['Loon','Surge','Shadowrocket','QuantumultX','Egern','Mac'])for(const format of ['json','protobuf'])test(`${client} ${format}: staged native busy response preserves original lyrics, official translations and HTTP status`,async()=>{
  const body=Buffer.from(encodeDocument(doc,format)),store=new Map([[client==='Mac'?macSlot:slot,JSON.stringify([{owner:'existing',track:id,expires:Date.now()+10000}])]]);
  const output=await nativeTranslation(client,{stage,body,format,store,sourceReply:()=>{throw Error('Busy response must not request anything');}});
  assert.deepEqual(output.bytes,body);assert.equal(output.done,1);assert.equal(output.calls.length,0);assert.equal(output.active,0);assert.equal(output.timers.length,0);assert.equal(output.result?.status,undefined);
  assert.equal(store.has(key),false);
});
for(const client of ['Loon','Surge','Mac'])for(const format of ['json','protobuf'])for(const sameTrack of client==='Mac'?[true]:[true,false])test(`${client} ${format}: overlapping ${sameTrack?'same':'different'} track settles its original callback and recovers on retry`,async()=>{
  const body=Buffer.from(encodeDocument(doc,format)),store=new Map();
  const ownerKey=client==='Mac'?macSlot:slot;
  let settle,started,finished=false;
  const ready=new Promise(resolve=>started=resolve);
  const first=nativeTranslation(client,{stage,body,format,store,sourceReply:()=>new Promise(resolve=>{settle=resolve;started();})}).then(value=>{finished=true;return value;});
  await ready;
  let second;
  try {
    second=await nativeTranslation(client,{stage,body,format,store,track:sameTrack?id:other,sourceReply:()=>{throw Error('Duplicate pending transport');}});
    assert.equal(finished,false);assert.deepEqual(second.bytes,body);assert.equal(second.calls.length,0);assert.equal(second.done,1);
    const owners=JSON.parse(store.get(ownerKey));assert.equal(owners.length,1);
    assert.equal(owners[0].retired===true,!sameTrack && client==='Loon');
  }finally{settle({body:JSON.stringify(['紙燈照亮海面。','沿著安靜的岸邊走。'])});}
  const original=await first;
  assert.equal(original.calls.length,1);assert.equal(original.active,0);assert.equal(original.done,1);
  assert.deepEqual(JSON.parse(store.get(ownerKey)),[]);
  const retry=await nativeTranslation(client,{stage,body,format,store,track:sameTrack?id:other,sourceReply:async()=>({body:JSON.stringify(['紙燈照亮海面。','沿著安靜的岸邊走。'])})});
  assert.equal(retry.done,1);assert.equal(retry.calls.length,sameTrack?0:1);assert.ok(retry.bytes.includes(Buffer.from('紙燈照亮海面。')));
});
for(const format of ['json','protobuf'])test(`Mac ${format}: another song can translate without retiring a pending track`,async()=>{
  const body=Buffer.from(encodeDocument(doc,format)),store=new Map();
  const translation={body:JSON.stringify(['紙燈照亮海面。','沿著安靜的岸邊走。'])};
  let started,settle;
  const ready=new Promise(resolve=>started=resolve);
  const first=nativeTranslation('Mac',{stage,body,format,store,sourceReply:()=>new Promise(resolve=>{settle=resolve;started();})});
  await ready;
  try {
    const second=await nativeTranslation('Mac',{stage,body,format,store,track:other,sourceReply:()=>translation});
    assert.equal(second.calls.length,1);assert.equal(second.done,1);
    assert.ok(second.bytes.includes(Buffer.from('紙燈照亮海面。')));
    const owners=JSON.parse(store.get(macSlot));assert.deepEqual(owners.map(owner=>owner.track),[id]);
    assert.equal(owners[0].retired,undefined);
  }finally{settle(translation);}
  const original=await first;
  assert.equal(original.done,1);assert.equal(original.calls.length,1);
  assert.ok(original.bytes.includes(Buffer.from('紙燈照亮海面。')));
  assert.deepEqual(JSON.parse(store.get(macSlot)),[]);
});

test('Surge iOS: different 404s complete, an eight-way burst cannot evict them or duplicate a search',async()=>{
  const store=new Map(),started=[],waiting=[],selected=[];
  const env={FALLBACK_PROVIDER:'qq',TRANSLATION_ENABLED:false,FETCH_ARTWORK_COLOR:false,LOOKUP_LOG:true};
  function lookup(number) {
    const track=String(number).padStart(22,'0'),title='样本歌曲'+number;
    let signal;
    started[number]=new Promise(resolve=>{signal=resolve;});
    return nativeTranslation('Surge',{stage,track,store,env,surgeSystem:'iOS',format:'protobuf',body:Buffer.alloc(0),status:404,
      sourceReply:target=>{
        if(target==='https://open.spotify.com/embed/track/'+track) {
          const entity={id:track,uri:'spotify:track:'+track,type:'track',title,duration:180000,artists:[{name:'测试艺人'}]};
          return new Promise(resolve=>{
            waiting[number]=()=>resolve({body:'<script id="__NEXT_DATA__">'+JSON.stringify({props:{pageProps:{state:{data:{entity}}}}})+'</script>'});
            signal();
          });
        }
        if(target.includes('/soso/'))return {body:JSON.stringify({code:0,data:{song:{list:[
          {songname:title,singer:[{name:'测试艺人',id:1}],songmid:'sample'+number,interval:180}]}}})};
        if(target.includes('/lyric/')){
          selected.push(new URL(target).searchParams.get('songmid'));
          return {body:JSON.stringify({code:0,lyric:'[00:01.00]模拟第一行'+number+'\n[00:04.00]模拟第二行'+number})};
        }
        throw Error('unexpected network path');
      }});
  }
  const a=lookup(1);await started[1];
  const b=lookup(2);await Promise.race([started[2],b]);
  try{
    assert.ok(waiting[2],'second track never reached its own metadata lookup');
    for(const number of [1,2,3,4,5,6]){
      const busy=await lookup(number);
      assert.equal(busy.calls.length,0);
      assert.equal(busy.result.status,undefined);
      assert.equal(busy.result.headers['Cache-Control'],'no-store');
      assert.equal(busy.timers.length,0);
    }
    const active=JSON.parse(store.get(slot));
    assert.deepEqual(active.map(r=>r.track),[id,other]);
    assert.ok(active.every(r=>!r.retired));
  }finally{waiting[2]?.();waiting[1]();}
  const results=await Promise.all([a,b]);
  assert.deepEqual(selected.sort(),['sample1','sample2']);
  assert.deepEqual(JSON.parse(store.get(slot)),[]);
  for(const [i,r] of results.entries()){
    assert.equal(r.result.status,200);
    assert.equal(r.done,1);
    assert.equal(r.calls.length,3);
    assert.equal(r.maxActive,1);
    assert.equal(r.timers.length,0);
    assert.deepEqual(parseDocument(r.bytes,'application/x-protobuf').words,['模拟第一行'+(i+1),'模拟第二行'+(i+1)]);
    const warm=await lookup(i+1);
    assert.equal(warm.calls.length,0);
    assert.deepEqual(warm.bytes,r.bytes);
  }
});
