import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import {gzipSync} from 'node:zlib';
import {createSurgeModule,surgeDefaults,writeLocalSurgePackage} from './surge-module.mjs';
import {surgeArgument} from './translation-host.mjs';

const root=new URL('../',import.meta.url), modulePath='Surge/script/SpotifyLyrics.sgmodule';
const profile=readFileSync(new URL(modulePath,root),'utf8');
const track='0000000000000000000001';
const uri='spotify:track:'+track;
const endpoint={
  lyrics:'color-lyrics/v2/track/'+track+'/image/https%3A%2F%2Fimage.test%2Fart?format=protobuf',
  track:'metadata/4/track/'+'1'.repeat(32)+'?market=US',
  scroll:'scrollsita/v1/scroll/spotify%3Atrack%3a'+track,
  batch:'extended-metadata/v0/extended-metadata',
  custom:'user-customization-service/v1/customize',
  boot:'bootstrap/v1/bootstrap',
  context:'context-resolve/v1/spotify:playlist:'+track,
  autoplay:'context-resolve/v1/autoplay',
  state:'connect-state/v1/devices/abcdefghijklmnop',
};
const requestURL=path=>'https://spclient.wg.spotify.com/'+path;
const compiled=name=>new vm.Script(readFileSync(new URL('build/current-runtime/runtime/Surge/script/SpotifyLyrics.'+name+'.js',root),'utf8'));
const entry=compiled('Entry'), request=compiled('Request');
function rules(text,platform) {
  return text.split('\n').filter(line=>line.startsWith('SpotifyLyrics-')).flatMap(line=>{
    const marker=/\s+#!(IOS|MACOS)-ONLY$/.exec(line);
    if (marker && marker[1]!==platform) return [];
    const value=line.slice(line.indexOf(' = ')+3,marker?.index);
    return [Object.fromEntries(value.split(',').map(option=>{
      const equal=option.indexOf('=');
      return [option.slice(0,equal),option.slice(equal+1)];
    }))];
  });
}
function invoke(script,{url,method='GET',headers={},response,system='iOS',settings={}}) {
  const done=[],store=new Map();
  script.runInNewContext({
    $request:{url,method,headers},$response:response,$environment:{system,'surge-version':'6.0.0'},
    $argument:surgeArgument({...surgeDefaults,...settings}),
    $persistentStore:{read:key=>store.get(key),write:(value,key)=>store.set(key,value)},
    $done:result=>done.push(result),
  });
  assert.equal(done.length,1);
  return done[0];
}

test('Surge module exposes the preserved defaults and one request script with no body access',()=>{
  assert.equal(profile,createSurgeModule());
  const declaration=profile.split('\n').find(line=>line.startsWith('#!arguments='));
  assert.deepEqual(Object.fromEntries(declaration.slice(12).split(',').map(pair=>pair.split(':'))),surgeDefaults);
  for (const platform of ['IOS','MACOS']) {
    const [r,...others]=rules(profile,platform).filter(rule=>rule.type==='http-request');
    assert.deepEqual(others,[]);
    assert.equal(r.engine,platform==='IOS'?'webview':'jsc');
    if (platform==='IOS') {
      const automatic=rules(profile,platform).filter(rule=>rule.type.startsWith('http-'));
      assert.equal(automatic.length,5);
      assert.ok(automatic.every(rule=>rule.engine==='webview'));
    }
    assert.equal(r['requires-body'],undefined);
    assert.equal(r.argument.slice(1,-1),Object.keys(surgeDefaults).map(key=>key+'={{{'+key+'}}}').join('&'));
    const match=new RegExp(r.pattern);
    for (const [kind,path] of Object.entries(endpoint)) assert.equal(match.test(requestURL(path)),true,kind);
  }
});

test('Surge metadata describes the module functions and all declared settings',()=>{
  const lines=profile.split('\n');
  const overview=lines.find(line=>line.startsWith('#!desc='));
  for (const feature of ['同步补词','简体中文曲名','Spotify 显示语言不变','歌词翻译','手机正文限量','Mac 逐行双语','HTTPS 解密']) assert.ok(overview.includes(feature),feature);

  const help=lines.find(line=>line.startsWith('#!arguments-desc=')).split('　').slice(1);
  const documented=help.map((item,index)=>{
    const match=/^(\d+)\. ([^（]+)（([A-Z_]+)，默认 ([^）]+)）(.+)$/u.exec(item);
    assert.ok(match,item);
    assert.equal(Number(match[1]),index+1);
    assert.match(match[2],/\p{Script=Han}/u);
    assert.match(match[5],/\p{Script=Han}/u);
    return [match[3],match[4]];
  });
  assert.equal(documented.length,Object.keys(surgeDefaults).length);
  assert.deepEqual(Object.fromEntries(documented),surgeDefaults);
});

test('Surge iPhone and Mac select one bounded binary response per Spotify route',()=>{
  const mobile=rules(profile,'IOS').filter(rule=>rule.type==='http-response');
  const desktop=rules(profile,'MACOS').filter(rule=>rule.type==='http-response');
  for (const [kind,path] of Object.entries(endpoint)) {
    for (const host of ['spclient.wg.spotify.com','gew2-spclient.spotify.com:443']) {
      const url='https://'+host+'/'+path;
      for (const [platform,available] of [['IOS',mobile],['MACOS',desktop]]) {
        const hits=available.filter(rule=>new RegExp(rule.pattern).test(url));
        assert.equal(hits.length,1,`${platform} ${url}`);
        const [match]=hits;
        assert.equal(match['requires-body'],'true','a Surge 404 can only be replaced with body access');
        assert.equal(match['binary-body-mode'],'true');
        assert.equal(match.engine,'webview');
        const size=platform==='MACOS'?(kind==='lyrics'?262144:131072):['batch','context','autoplay'].includes(kind)?98304:(['lyrics','track','scroll'].includes(kind)?64000:32000);
        assert.equal(Number(match['max-size']),size);
      }
    }
  }
  for (const r of [...mobile,...desktop]) {
    const match=new RegExp(r.pattern);
    for(const path of Object.values(endpoint)) {
      assert.equal(match.test('https://spclient.wg.spotify.com.example.com/'+path),false);
      assert.equal(match.test('https://accounts.spotify.com/'+path),false);
    }
    assert.equal(match.test(requestURL('audio/example')),false);
  }
});

test('Surge request keeps compression and format negotiation while revalidating lyric entries',()=>{
  const headers={'Accept-Encoding':'gzip, br','If-None-Match':'old','If-Modified-Since':'old',Accept:'application/json','X-Retain':'1'};
  const out=invoke(request,{url:requestURL(endpoint.lyrics.replace('format=protobuf','format=json')),headers}).headers;
  assert.equal(out['Accept-Encoding'],'gzip, br');
  assert.equal(out.Accept,'application/json');
  assert.equal(out['Cache-Control'],'no-cache');
  assert.equal(out['If-None-Match'],undefined);
  assert.equal(out['If-Modified-Since'],undefined);
  assert.equal(out['X-Retain'],'1');
  for(const path of [endpoint.context,endpoint.autoplay,endpoint.state]) assert.equal(invoke(request,{url:requestURL(path),headers}).headers,undefined);
  assert.equal(invoke(request,{url:requestURL(endpoint.lyrics),method:'HEAD',headers}).headers,undefined);
  assert.equal(invoke(request,{url:requestURL(endpoint.lyrics),headers:{...headers,'x-verselyrics-internal':'1'}}).headers,undefined);
});

test('Surge startup limits use the bytes supplied by the host, including decompressed replies',()=>{
  const state={player_state:{track:{uri,metadata:{has_lyrics:'false'}}}};
  const input=extra=>Buffer.from(JSON.stringify({...state,extra:'x'.repeat(extra)}));
  const run=(bytes,system)=>{
    const response={status:200,body:new Uint8Array(bytes),headers:{
      'Content-Type':'application/json','Content-Encoding':'gzip','Content-Length':String(gzipSync(bytes).length),
    }};
    return invoke(entry,{url:requestURL(endpoint.state),method:'PUT',response,system});
  };
  const small=input(1000),large=input(32000);
  assert.equal(JSON.parse(Buffer.from(run(small,'iOS').body)).player_state.track.metadata.has_lyrics,'true');
  assert.equal(run(large,'iOS').body,undefined);
  assert.equal(JSON.parse(Buffer.from(run(large,'macOS').body)).player_state.track.metadata.has_lyrics,'true');
});

test('both Surge platforms preserve the Spotify app language on intercepted requests',()=>{
  for(const system of ['iOS','macOS']) {
    for(const languages of [{'accept-language':'en-GB,en;q=0.9'},{'Accept-Language':'zh-TW,ja;q=0.8'},{}]) {
      const headers={...languages,Authorization:'synthetic','Accept-Encoding':'gzip'};
      for(const [name,path] of Object.entries(endpoint)) {
        const method=name==='state'?'PUT':['batch','autoplay'].includes(name)?'POST':'GET';
        const r=invoke(request,{url:requestURL(path),method,headers,system});
        if(['context','autoplay','state'].includes(name)) { assert.equal(r.headers,undefined); continue; }
        const actual=Object.entries(r.headers).filter(([key])=>key.toLowerCase()==='accept-language');
        assert.deepEqual(actual,Object.entries(languages),system+' '+name);
        assert.equal(r.headers.Authorization,'synthetic');
        assert.equal(r.headers['Accept-Encoding'],'gzip');
        assert.equal(r.headers['Cache-Control'],'no-cache');
        assert.equal(r.url,undefined);
        assert.equal(r.body,undefined);
      }
      assert.equal(invoke(request,{url:requestURL(endpoint.track),headers,system,settings:{FALLBACK_PROVIDER:'off'}}).headers,undefined);
    }
  }
});

test('local Surge package resolves every script relative to the profile directory and copies pinned bytes',()=>{
  const stage=mkdtempSync(join(tmpdir(),'spotify-surge6-package-'));
  try {
    writeLocalSurgePackage(stage);
    const local=readFileSync(join(stage,'SpotifyLyrics.sgmodule'),'utf8');
    assert.equal(local,profile.replace(/https:\/\/raw\.githubusercontent\.com\/hhhoratioxu\/Spotify-Plugin\/[0-9a-f]{40}\/Surge\/script\//g,'script/SpotifyLyricsSurge6/'));
    for (const platform of ['IOS','MACOS']) for (const script of rules(local,platform)) {
      const path=script['script-path'];
      assert.match(path,/^script\/SpotifyLyricsSurge6\/SpotifyLyrics\.(?:Entry\.|Request\.)?js$/);
      const name=path.split('/').at(-1);
      assert.deepEqual(readFileSync(join(stage,path)),readFileSync(new URL('Surge/script/'+name,root)));
    }
  } finally {
    rmSync(stage,{recursive:true,force:true});
  }
});
