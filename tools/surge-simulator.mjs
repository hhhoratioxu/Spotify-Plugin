// Run explicitly on a Mac with Xcode and an installed iOS Simulator runtime,
// e.g. node tools/surge-simulator.mjs 27.3 [--memory]. Only a temporary private
// device set is touched. No Spotify, Surge, permissions, playback, or network.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {fields,parseDocument} from '../src/spotify-lyrics.js';
import {surgeVersion} from './surge-module.mjs';
import {webViewFixture} from './surge-webview-fixture.mjs';

const [version,option,...rest]=process.argv.slice(2);
const arch={arm64:'arm64',x64:'x86_64'}[process.arch];
if (process.platform!=='darwin' || !arch || !/^\d{2}\.\d+(?:\.\d+)?$/.test(version) ||
    Number(version.split('.')[0])<18 || option && option!=='--memory' || rest.length) {
  throw Error('Expected an installed iOS Simulator version (18.0 or newer) on macOS and optional --memory');
}
const root=fileURLToPath(new URL('../',import.meta.url));
const scratch=mkdtempSync(join(tmpdir(),'spotify-simulator-'));
const directory=join(scratch,'devices'),app=join(scratch,'Replay.app');
const run=(cmd,args,opts={})=>execFileSync(cmd,args,{cwd:root,encoding:'utf8',timeout:120000,...opts}).trim();
const sim=(...args)=>run('xcrun',['simctl','--set',directory,...args]);
const bundle='org.horatio.spotifylyrics.offline.replay';
const digest=path=>createHash('sha256').update(readFileSync(join(root,path))).digest('hex');

function validate(report) {
  assert.equal(report.error,undefined);
  assert.equal(report.version,surgeVersion);
  assert.equal(report.webAPI,true);
  assert.equal(report.cases.length,12);
  const keys=new Set();
  for (const c of report.cases) {
    keys.add([c.track,c.language,c.mode].join('/'));
    const body=Buffer.from(c.body,'base64'),json=c.format==='json';
    assert.deepEqual(parseDocument(body,json?'application/json':'application/x-protobuf').words,['样本测试一','样本测试二']);
    const times=json ? JSON.parse(body).lyrics.lines.map(x=>Number(x.startTimeMs)) :
      fields(fields(body).find(f=>f.number===1).payload).filter(f=>f.number===2)
        .map(f=>fields(f.payload).find(x=>x.number===1).value);
    assert.deepEqual(times,[1000,4000]);
    assert.equal(c.status,200);
    assert.ok(c.cached && c.native && c.denied && c.card>0);
    assert.equal(c.filtered,c.mode!=='single');
    delete c.body;
    c.startsMs=times;
  }
  assert.equal(keys.size,12);
}

let id;
try {
  mkdirSync(app);
  mkdirSync(directory);
  const scripts=['SpotifyLyrics.Request.js','SpotifyLyrics.Entry.js','SpotifyLyrics.js'];
  const hashes=Object.fromEntries(scripts.map(name=>[name,digest('build/current-runtime/runtime/Surge/script/'+name)]));
  const data={CFBundleIdentifier:bundle,CFBundleExecutable:'Replay',CFBundleName:'Replay',CFBundleVersion:'1',
    CFBundleShortVersionString:'1.0',CFBundlePackageType:'APPL',CFBundleSupportedPlatforms:['iPhoneSimulator'],
    MinimumOSVersion:'18.0',UIDeviceFamily:[1,2],LSRequiresIPhoneOS:true,UILaunchScreen:{},
    UIApplicationSceneManifest:{UIApplicationSupportsMultipleScenes:false,UISceneConfigurations:{
      UIWindowSceneSessionRoleApplication:[{UISceneClassName:'UIWindowScene',UISceneConfigurationName:'Offline',UISceneDelegateClassName:'Smoke'}]}}};
  writeFileSync(join(app,'probe.js'),webViewFixture());
  run('plutil',['-convert','binary1','-o',join(app,'Info.plist'),'-'],{input:JSON.stringify(data)});
  run('xcrun',['--sdk','iphonesimulator','clang','-target',arch+'-apple-ios18.0-simulator','-O2','-fobjc-arc',
    '-framework','UIKit','-framework','WebKit','-framework','Foundation','-framework','CoreGraphics',
    '-o',join(app,'Replay'),'tools/SurgeReplay.m']);
  run('codesign',['-s','-','--force',app]);
  const runtime='com.apple.CoreSimulator.SimRuntime.iOS-'+version.replaceAll('.','-');
  const selected=JSON.parse(sim('list','runtimes','-j')).runtimes.find(x=>x.identifier===runtime && x.isAvailable);
  assert.ok(selected,'Requested iOS Simulator runtime is not installed');
  const created=sim('create','SpotifyLyricsTestOnly','com.apple.CoreSimulator.SimDeviceType.iPhone-16',runtime);
  assert.match(created,/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i);
  id=created;
  sim('bootstatus',id,'-b');
  sim('install',id,app);
  const report=join(sim('get_app_container',id,bundle,'data'),'Documents','report.json');
  sim('launch',id,bundle);
  for (let i=0;i<150 && !existsSync(report);i++) await delay(200);
  assert.ok(existsSync(report),'WKWebView replay timed out');
  const webview=JSON.parse(readFileSync(report,'utf8'));
  sim('terminate',id,bundle);
  validate(webview);
  const result={recordedAt:new Date().toISOString(),platform:'iOS '+version+' Simulator (iPhone 16) '+arch,
    build:selected.buildversion,scope:'Local WKWebView, synthetic responses, no Spotify client, actual Surge or physical iPhone.',hashes,webview};
  if (option==='--memory') {
    const env={...process.env,SPOTIFYLYRICS_SIMULATOR:id,SPOTIFYLYRICS_SIMULATOR_SET:directory};
    const probe=(name,...args)=>JSON.parse(run(process.execPath,['tools/surge-'+name+'-memory.mjs',...args],{env,timeout:300000}));
    result.entry=probe('entry');
    result.playback=probe('playback','--staged');
    assert.deepEqual(result.playback.hashes,hashes);
    assert.equal(result.entry.sha256,hashes['SpotifyLyrics.Entry.js']);
  }
  for (const name of scripts) assert.equal(hashes[name],digest('build/current-runtime/runtime/Surge/script/'+name));
  console.log(JSON.stringify(result,null,2));
} finally {
  if (id) {
    try { sim('shutdown',id); } finally { sim('delete',id); }
  }
  rmSync(scratch,{recursive:true,force:true});
}
