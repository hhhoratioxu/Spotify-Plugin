// Isolated desktop memory model for the three installed Surge scripts together.
// The same synthetic storage is reused across tracks. No Spotify process,
// network, profile, playback or account is involved.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {surgeDefaults} from './surge-module.mjs';
import {runtimeRelease,verifyRuntimeArtifacts} from './runtime-release.mjs';

if(process.platform!=='darwin') throw Error('Requires macOS JavaScriptCore and the macOS SDK');
const root=fileURLToPath(new URL('../',import.meta.url));
const staged=process.argv[2]==='--staged';
const stage=join(root,'build/current-runtime');
const scripts=join(staged?join(stage,'runtime'):root,'Surge/script');
if(!staged)verifyRuntimeArtifacts();
const artifacts=staged?JSON.parse(readFileSync(join(stage,'manifest.json'),'utf8')).artifacts:runtimeRelease.artifacts;
const hashes={};
for (const {path,sha256} of artifacts.filter(item=>item.path.startsWith('Surge/script/'))) {
  const name=path.split('/').at(-1);
  hashes[name]=createHash('sha256').update(readFileSync(join(scripts,name))).digest('hex');
  assert.equal(hashes[name],sha256);
}
assert.equal(Object.keys(hashes).length,3);
const runner=join(root,'Loon/Development/SpotifyMobileMemory20261114/footprint-runner.c');
const scratch=mkdtempSync(join(tmpdir(),'spotify-surge-playback-'));
const exe=join(scratch,'probe'),host=join(scratch,'host.js');
const read=name=>readFileSync(join(scripts,'SpotifyLyrics.'+name+'.js'),'utf8');
function fixture(mode,compact) {
  const config={...surgeDefaults,MEMORY_MODE:compact?'compact':'standard',LOOKUP_LOG:String(mode==='different')};
  return `
var __hostReturned=false,__done=false,calls=0,queue=[],answer,violations=0,completions=0;
const $argument=${JSON.stringify(new URLSearchParams(config).toString())};
const $environment={system:'iOS',language:'en-GB'};
const $persistentStore={read:k=>__sharedRead(k),write:(v,k)=>__sharedWrite(k,v)};
const next=Number(__sharedRead('fixture.seq')||0)+1;
__sharedWrite('fixture.seq',String(next));
const index=${mode==='switch'||mode==='different'?'next':'1'};
const id='0'.repeat(21)+'0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'[index];
const gid=index.toString(16).padStart(32,'0'),url='https://gue1-spclient.spotify.com/';
const title='测试曲目'+index,album='测试专辑',artists=['Jay Chou','Cindy Yen'];
const input={gid,name:title,duration:289960,artist:artists.map((name,i)=>({name,gid:String(i+1).repeat(32)})),album:{name:album},has_lyrics:false};
const request=(path,accept)=>({url:url+path,method:'GET',headers:{Accept:accept,'Accept-Language':'en-GB'}});
const proto='application/x-protobuf';
const runRequest=($request,$done,$response)=>{ ${read('Request')} };
const runEntry=($request,$response,$done)=>{ ${read('Entry')} };
function invoke(request,body,type){
  let result;
  runRequest(request,x=>{if(x.headers?.['Accept-Language']!=='en-GB')violations++});
  runEntry(request,{status:200,headers:{'Content-Type':type},body},x=>{result=x});
  if(!result?.body)throw Error('missing synchronous entry');
  return result.body;
}
const raw=JSON.stringify(input).replace(/[^ -~]/g,c=>'\\\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
const meta=invoke(request('metadata/4/track/'+gid,'application/json'),Uint8Array.from(raw,c=>c.charCodeAt(0)),'application/json');
if(!JSON.parse(String.fromCharCode(...meta)).has_lyrics)throw Error('missing metadata flag');
const card=invoke(request('scrollsita/v1/scroll/spotify:track:'+id,proto),Uint8Array.of(10,4,10,2,42,0),proto);
if(!String.fromCharCode(...card).includes('spotify:track:'+id))throw Error('incorrect card identity');
const $request=request('color-lyrics/v2/track/'+id,proto);
const $response={status:404,headers:{'Content-Type':proto}};
const $done=r=>{if(++completions!==1||queue.length)throw Error('invalid completion');answer=r;__done=true;};
function transport(options,callback){
  ++calls;
  if(queue.length||Object.keys(options.headers||{}).some(k=>/cookie|authorization|token/i.test(k)))violations++;
  queue.push(()=>{
    const target=options.url;
    function send(status,body){callback(null,{status,headers:{}},JSON.stringify(body));}
    if(target.includes('/soso/'))return send(503,{});
    if(target.includes('/api/cloudsearch/pc')){
      if(!options.body.includes(encodeURIComponent(title+' 周杰伦 袁咏琳')))violations++;
      return send(200,{code:200,result:{songs:[{id:index,name:title,dt:289000,al:{name:album},
        ar:[{name:'周杰伦',id:6452},{name:'袁咏琳',id:10355}]}]}});
    }
    if(target.includes('/api/song/lyric?')){
      const lines=Array.from({length:80},(_,i)=>'['+String(Math.floor(i/20)).padStart(2,'0')+':'+String((i%20)*3).padStart(2,'0')+'.00]测试文字第'+i+'行');
      return send(200,{code:200,lrc:{lyric:lines.join('\\n')}});
    }
    if(target==='https://open.spotify.com/embed/track/'+id)return send(404,{});
    violations++;send(404,{});
  });
}
const $httpClient={get:transport,post:transport};
function __step(){if(queue.length)queue.shift()();}
function __verify(){
  const coalesced=answer?.status!==200 && calls===0 && answer?.headers?.['Cache-Control']==='no-store';
  if(!__done||violations||!coalesced && (answer?.status!==200 || !answer?.body || answer.body.length<1000))
    throw Error('invalid lookup result '+[answer?.status,calls,violations,answer?.body?.length].join('/'));
  return {coalesced,outputBytes:answer?.body?.length||0,cacheChars:(__sharedRead('VerseLyrics.v1.cache')||'').length};
}
`;
}
try {
  const sdk=execFileSync('xcrun',['--sdk','macosx','--show-sdk-path'],{encoding:'utf8'}).trim();
  execFileSync('clang',['-isysroot',sdk,'-O2','-Wall','-Wextra','-framework','JavaScriptCore',runner,'-o',exe]);
  const rows=[];
  for (const compact of [false,true]) for(const [mode,count,repeats,release] of [
    ['cold',1,1,true],['warm',1,40,true],['switch',1,40,true],
    ['duplicates',8,1,true],['duplicates',8,1,false],
    ['different',2,1,true],['different',8,1,true],['different',8,1,false]
  ]) {
    writeFileSync(host,fixture(mode,compact));
    const args=[host,join(scripts,'SpotifyLyrics.js'),String(repeats),String(count),'shared',...release?['release-completed']:[]];
    const r=JSON.parse(execFileSync(exe,args,{encoding:'utf8',timeout:30000}));
    const slots=mode==='different'?2:1;
    assert.equal(r.peakFootprintSupported,true);assert.equal(r.maxPendingContexts,slots);
    assert.equal(r.coalesced,count-slots);assert.ok(r.result.cacheChars<=(compact?32000:64000));
    if(mode==='different')assert.ok(r.totalCalls>=6 && r.totalCalls<=8);
    if(mode==='warm'||mode==='duplicates')assert.equal(r.totalCalls,4);
    if(mode==='switch')assert.ok(r.totalCalls>=2*repeats && r.totalCalls<=4*repeats);
    rows.push({mode,compact,count,repeats,releaseCompleted:release,
      peakFootprintBytes:r.peakFootprintBytes,peakResidentBytes:r.peakResidentBytes,elapsedMs:r.milliseconds,
      maxPendingContexts:r.maxPendingContexts,coalesced:r.coalesced,syntheticCalls:r.totalCalls,cacheChars:r.result.cacheChars});
  }
  console.log(JSON.stringify({recordedAt:new Date().toISOString(),platform:'macOS JavaScriptCore '+process.arch,
    scope:'Synthetic iOS branch, request and entry scripts plus the lyric script in each context. QQ 503, successful NetEase search, 80 authored test rows, unavailable artwork. Separate sequential, duplicate and distinct 404 bursts. The distinct tests enable logging. Excludes actual WebView, VPN host, iPhone, UI and network.',
    runtimeCommit:staged?null:runtimeRelease.revision,hashes,runnerSHA256:createHash('sha256').update(readFileSync(runner)).digest('hex'),rows},null,2));
}finally{rmSync(scratch,{recursive:true,force:true});}
