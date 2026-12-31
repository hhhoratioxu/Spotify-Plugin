// Desktop JavaScriptCore pressure tests for the iOS branch of the compiled
// Surge entry hook. No network, Spotify app or running tunnel is involved.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {join,resolve} from 'node:path';
import {base62Hex,numberField as n,stringField as s,dataField as d,join as wire} from '../src/spotify-lyrics.js';
import {surgeDefaults} from './surge-module.mjs';

if (process.platform!=='darwin') throw Error('Requires macOS JavaScriptCore and the macOS SDK');
const root=fileURLToPath(new URL('../',import.meta.url));
const stage=resolve(process.argv[2]||join(root,'build/current-runtime'));
const script=join(stage,'runtime/Surge/script/SpotifyLyrics.Entry.js');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const scratch=mkdtempSync(join(tmpdir(),'spotify-surge-entry-'));
const runner=join(root,'Loon/Development/SpotifyMobileMemory20261114/footprint-runner.c');
const exe=join(scratch,'probe'),host=join(scratch,'host.js');
const first='3xq7azfdQ3ESaxBDnioxmS',uri='spotify:track:'+first;
const url='https://gue1-spclient.spotify.com/';
const batch='extended-metadata/v0/extended-metadata',scroll='scrollsita/v1/scroll/'+uri;
function item(index) {
  const id=index?String(index).padStart(22,'0'):first;
  const track=wire([d(1,Buffer.from(base62Hex(id),'hex')),s(2,'测试曲目'+index),d(3,s(2,'测试专辑')),
    d(4,wire([d(1,new Uint8Array(16).fill(1)),s(2,'Example One')])),
    d(4,wire([d(1,new Uint8Array(16).fill(2)),s(2,'Example Two')])),n(7,579920),n(18,0)]);
  return d(3,wire([d(1,wire([n(1,200),s(2,'expired')])),s(2,'spotify:track:'+id),
    d(3,wire([s(1,'type.googleapis.com/spotify.metadata.Track'),d(2,track)]))]));
}
function pad(size,body) {
  const prefix=wire([body,d(97,new Uint8Array(size-body.length-5))]);
  assert.equal(prefix.length,size);
  return prefix;
}
const makeBatch=(count,total)=>pad(total,d(2,wire([n(2,10),...Array.from({length:count},(_,i)=>item(i))])));
const card=pad(64000,d(1,wire([d(1,d(4,s(1,uri))),d(1,d(5,new Uint8Array()))])));
const context='context-resolve/v1/'+uri,autoplay='context-resolve/v1/autoplay';
function jsonBatch(count,size,dense=false) {
  const extensionData=Array.from({length:count},(_,i)=>{
    const id=i?String(i).padStart(22,'0'):first;
    return {entityUri:'spotify:track:'+id,header:{statusCode:200},extensionData:{
      '@type':'type.googleapis.com/spotify.metadata.Track',gid:base62Hex(id),name:'Example '+i,
      artist:[{name:'Example One',gid:'1'.repeat(32)},{name:'Example Two',gid:'2'.repeat(32)}],
      ...(dense?{extra:Object.fromEntries(Array.from({length:36},(_,j)=>['data'+j,j]))}:{}),
      duration:289960,album:{name:'Sample'},hasLyrics:false}};
  });
  const text=JSON.stringify({extendedMetadata:[{extensionKind:'TRACK_V4',extensionData}]});
  assert.ok(text.length<=size);
  return Buffer.from(text.padEnd(size));
}
function page(count,size) {
  const tracks=Array.from({length:count},(_,index)=>({
    uri:index?'spotify:track:'+String(index).padStart(22,'0'):uri,
    metadata:{has_lyrics:'false',title:'fixture '+index}
  }));
  const source=JSON.stringify({uri,pages:[{tracks}]});
  assert.ok(source.length<=size);
  return Buffer.from(source.padEnd(size));
}
const cases=[
  ['one-track',batch,makeBatch(1,32000)],
  ['one-track-with-opaque-data',batch,makeBatch(1,98304)],
  ['one-hundred-tracks',batch,makeBatch(100,98304)],
  ['json-batch-100',batch,jsonBatch(100,98304),true],
  ['json-batch-dense',batch,jsonBatch(100,98304,true),true],
  ['json-batch-oversize-bypass',batch,jsonBatch(1,98305)],
  ['card-with-opaque-data',scroll,card],
  ['oversize-bypass',batch,makeBatch(1,98305)],
  ['playlist-48k',context,page(20,48000)],
  ['playlist-300-tracks',context,page(300,98304)],
  ['autoplay-300-tracks-log-on',autoplay,page(300,98304),true],
  ['playlist-oversize-bypass',context,page(1,98305)],
];
function fixture(route,bytes,log) {
  const json=route===context||route===autoplay||route===batch&&bytes[0]===123;
  const method=route===batch||route===autoplay?'POST':'GET';
  const fill=json?32:0;
  // Initialize only the populated prefix. Do not compile 98k number literals
  // into the measured VM just to create a response with opaque zero padding.
  let used=bytes.length;while(used && bytes[used-1]===fill)used--;
  const prefix=Buffer.from(bytes.subarray(0,used)).toString('latin1');
  return `
let __done=false,__hostReturned=false,calls=0,changed=false,sync=false,length=0;
const $argument=${JSON.stringify(new URLSearchParams({...surgeDefaults,LOOKUP_LOG:String(log)}).toString())};
const $environment={system:'iOS'},$persistentStore={read:k=>__sharedRead(k),write:(v,k)=>__sharedWrite(k,v)};
const $request={method:'${method}',url:${JSON.stringify(url+route)},headers:{}};
const $response={status:200,headers:{'Content-Type':'${json?'application/json':'application/x-protobuf'}'},body:new Uint8Array(${bytes.length}).fill(${fill})};
{const raw=${JSON.stringify(prefix)};for(let i=0;i<raw.length;i++)$response.body[i]=raw.charCodeAt(i);}
const $done=out=>{if(__done)throw Error("double completion");__done=true;sync=!__hostReturned;changed=!!out.body;length=out.body?.length||0;};
function __verify(){if(!__done||!sync)throw Error("asynchronous entry");return {changed,sync,length};}
`;
}
try {
  const sdk=execFileSync('xcrun',['--sdk','macosx','--show-sdk-path'],{encoding:'utf8'}).trim();
  execFileSync('clang',['-isysroot',sdk,'-O2','-Wall','-Wextra','-framework','JavaScriptCore',runner,'-o',exe]);
  const rows=[];
  for(const [name,route,body,log=false] of cases) {
    writeFileSync(host,fixture(route,body,log));
    for(const [concurrency,repeats,release] of [[1,1,false],[4,1,false],[8,1,false],[8,5,true]]) {
      const args=[host,script,String(repeats),String(concurrency),'shared',...release?['release-completed']:[]];
      const r=JSON.parse(execFileSync(exe,args,{encoding:'utf8',timeout:30000}));
      assert.equal(r.peakFootprintSupported,true);
      assert.equal(r.maxPendingContexts,0);
      assert.equal(r.totalCalls,0);
      if(!process.argv[2]) assert.equal(r.result.changed,!name.endsWith('oversize-bypass'),name);
      rows.push({name,bytes:body.length,lookupLog:log,concurrency,repeats,releaseCompleted:release,
        changed:r.result.changed,peakFootprintBytes:r.peakFootprintBytes,peakResidentBytes:r.peakResidentBytes,
        elapsedMs:r.milliseconds});
    }
  }
  console.log(JSON.stringify({recordedAt:new Date().toISOString(),platform:'macOS JavaScriptCore '+process.arch,
    scope:'Synthetic iOS entry payloads. Contexts are evaluated sequentially and retained or released as noted. No proxy host, network or real iPhone memory measurement.',
    sha256:sha(readFileSync(script)),runnerSHA256:sha(readFileSync(runner)),
    synchronous:true,transportCalls:0,rows},null,2));
} finally {rmSync(scratch,{recursive:true,force:true});}
