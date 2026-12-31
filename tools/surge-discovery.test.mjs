import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import test from 'node:test';
import {base62Hex,fields,numberField as n,stringField as s,dataField as d,join as wire,
  extendedTracks,parseDocument} from '../src/spotify-lyrics.js';
import {surgeArgument,nativeTranslation} from './translation-host.mjs';
import {createSurgeModule,surgeDefaults} from './surge-module.mjs';
import {boundedJSON} from '../Loon/Development/SpotifyMacMetadata20261114/bounded-json.mjs';
import {packagedModules,desktopHarness} from '../Loon/Development/SpotifyMacMetadata20261114/desktop-modules.mjs';

const stage=fileURLToPath(new URL('../build/current-runtime/',import.meta.url));
const script=name=>new vm.Script(readFileSync(stage+'runtime/Surge/script/SpotifyLyrics.'+name+'.js','utf8'));
const request=script('Request'),entry=script('Entry');
const base='https://gue1-spclient.spotify.com:443/';
const id='3xq7azfdQ3ESaxBDnioxmS',uri='spotify:track:'+id,hex=base62Hex(id),gid=Buffer.from(hex,'hex');
const scroll='scrollsita/v1/scroll/'+uri+'?is_tablet=false&skip=PRIVATE_QUERY';
const single='metadata/4/track/'+hex,batch='extended-metadata/v0/extended-metadata';
const original=['Jay Chou','Cindy Yen'],local=['周杰倫','袁詠琳'],section='spotify:section:0JQ5DB6s3cssW5Bo6cGq21';
const pb='application/x-protobuf',json='application/json',key='VerseLyrics.v1.cache';
const album='十二新作',name='傻笑',duration=289960;
const metadata={gid:hex,name,duration,album:{name:album},artist:original.map(name=>({name}))};
const track=({artists=original,flags=[],padding=0,omitAlbum=false}={})=>wire([d(1,gid),s(2,name),
  ...omitAlbum?[]:[d(3,s(2,album))],...artists.map(artist=>d(4,s(2,artist))),n(7,duration*2),...flags,d(99,new Uint8Array(padding))]);
const envelope=(payload,code=200,ref=uri)=>d(3,wire([d(1,wire([n(1,code),s(2,'stale'),s(3,'en-GB')])),
  s(2,ref),d(3,wire([s(1,'type.googleapis.com/spotify.metadata.Track'),d(2,payload)]))]));
const batchOf=(items,extra=0)=>wire([d(2,wire([n(2,10),...items])),d(2,wire([n(2,5),d(3,new Uint8Array(extra))]))]);
const credits=d(1,d(4,s(1,uri))),cards=(...rows)=>d(1,wire(rows));
const nativeCard=d(1,wire([d(5,s(1,uri)),d(23,s(1,section))]));

function invoke(path,body,{type=pb,system='iOS',status=200,env={},store=new Map(),headers={},method=path===batch?'POST':'GET',phase='response'}={}) {
  const logs=[],done=[];
  const bytes=typeof body==='string'?Buffer.from(body):body;
  const context={$request:{url:base+path,method,headers:{'Accept-Language':'en-GB',Authorization:'PRIVATE_HEADER'}},
    $environment:{system},$argument:surgeArgument({...surgeDefaults,...env}),
    $persistentStore:{read:k=>store.get(k),write:(value,k)=>store.set(k,value)},
    console:{log:value=>logs.push(String(value))},$done:value=>done.push(value)};
  if(phase==='response') context.$response={status,headers:{...type?{'Content-Type':type}:{},...headers},body:bytes};
  (phase==='response'?entry:request).runInNewContext(context,{timeout:2000});
  assert.equal(done.length,1,'entry must finish synchronously without any HTTP client');
  return {...done[0],store,logs};
}
function checkCard(bytes,extra=[]) {
  assert.ok(bytes,'a usable lyric card is missing');
  const structure=fields(bytes).find(f=>f.number===1);
  const rows=fields(structure.payload).filter(f=>f.number===1);
  const added=rows.filter(f=>fields(f.payload).some(s=>s.number===5));
  assert.equal(added.length,1);
  const parts=fields(added[0].payload);
  for (const [field,expected] of [[5,uri],[23,section]]) {
    const actual=fields(parts.find(f=>f.number===field).payload).find(f=>f.number===1);
    assert.equal(Buffer.from(actual.payload).toString(),expected);
  }
  assert.deepEqual(rows.filter(r=>r!==added[0]).map(r=>Buffer.from(r.raw)),extra.map(e=>Buffer.from(e)));
}
for (const system of ['iOS','macOS']) {
  for(const [label,input,type] of [
    ['normal',cards(credits),pb],['missing MIME with verified track URI',cards(credits),''],
    ['empty lyric payload',cards(credits,d(1,d(5,new Uint8Array()))),pb],
    ['standalone section identity',cards(credits,d(1,d(23,s(1,section)))),pb],
    ['empty URI with original section identity',cards(credits,d(1,wire([d(5,s(1,'')),d(23,s(1,section))]))),pb],
  ])test(system+' native cards repair '+label+' and keep every unrelated byte',()=>{
    const path=scroll.replace(':track:','%3Atrack%3a');
    const out=invoke(path,input,{system,type});
    checkCard(out.body,[credits]);
    assert.equal(out.headers['Cache-Control'],'no-store');
    assert.equal(out.store.size,0);
    assert.equal(invoke(path,out.body,{system}).body,undefined);
    assert.deepEqual(out.logs,[]);
  });
  for (const [label,structure] of [
    ['no repeated sections',{}],['null slot',{sections:[{lyrics:null}]}],
    ['empty slot',{sections:[{lyrics:{}}]}],['empty URI',{sections:[{lyrics:{entityUri:''}}]}],
    ['standalone section identity',{sections:[{sectionInfo:{sectionId:section}}]}],
    ['null default URI',{sections:[{lyrics:{entityUri:null}}]}],
    ['no lyrics',{sections:[{credits:{entityUri:uri}}]}]
  ]) test(system+' JSON cards '+label+' preserve raw future values',()=>{
    const extra='"future" : 18446744073709551613';
    const body='{ '+extra+', "structure": '+JSON.stringify(structure)+' }';
    const out=invoke(scroll,body,{type:json,system});
    assert.ok(out.body);
    const text=Buffer.from(out.body).toString();
    assert.ok(text.includes(extra));
    const rows=JSON.parse(text).structure.sections.filter(x=>Object.hasOwn(x,'lyrics'));
    assert.deepEqual(rows,[{lyrics:{entityUri:uri},sectionInfo:{sectionId:section}}]);
    assert.equal(JSON.parse(text).structure.sections.filter(row=>row.sectionInfo?.sectionId===section).length,1);
    assert.equal(invoke(scroll,out.body,{type:json,system}).body,undefined);
  });
}
test('a reserved lyrics ID is filled in place in both encodings and conflicts never drop future fields',()=>{
  const slot=d(1,d(23,s(1,section)));
  const out=invoke(scroll,cards(credits,slot));
  const rows=fields(fields(out.body)[0].payload);
  assert.equal(rows.length,2);
  assert.ok(Buffer.from(rows[0].raw).equals(credits));
  assert.ok(Buffer.from(rows[1].raw).equals(nativeCard));
  const blank={section_info:{section_id:section}},first={credits:{entity_uri:uri}};
  const jsonOut=invoke(scroll,JSON.stringify({structure:{sections:[first,blank]}}),{type:json});
  assert.deepEqual(JSON.parse(Buffer.from(jsonOut.body)).structure.sections,
    [first,{lyrics:{entity_uri:uri},...blank}]);
  for(const input of [cards(slot,slot),cards(slot,nativeCard),cards(d(1,wire([d(23,s(1,section)),s(77,'opaque')])))])
    assert.equal(invoke(scroll,input).body,undefined);
  for(const sections of [[blank,blank],[{...blank,unknown:true}],[{...blank,sectionInfo:{}}]])
    assert.equal(invoke(scroll,JSON.stringify({structure:{sections}}),{type:json}).body,undefined);
});

test('preserve native cards, unavailable content, wrong types, conflicts and malformed input',()=>{
  for(const [body,options] of [
    [cards(nativeCard)], [cards(credits),{status:401}],[cards(credits),{status:403}],[cards(credits),{status:404}],
    [cards(credits),{env:{DISCOVER_MISSING:false}}],[cards(credits),{env:{FALLBACK_PROVIDER:'off'}}],
    [cards(credits),{type:'text/html'}],[cards(credits),{headers:{'x-verselyrics':'3.2.2'}}],
    [cards(d(1,n(5,0)))],[cards(d(1,d(5,Uint8Array.of(255))))],
    [cards(d(1,d(5,s(1,'spotify:track:'+'0'.repeat(22)))))],
    [cards(d(1,d(4,s(1,'spotify:track:'+'0'.repeat(22))))),{type:''}],
    [Uint8Array.of(10,255)],[new Uint8Array()],['{}',{type:json}],
    ['{"error":"no","structure":{}}',{type:json}],
    ['{"structure":{"sections":[],"sections":[]}}',{type:json}],
    ['{"structure":{"sections":[{"lyrics":{"showUpsell":true}}]}}',{type:json}],
  ]) assert.equal(invoke(scroll,body,options).body,undefined);
  assert.equal(invoke(scroll.replace(':track:',':episode:'),cards(credits)).body,undefined);
});
test('historical Spotify card structure passes the real packaged Surge entry hook',()=>{
  const sample=JSON.parse(readFileSync(new URL('../history/3.2.2/core/test/fixtures/target-scroll.json',import.meta.url)));
  const bytes=Buffer.from(sample.structure_field_base64,'base64');
  assert.equal(invoke(scroll,bytes).body,undefined,'a different track cannot donate a card');
  const out=invoke(scroll.replace(id,sample.track_id),bytes);
  const parts=fields(fields(out.body)[0].payload);
  assert.deepEqual(Buffer.from(parts[1].raw),Buffer.from(fields(fields(bytes)[0].payload)[0].raw));
  assert.equal(Buffer.from(fields(fields(parts[0].payload)[0].payload)[0].payload).toString(),'spotify:track:'+sample.track_id);
});

test('explicit track references must agree in typed, untyped, and alternate JSON spellings',()=>{
  const other='spotify:track:'+'0'.repeat(22);
  for(const type of [pb,'application/octet-stream','']) {
    for (const body of [cards(d(1,d(4,s(1,other)))),cards(credits,d(1,d(4,s(1,other))))])
      assert.equal(invoke(scroll,body,{type}).body,undefined);
  }
  for(const credits of [{entity_uri:other},{entityUri:other},{entityUri:uri,entity_uri:other}])
    assert.equal(invoke(scroll,JSON.stringify({structure:{sections:[{credits},{lyrics:null}]}}),{type:json}).body,undefined);
});

const identity=store=>JSON.parse(store.get(key)||'{}').entries?.find(e=>e.key==='meta:'+id)?.value;
test('iOS reserves the larger range for TRACK_V4 and context lists, with independent body limits',()=>{
  const profile=createSurgeModule();
  const responses=profile.split('\n').filter(line=>line.includes('type=http-response') && line.endsWith('#!IOS-ONLY'));
  for (const [path,max] of [[batch,98304],[scroll,64000],[single,64000],['bootstrap/v1/bootstrap',32000],
      ['context-resolve/v1/'+uri,98304],['context-resolve/v1/autoplay',98304],
      ['connect-state/v1/devices/abcdefghijklmnop',32000],['color-lyrics/v2/track/'+id,64000]]) {
    const matches=responses.filter(line=>new RegExp(line.match(/pattern=([^,]+)/)[1]).test(base+path));
    assert.equal(matches.length,1);
    assert.equal(Number(matches[0].match(/max-size=(\d+)/)[1]),max);
  }
  const list=[envelope(track())],padding=98304-batchOf(list,70000).length+70000;
  for (const extra of [32000,48000,padding]) {
    const input=batchOf(list,extra);
    const result=invoke(batch,input,{headers:{'Content-Encoding':'gzip','Content-Length':'123'}});
    assert.ok(result.body);
    assert.equal(extendedTracks(result.body).records[0].hasLyrics,true);
    assert.deepEqual(Buffer.from(fields(result.body)[1].raw),Buffer.from(fields(input)[1].raw));
    assert.equal(result.headers['Content-Encoding'],undefined);
    assert.deepEqual(identity(result.store),{id,title:name,artists:original,album,duration:289.96});
  }
  for (const input of [batchOf(list,padding+1),batchOf(list,padding+46000)]) {
    const out=invoke(batch,input);
    assert.equal(out.body,undefined);
    assert.equal(out.store.size,0);
  }
});

test('bounded track JSON preserves token offsets and rejects malformed scalars and escaped duplicate keys',()=>{
  const source=String.raw` {"\u0061" : -1.203e+15, "b" : ["x\"y",false,null,{"c":9007199254740993}], "__proto__":{} } `;
  const {doc,members}=boundedJSON(source);
  assert.deepEqual(doc,JSON.parse(source));
  assert.equal(Object.getPrototypeOf(members),null);
  assert.equal(source.slice(...members.a),'-1.203e+15');
  assert.equal(source.slice(...members.b),String.raw`["x\"y",false,null,{"c":9007199254740993}]`);
  for (const value of ['-','.4','5.','01','1e-','+4','tRUE','nUll','true false','false0',
    String.raw`"\u0x11"`,String.raw`"\j"`,String.raw`{"album":1,"\u0061lbum":2}`]) {
    assert.throws(()=>boundedJSON('{"track":'+value+'}'),undefined,value);
  }
  assert.throws(()=>boundedJSON(source,5),/structure-limit/);
  assert.throws(()=>boundedJSON('{"track":'+'['.repeat(33)+'0'+']'.repeat(33)+'}'),/structure-limit/);
});

test('batch rewrite preserves bytes across length boundaries, duplicate flags and nonzero view offsets',()=>{
  const extra=s(79,'opaque'),only=d(1,wire([n(1,403),s(2,'untouched')]));
  const sibling=d(3,wire([only,s(2,uri),extra]));
  const untouched=d(2,wire([n(2,9),s(3,'other extension')]));
  function batchWire(payload,edited=false) {
    const groupHeader=d(1,wire([n(1,200),extra,n(2,edited?300:8192),n(3,edited?0:512)]));
    const header=d(1,wire([n(1,200),...edited?[]:[s(2,'stale')],s(3,'en-GB'),extra,
      n(4,edited?300:900),n(5,edited?0:500)]));
    const any=d(3,wire([extra,s(1,'type.googleapis.com/spotify.metadata.Track'),d(2,payload),extra]));
    const entity=d(3,wire([extra,header,s(2,uri),any,extra]));
    return wire([untouched,extra,d(2,wire([extra,groupHeader,n(2,10),sibling,entity,extra])),extra,untouched]);
  }
  for (const size of [126,127,128,16382,16383,16384,64000]) {
    const padding=size-track().length-(size>16384?2:size>128?1:0);
    const plain=track({padding});
    assert.equal(plain.length,size);
    for (const [before,after] of [
      [plain,wire([plain,n(18,1)])],
      [track({padding,flags:[n(18,1),extra,n(18,0)]}),track({padding,flags:[n(18,1),extra]})],
    ]) {
      const original=batchWire(before);
      const view=wire([extra,original,extra]).subarray(extra.length,extra.length+original.length);
      const parsed=extendedTracks(view);
      assert.equal(parsed.records.length,1);
      assert.equal(parsed.records[0].hasLyrics,false);
      assert.deepEqual(parsed.writeFlags(parsed.records),batchWire(after,true));
      assert.deepEqual(view,original);
    }
  }
});

test('invalid cache header or too many flags cannot cause a partial batch rewrite',()=>{
  const tooMany=track({flags:Array.from({length:65},()=>n(18,0))});
  const corrupt=d(3,wire([d(1,wire([n(1,200),n(4,500),n(4,600)])),s(2,uri),
    d(3,wire([s(1,'type.googleapis.com/spotify.metadata.Track'),d(2,track())]))]));
  for (const row of [envelope(tooMany),corrupt]) {
    const input=batchOf([envelope(track()),row]);
    const copy=input.slice(),batchReader=extendedTracks(input);
    assert.throws(()=>batchReader.writeFlags(batchReader.records));
    assert.equal(invoke(batch,input).body,undefined);
    assert.deepEqual(input,copy);
  }
});

test('batch track identity survives omitted album, opaque siblings and rejected entity headers',()=>{
  const complete=track(),partial=track({omitAlbum:true});
  const siblings=[envelope(complete,403),envelope(complete,304),envelope(complete,200,'spotify:track:'+'0'.repeat(22))];
  const input=batchOf([envelope(partial),...siblings]);
  const {body,store}=invoke(batch,input);
  assert.ok(body);
  const records=extendedTracks(body).records;
  assert.equal(records.length,1);
  assert.equal(records[0].hasLyrics,true);
  assert.equal(identity(store).album,'');
  const outputRows=fields(fields(body)[0].payload).filter(f=>f.number===3);
  assert.deepEqual(outputRows.slice(1).map(f=>Buffer.from(f.raw)),siblings.map(f=>Buffer.from(f)));
  const full=invoke(batch,batchOf([envelope(complete)]));
  invoke(batch,input,{store:full.store});
  assert.equal(identity(full.store).album,album,'a partial response must not evict the full identity');
});

test('a repeated proto2 flag respects its last value in both single and batch metadata',()=>{
  for (const [first,last] of [[0,1],[1,0]]) {
    const payload=track({flags:[n(18,first),n(18,last)]});
    for (const [path,input] of [[single,payload],[batch,batchOf([envelope(payload)])]]) {
      const out=invoke(path,input);
      assert.equal(Boolean(out.body),last===0);
      const fs=path===single?fields(out.body||input):extendedTracks(out.body||input).records[0].fs;
      assert.equal(fs.filter(f=>f.number===18).at(-1).value,1);
      assert.ok(identity(out.store));
    }
  }
});
test('an otherwise identical partial batch and full track retain complementary verified details',()=>{
  const isrc='XXAAA2600001',withISRC=track({omitAlbum:true,flags:[d(10,wire([s(1,'isrc'),s(2,isrc)]))]});
  for (const [a,b] of [[track(),withISRC],[withISRC,track()]]) {
    const {store}=invoke(single,a);
    invoke(batch,batchOf([envelope(b)]),{store});
    assert.equal(identity(store).album,album);
    assert.equal(identity(store).isrc,isrc);
    invoke(single,track({omitAlbum:true,artists:['Unrelated Artist']}),{store});
    assert.equal(identity(store).album,'');
    assert.equal(identity(store).isrc,undefined);
  }
});

test('invalid flags or conflicting identities cannot cause an entry rewrite',()=>{
  for (const payload of [track({flags:[s(18,'false')]}),track({flags:[d(1,gid)]}),track({artists:[]}),track({artists:['']})]) {
    for (const [path,input] of [[single,payload],[batch,batchOf([envelope(payload)])]]) {
      const out=invoke(path,input);
      assert.equal(out.body,undefined);
      assert.equal(out.store.size,0);
    }
  }
  const denied=wire([d(1,n(1,403)),envelope(track())]);
  for (const bytes of [d(2,wire([n(2,10),denied])),batchOf([envelope(track(),403)]),batchOf([envelope(track(),304)])])
    assert.equal(invoke(batch,bytes).store.size,0);
});

test('Surge recognizes the verified binary GID when the JSON default flag is omitted',()=>{
  const base64=gid.toString('base64');
  const body=JSON.stringify({...metadata,gid:base64});
  const result=invoke(single,body,{type:json});
  assert.deepEqual(JSON.parse(Buffer.from(result.body)),{...metadata,gid:base64,has_lyrics:true});
  assert.deepEqual(identity(result.store),{id,title:name,artists:original,album,duration:289.96});
  for (const patch of [{gid:Buffer.alloc(16).toString('base64')},{gid:base64.replace('==','=')},{hasLyrics:false},
    {content_access_status:{}},{restriction:[{catalogue:'restricted'}]},{has_lyrics:null}]) {
    const out=invoke(single,JSON.stringify({...metadata,gid:base64,...patch}),{type:json});
    assert.equal(out.body,undefined);
    assert.equal(out.store.size,0);
  }
});

const anyType='type.googleapis.com/spotify.metadata.Track';
function batchJSON(snake=false,items=[{}]) {
  const group=snake?'extended_metadata':'extendedMetadata',kind=snake?'extension_kind':'extensionKind';
  const data=snake?'extension_data':'extensionData',ref=snake?'entity_uri':'entityUri';
  return {[group]:[
    {[kind]:5,[data]:[{[ref]:uri,[data]:{hasLyrics:false,extension:{name:'} " \\" ['}}}]},
    {[kind]:snake?10:'TRACK_V4',header:{[snake?'provider_error_status':'providerErrorStatus']:0},
      [data]:items.map(patch=>({[ref]:uri,header:{[snake?'status_code':'statusCode']:200,locale:'en-GB'},
        [data]:{'@type':anyType,...metadata,gid:gid.toString('base64'),...patch}}))}
  ]};
}
for (const system of ['iOS','macOS']) {
  for (const snake of [true,false])test(system+' typed JSON batch preserves opaque bytes and fills only the recognized track flag '+snake,()=>{
    const flag=snake?'has_lyrics':'hasLyrics';
    const other='0000000000000000000007';
    const latter={gid:base62Hex(other),name:'Second title',artist:[{name:'Solo'}]};
    const obj=batchJSON(snake,[{identifier:'LONG',[flag]:false},latter]);
    const elements=obj[snake?'extended_metadata':'extendedMetadata'][1][snake?'extension_data':'extensionData'];
    elements[1][snake?'entity_uri':'entityUri']='spotify:track:'+other;
    const text=JSON.stringify(obj).replace('"LONG"','90071992547409973');
    const out=invoke(batch,text,{system,type:snake?json:'application/octet-stream',env:{LOOKUP_LOG:true}});
    assert.ok(out.body,JSON.stringify(out.logs));
    const modified=Buffer.from(out.body).toString();
    assert.ok(modified.includes('90071992547409973'));
    const expected=JSON.parse(text);
    const rows=expected[snake?'extended_metadata':'extendedMetadata'][1][snake?'extension_data':'extensionData'];
    for(const row of rows)row[snake?'extension_data':'extensionData'][flag]=true;
    assert.deepEqual(JSON.parse(modified),expected);
    assert.equal(out.headers['Cache-Control'],'no-store');
    assert.equal(identity(out.store).title,name);
    assert.equal(identity(out.store).artists.join('/'),original.join('/'));
    assert.equal(invoke(batch,modified,{system,type:json}).body,undefined);
    assert.equal(invoke(batch,text,{system,type:json,env:{DISCOVER_MISSING:false}}).body,undefined);
  });
  test(system+' typed JSON batch ignores other Any payloads, ambiguous identity, denials and malformed data',()=>{
    for(const patch of [{'@type':'type.googleapis.com/spotify.metadata.Album'},{'@type':undefined},
      {gid:'bad'},{gid:'0'.repeat(32)},{hasLyrics:'false'},{hasLyrics:false,has_lyrics:false},{restriction:[{}]},
      {contentAccessStatus:{}},{showUpsell:true},{artist:[]},{duration:0},{name:''}]){
      const result=invoke(batch,JSON.stringify(batchJSON(false,[patch])),{system,type:json});
      assert.equal(result.body,undefined,JSON.stringify(patch));
      assert.equal(result.store.size,0);
    }
    const valid=JSON.stringify(batchJSON());
    for(const text of [valid.replace('"statusCode":200','"statusCode":403'),valid.replace('"providerErrorStatus":0','"providerErrorStatus":403'),
      valid.replace('"@type":','"@type":"other","@type":'),valid.replace('{"extendedMetadata":','{"extended_metadata":[],"extendedMetadata":'),
      valid.slice(0,-1),JSON.stringify(batchJSON(false,[{},{}])),JSON.stringify(batchJSON(false,Array(101).fill({})))]) {
      const out=invoke(batch,text,{system,type:json});
      assert.equal(out.body,undefined);assert.equal(out.store.size,0);
    }
    const good=invoke(batch,JSON.stringify(batchJSON(false,[{hasLyrics:true}])),{system,type:json});
    assert.equal(good.body,undefined);
    assert.equal(identity(good.store).title,name);
  });
  test(system+' typed batch handles escaped keys, nested decoys and input work limits',()=>{
    const source=JSON.stringify(batchJSON(false,[{future:{hasLyrics:false,name:'你好 " [\\]'},hasLyrics:false}]));
    const escaped=source.replaceAll('"extensionData"','"\\u0065xtensionData"').replaceAll('"hasLyrics":false','"has\\u004cyrics" :  false');
    const marker=escaped.lastIndexOf('false');
    const good=invoke(batch,escaped,{system,type:json});
    assert.equal(Buffer.from(good.body).toString(),escaped.slice(0,marker)+'true'+escaped.slice(marker+5));
    for (const bad of [escaped.replace('"has\\u004cyrics"','"hasLyrics":true,"has\\u004cyrics"'),
      source.replace('"hasLyrics":false','"hasLyrics":"\\u00zz"'),source.slice(0,-1)+',"future":['+'0,'.repeat(6150)+'0]}']) {
      const output=invoke(batch,bad,{system,type:json});
      assert.equal(output.body,undefined);assert.equal(output.store.size,0);
    }
  });
}

test('opt-in logging separates a request, missing response, existing card and newly added card',()=>{
  const env={LOOKUP_LOG:true};
  const req=invoke(scroll,undefined,{phase:'request',env});
  assert.equal(req.headers['Accept-Language'],'en-GB');
  assert.deepEqual(req.logs,['[SpotifyLyrics] 歌词卡片请求']);
  assert.deepEqual(invoke(scroll,undefined,{phase:'request'}).logs,[]);
  assert.deepEqual(invoke(scroll,cards(credits),{env}).logs,['[SpotifyLyrics] 歌词卡片 HTTP 200 已补入入口']);
  assert.deepEqual(invoke(scroll,cards(nativeCard),{env}).logs,['[SpotifyLyrics] 歌词卡片 HTTP 200 已有入口']);
  assert.deepEqual(invoke(scroll,Uint8Array.of(10,255),{env}).logs,['[SpotifyLyrics] 歌词卡片 HTTP 200 保留原响应']);
  assert.deepEqual(invoke(scroll,cards(credits),{status:403,env}).logs,['[SpotifyLyrics] 歌词卡片 HTTP 403 保留原响应']);
  assert.deepEqual(invoke(scroll,cards(credits),{env:{...env,DISCOVER_MISSING:false}}).logs,['[SpotifyLyrics] 歌词卡片 HTTP 200 发现已关闭']);
  const many=invoke(batch,batchOf([envelope(track())]),{env});
  assert.deepEqual(many.logs,['[SpotifyLyrics] 批量曲目信息 HTTP 200 已更新入口']);
  const one=invoke(single,JSON.stringify(metadata),{type:json,env});
  assert.deepEqual(one.logs,['[SpotifyLyrics] 单曲信息 HTTP 200 已更新入口']);
  assert.doesNotMatch(JSON.stringify([one.logs,many.logs,req.logs]),/PRIVATE|傻笑|Cindy|3xq7az|https/);
  assert.deepEqual(invoke('color-lyrics/v2/track/'+id,undefined,{phase:'request',env}).logs,['[SpotifyLyrics] 歌词正文请求']);
});

test('JSON and protobuf placeholders never replace real or restricted native cards',()=>{
  const opaque='{"future":"brace } { and \\"quotes\\"", "number":9223372036854775807}';
  const input='{"structure":{"sections":['+opaque+',{"lyrics":null},{"credits":{"a":[{}]}}]}}';
  const output=Buffer.from(invoke(scroll,input,{type:json}).body).toString();
  assert.ok(output.includes(opaque));
  assert.ok(output.endsWith(',{"credits":{"a":[{}]}}]}}'));
  assert.equal(JSON.parse(output).structure.sections[1].lyrics.entityUri,uri);
  const snake='{"structure":{"sections":[{"lyrics":{"entity_uri":""},"section_info":{"section_id":"'+section+'"}}]}}';
  const repaired=JSON.parse(Buffer.from(invoke(scroll,snake,{type:json}).body)).structure.sections;
  assert.deepEqual(repaired,[{lyrics:{entity_uri:uri},section_info:{section_id:section}}]);
  for (const rows of [[{lyrics:{entityUri:uri}}],[{lyrics:null},{lyrics:{entityUri:uri}}],
    [{lyrics:{entityUri:'spotify:track:'+'0'.repeat(22)}}],[{lyrics:{showUpsell:true}}],
    [{lyrics:{},sectionInfo:{sectionId:'other'}}],[{lyrics:{},content_access_status:{}}]]) {
    assert.equal(invoke(scroll,JSON.stringify({structure:{sections:rows}}),{type:json}).body,undefined);
  }
  assert.equal(invoke(scroll,cards(d(1,d(5,new Uint8Array())),nativeCard)).body,undefined);
});

test('bounded card parser accepts binary-tagged JSON, stops at 100 rows, and refuses access hints',()=>{
  const raw=JSON.stringify({structure:{sections:[{lyrics:null}]}});
  const output=invoke(scroll,'  '+raw,{type:'application/octet-stream'}).body;
  assert.equal(JSON.parse(Buffer.from(output)).structure.sections[0].lyrics.entityUri,uri);
  const full=Array(100).fill({credits:{entityUri:uri}});
  for (const structure of [{sections:full},{sections:[{lyrics:null,restriction:{}}]},
    {sections:[{lyrics:null,showUpsell:true}]},{sections:[{lyrics:null,contentAccessStatus:{}}]}])
    assert.equal(invoke(scroll,JSON.stringify({structure}),{type:json}).body,undefined);
  assert.equal(invoke(scroll,cards(...Array(100).fill(credits))).body,undefined);
  assert.equal(invoke(scroll,cards(...Array(99).fill(credits),d(1,d(5,new Uint8Array())))).body?.length>0,true);
  const big=d(1,wire([d(5,new Uint8Array()),d(23,wire(Array(12000).fill(n(2,1))))]));
  assert.equal(invoke(scroll,cards(big)).body,undefined);
});

// The hooks are separate native invocations. The second is driven explicitly
// here. Only a device can establish that a given Spotify build requests it.
const simple=['周杰伦','袁咏琳'],terms=name+' '+simple.join(' ');
const demo='[00:01.00]测试消息甲\n[00:04.00]测试消息乙';
const qqOriginal={songname:name,albumname:album,interval:289,songmid:'003t0fFq4JbjaR',
  singer:simple.map((name,i)=>({name,id:[4558,20424][i]}))};
const neOriginal={id:25653003,name,dt:289000,al:{name:album},
  ar:simple.map((name,i)=>({name,id:[6452,10355][i],alias:[i?'Cindy':'Jay Chou']}))};
const noMatch=[
  {...qqOriginal,songname:name+' (Live)',songmid:'live'},
  {...qqOriginal,songname:name+' (DJ Remix)',songmid:'remix'},
  {...qqOriginal,singer:qqOriginal.singer.slice(0,1),songmid:'solo'},
  {...qqOriginal,singer:[qqOriginal.singer[0],{name:'另一位',id:9900}],songmid:'cover'},
  {...qqOriginal,singer:[qqOriginal.singer[0],{name:'袁咏琳',id:0}],songmid:'unknown'},
];
const embed=(names=local)=>({body:'<script id="__NEXT_DATA__">'+JSON.stringify({props:{pageProps:{state:{data:{
  entity:{id,uri,duration,title:name,type:'track',artists:names.map(name=>({name}))}
}}}}})+'</script>'});
const qqList=list=>({body:JSON.stringify({code:0,data:{song:{list}}})});
const encode=o=>({body:JSON.stringify(o)});
function catalog({failQQ=false,publicReply=embed,expected=terms}={}) {
  const attempts=[];
  function sourceReply(target,options) {
    const url=new URL(target);
    if(url.hostname==='open.spotify.com') { attempts.push('embed'); return publicReply(); }
    if(url.pathname.includes('/soso/')) {
      const query=url.searchParams.get('w');attempts.push(['qq',query]);
      return failQQ ? {status:503,body:'{}'} : qqList(query===expected?[...noMatch,qqOriginal]:noMatch);
    }
    if(url.pathname==='/api/cloudsearch/pc') {
      const query=new URLSearchParams(options.body).get('s');attempts.push(['netease',query]);
      return encode({code:200,result:{songs:query===expected?[
        {...neOriginal,id:99,name:name+' (钢琴曲)'},{...neOriginal,id:98,ar:[{id:888,name:'其他艺人'}]},neOriginal]:[]}});
    }
    if(url.pathname==='/api/song/lyric') {
      attempts.push(url.searchParams.get('id')); return encode({code:200,lrc:{lyric:demo}});
    }
    if(url.pathname.includes('/lyric/')) {
      attempts.push(url.searchParams.get('songmid'));return encode({code:0,lyric:demo});
    }
    attempts.push('unexpected');return {status:404,body:'{}'};
  }
  return {attempts,sourceReply};
}
function lookup(store,sourceReply,{system='iOS',locale='en-GB',env,...options}={}) {
  return nativeTranslation('Surge',{stage,store,sourceReply,surgeSystem:system,systemLanguage:locale,
    status:404,track:id,format:'protobuf',body:Buffer.alloc(0),...options,
    requestHeaders:{Authorization:'Bearer fake-test-credential','client-token':'fake-test-token',Cookie:'fake-test-cookie'},
    env:{...surgeDefaults,FETCH_ARTWORK_COLOR:false,LOOKUP_LOG:true,...env}});
}
function verify(out) {
  assert.equal(out.done,1);assert.equal(out.result.status,200,JSON.stringify(out.logs));
  assert.equal(out.active,0);assert.ok(out.maxActive<=1);assert.ok(out.calls.length<=12);
  assert.deepEqual(parseDocument(out.bytes,pb).words,['测试消息甲','测试消息乙']);
  for(const {options} of out.calls) {
    assert.equal(options['auto-cookie'],false);assert.equal(options['auto-redirect'],false);
    assert.ok(!Object.keys(options.headers||{}).some(h=>/cookie|authorization|token/i.test(h)));
  }
  assert.doesNotMatch(JSON.stringify([...out.store,...out.calls]),/fake-test-/);
  assert.doesNotMatch(JSON.stringify(out.logs),/傻笑|Jay|Cindy|3xq7az|https|fake-test-|测试消息/);
}
test('the distributed Surge lyric script omits the private metadata lookup implementation',()=>{
  const bundle=readFileSync(stage+'runtime/Surge/script/SpotifyLyrics.js','utf8');
  assert.doesNotMatch(bundle,/\/metadata\/4\/track\/|\/extended-metadata\/v0\/|client-token|["']authorization["']/i);
});

test('an occupied iPhone network slot produces only a fixed opt-in status',async()=>{
  const store=new Map([['VerseLyrics.v1.network',JSON.stringify([{owner:'one',track:id,expires:Date.now()+10000}])]]);
  for(const enabled of [true,false]) {
    const result=await lookup(store,()=>{throw Error('unexpected transport');},{env:{LOOKUP_LOG:enabled}});
    assert.equal(result.calls.length,0);
    assert.equal(result.done,1);
    assert.equal(result.result.headers['Cache-Control'],'no-store');
    assert.deepEqual(result.logs,enabled?['[SpotifyLyrics] 歌词响应 HTTP 404 已有查询进行中，保留原响应']:[]);
  }
});
for (const system of ['iOS','macOS']) for(const [locale,artists] of [['en-GB',original],['zh-TW',local]]) {
  for (const failQQ of [true,false]) test(system+' '+locale+' duet entry, verified '+(failQQ?'NetEase after QQ failure':'QQ')+' and warm replay',async()=>{
    const input=batchOf([envelope(track({artists}))],48000);
    const {store,body}=invoke(batch,input,{system});
    assert.equal(extendedTracks(body).records[0].hasLyrics,true);
    checkCard(invoke(scroll,cards(credits,d(1,d(5,new Uint8Array()))),{system,store}).body,[credits]);
    const provider=catalog({failQQ,publicReply:()=>{throw Error('timeout');}});
    const out=await lookup(store,provider.sourceReply,{system,locale});
    verify(out);
    assert.deepEqual(provider.attempts,failQQ?[['qq',terms],['netease',terms],'25653003']:[['qq',terms],qqOriginal.songmid]);
    assert.deepEqual(identity(store).artists,artists);
    const warm=await lookup(store,provider.sourceReply,{system,locale});
    verify(warm);assert.equal(warm.calls.length,0);
  });
  test(system+' '+locale+' cold lyrics request uses only public metadata even with synthetic private request headers',async()=>{
    const provider=catalog({failQQ:true});
    const out=await lookup(new Map(),provider.sourceReply,{system,locale});
    verify(out);
    assert.deepEqual(provider.attempts,['embed',['qq',terms],['netease',terms],'25653003']);
    assert.equal(out.calls[0].options.headers['Accept-Language'],'zh-CN');
  });
}
test('a settled locale timeout gets at most one serial retry for arbitrary localized credits',async()=>{
  const {store}=invoke(single,track({artists:['Test Artist One','Test Artist Two']}));
  let count=0;
  const provider=catalog({publicReply:()=>{if(!count++)throw Error('request timed out');return embed();}});
  const out=await lookup(store,provider.sourceReply);
  verify(out);
  assert.deepEqual(provider.attempts,['embed','embed',['qq',terms],qqOriginal.songmid]);
  for(const {options} of out.calls.slice(0,2)) assert.ok(options.timeout>0 && options.timeout<=1.2);
  assert.deepEqual(identity(store).artists,['Test Artist One','Test Artist Two']);
});
test('no persistent negative lookup after failing public metadata, no retries on account errors, rate limits or bad content',async()=>{
  for(const status of [0,401,403,429,503,200]) {
    const {store}=invoke(single,track({artists:['Test Artist One','Test Artist Two']}));
    const provider=catalog({publicReply:()=>{if(!status)throw Error('timeout');return {status,body:'{}'};}});
    const out=await lookup(store,provider.sourceReply,{env:{FALLBACK_PROVIDER:'qq'}});
    assert.equal(out.result.status,undefined);
    assert.equal(provider.attempts.filter(a=>a==='embed').length,status?1:2);
    assert.equal(out.maxActive,1);
    assert.ok(!JSON.parse(store.get(key)).entries.some(e=>e.value?.missing || e.key.includes('miss:')));
  }
});
test('invalid artist roster never falls back to a first-name guess',async()=>{
  const {store}=invoke(single,track({artists:['Jay Chou','Cindy']}));
  const provider=catalog({publicReply:()=>({status:503,body:''}),expected:'傻笑 周杰伦 Cindy'});
  const out=await lookup(store,provider.sourceReply,{env:{FALLBACK_PROVIDER:'qq'}});
  assert.equal(out.result.status,undefined);
  assert.ok(!provider.attempts.includes(qqOriginal.songmid));
});
test('a repaired card never substitutes lyrics on denied requests or rewrites a synced native lyric',async()=>{
  const {store}=invoke(batch,batchOf([envelope(track())]));
  checkCard(invoke(scroll,cards(credits),{store}).body,[credits]);
  for(const [status,body] of [[401,Buffer.alloc(0)],[403,Buffer.alloc(0)],[429,Buffer.alloc(0)],
      [200,d(1,n(13,1))],[200,d(1,wire([n(1,1),d(2,wire([n(1,42),s(2,'测试文字')]))]))]]) {
    const result=await lookup(store,()=>{throw Error('unexpected transport');},{status,body});
    assert.equal(result.calls.length,0);
    assert.equal(result.result.status,undefined);
    assert.deepEqual(result.bytes,Buffer.from(body));
  }
});

for (const [mode,cap] of [['standard',64000],['compact',32000]]) {
  test(mode+' large playback batches do not evict recent lyrics or the first identity',async()=>{
    const {store}=invoke(single,track());
    const options={env:{MEMORY_MODE:mode}};
    const source=catalog();
    verify(await lookup(store,source.sourceReply,options));
    const entries=Array.from({length:100},(_,i)=>{
      const other=String(i+1).padStart(22,'0'),bytes=track();
      bytes.set(Buffer.from(base62Hex(other),'hex'),2);
      return envelope(bytes,200,'spotify:track:'+other);
    });
    const out=invoke(batch,batchOf(entries,48000),{...options,store});
    assert.equal(extendedTracks(out.body).records.filter(r=>r.hasLyrics).length,100);
    const warm=await lookup(store,source.sourceReply,options);
    verify(warm);assert.equal(warm.calls.length,0);
    assert.ok(store.get(key).length<=cap);
    assert.ok(JSON.parse(store.get(key)).entries.some(e=>e.key==='meta:'+'1'.padStart(22,'0')));
  });
}

// Reviewed, hash-pinned modules from an installed desktop client, with UI and
// transport mocked. They decide whether to issue the second request and parse
// its reply. No third-party module source or lyric body goes into this repository.
const desktop=packagedModules({optional:true});
const desktopOnly={skip:!desktop && 'No reviewed local Spotify desktop build'};
for (const [locale,artists,failQQ] of [['en-GB',original,false],['zh-TW',local,true]]) {
  test('installed Mac lyric hook requests and parses the Surge '+locale+' duet fallback',desktopOnly,async()=>{
    const provider=catalog({failQQ}),store=new Map(),system='macOS';
    const h=desktopHarness(desktop,{uri,
      metadataBody:r=>{
        assert.equal(r.host+r.path,'https://spclient.wg.spotify.com/'+single);
        const input={...metadata,artist:artists.map(name=>({name})),has_lyrics:false};
        const output=invoke(single,JSON.stringify(input),{system,store,type:json});
        const body=JSON.parse(Buffer.from(output.body));
        assert.deepEqual(body,{...input,has_lyrics:true});
        return body;
      },
      lyricBody:async r=>{
        assert.equal(r.query.format,'json');
        const requestUrl=r.host+r.path+'?'+new URLSearchParams(r.query);
        const out=await lookup(store,provider.sourceReply,{system,locale,format:'json',requestUrl});
        assert.equal(out.done,1);assert.equal(out.result.status,200);
        const body=JSON.parse(out.bytes);
        assert.deepEqual(body.lyrics.previewLines,[]);
        return body;
      }});
    const result=await h.settle();
    assert.deepEqual(h.errors(),[]);
    assert.equal(h.requests.length,2);
    assert.equal(result.error,false);
    assert.equal(result.data.hasLyrics,true);
    assert.deepEqual(Array.from(result.data.lyrics,row=>row.start),[1000,4000]);
    assert.deepEqual(provider.attempts,failQQ?[['qq',terms],['netease',terms],'25653003']:[['qq',terms],qqOriginal.songmid]);
    assert.deepEqual(identity(store).artists,artists);
  });
}
