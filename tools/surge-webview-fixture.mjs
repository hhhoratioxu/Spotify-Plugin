// Offline iOS WKWebView replay. Only test identities and authored placeholder
// text are used. All transport callbacks are local and the host blocks media.
import {readFileSync} from 'node:fs';
import {base62Hex,numberField as n,stringField as s,dataField as b,join as w} from '../src/spotify-lyrics.js';
import {surgeDefaults,surgeVersion} from './surge-module.mjs';
export function webViewFixture() {
const bytes=name=>readFileSync(new URL('../build/current-runtime/runtime/Surge/script/SpotifyLyrics.'+name+'js',import.meta.url),'utf8');
const samples=[
 {title:'千里之外',id:'76fA8sJqN2JGonoyv474Uj',album:'周杰倫2007世界巡迴演唱會',ms:257133,en:['Jay Chou','Fei Yu-ching'],tw:['周杰倫','費玉清'],simple:['周杰伦','费玉清'],qq:'0011wZyw0QhSI7',ne:185733,albumCN:'周杰伦2007世界巡回演唱会',live:true},
 {title:'傻笑',id:'3xq7azfdQ3ESaxBDnioxmS',album:'十二新作',ms:289960,en:['Jay Chou','Cindy Yen'],tw:['周杰倫','袁詠琳'],simple:['周杰伦','袁咏琳'],qq:'003t0fFq4JbjaR',ne:25653003,albumCN:'十二新作'}
];
for(const t of samples){
 t.gid=base62Hex(t.id);t.uri='spotify:track:'+t.id;
 t.pb={};
 for(const locale of ['en','tw']){
  const pb=w([b(1,Buffer.from(t.gid,'hex')),s(2,t.title),b(3,s(2,t.album)),...t[locale].map(a=>b(4,s(2,a))),n(7,t.ms*2)]);
  t.pb[locale]=Buffer.from(b(2,w([n(2,10),b(3,w([s(2,t.uri),b(3,w([s(1,'type.googleapis.com/spotify.metadata.Track'),b(2,pb)]))]))]))).toString('base64');
 }
 t.card=Buffer.from(b(1,w([b(1,b(4,s(1,t.uri))),b(1,b(23,s(1,'spotify:section:0JQ5DB6s3cssW5Bo6cGq21')))]))).toString('base64');
}
return `(function(){
const songCases=${JSON.stringify(samples)};
const origin='https://gae2-spclient.spotify.com:443/';
const defaults=${JSON.stringify(new URLSearchParams({...surgeDefaults,LOOKUP_LOG:true,FETCH_ARTWORK_COLOR:false,TRANSLATION_ENABLED:false}).toString())};
const result={version:${JSON.stringify(surgeVersion)},cases:[],webAPI:typeof TextDecoder==='function'};
const tell=doc=>window.webkit.messageHandlers.fixture.postMessage(doc);
const pane=($request,$response,$environment,$argument,$persistentStore,$done,$httpClient,console)=>{${bytes("Request.")}};
const enter=($request,$response,$environment,$argument,$persistentStore,$done,$httpClient,console)=>{${bytes("Entry.")}};
const lyrics=($request,$response,$environment,$argument,$persistentStore,$done,$httpClient,console)=>{${bytes("")}};
const PB='application/x-protobuf',JSONTYPE='application/json';
const encode=o=>new TextEncoder().encode(JSON.stringify(o));
const decode=x=>new TextDecoder().decode(x);
const binary=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const expect=(p,what)=>{if(!p)throw Error(what)};
async function check(t,locale,mode,format,backup) {
 const language=locale==='en'?'en-GB':'zh-TW',env={system:'iOS',language};
 const configuration=mode==='single'?defaults:defaults.replace('LOOKUP_TRACK=all','LOOKUP_TRACK='+t.id);
 const store=new Map(),mem={read:k=>store.get(k),write:(v,k)=>store.set(k,v)};
 const events=[],logHost={log:x=>events.push(x)};
 const triggered=[];
 const send=(opt,cb)=>{
  expect(!Object.keys(opt.headers||{}).some(k=>/cookie|authorization|token/i.test(k)),'credential');
  const url=new URL(opt.url);const reply=(status,value)=>queueMicrotask(()=>cb(null,{status,headers:{}},JSON.stringify(value)));
  const named=t.title+(t.live?' (Live)':'');
  const want=t.title+' '+t.simple.join(' ');
  if(url.pathname.includes('/soso/')){
   triggered.push('QQ search');expect(url.searchParams.get('w')===want,'QQ query');
   if(backup)return reply(503,{});
   return reply(200,{code:0,data:{song:{list:[{songmid:t.qq,songname:named,interval:Math.floor(t.ms/1000),albumname:t.albumCN,singer:t.simple.map((name,i)=>({name,id:i+1}))}]}}});
  }
  if(url.pathname==='/api/cloudsearch/pc'){
   triggered.push('NE search');expect(new URLSearchParams(opt.body).get('s')===want,'NE query');
   return reply(200,{code:200,result:{songs:[{id:t.ne,name:named,al:{name:t.albumCN},dt:t.ms,ar:t.simple.map((name,i)=>({name,id:i+1}))}]}});
  }
  const mock='[00:01.00]样本测试一\\n[00:04.00]样本测试二';
  if(url.pathname.includes('/lyric/')){expect(url.searchParams.get('songmid')===t.qq,'QQ identity');triggered.push('QQ fixture');return reply(200,{code:0,lyric:mock});}
  if(url.pathname==='/api/song/lyric'){expect(url.searchParams.get('id')===String(t.ne),'NE identity');triggered.push('NE fixture');return reply(200,{code:200,lrc:{lyric:mock}});}
  throw Error('unsupported transport');
 };
 const http={get:send,post:send};
 const req=(path,method='GET',ct=PB)=>({method,url:origin+path,headers:{Accept:ct,'Accept-Language':language,Authorization:'PRIVATE',Cookie:'PRIVATE'}});
 const res=(status,body,type=PB)=>({status,body,headers:{'Content-Type':type}});
 const invoke=(script,request,response)=>new Promise((resolve,reject)=>{
  let count=0;
  try{script(request,response,env,configuration,mem,v=>{if(++count!==1)reject(Error('completed twice'));else resolve(v||{})},http,logHost);}
  catch(e){reject(e)}
 });
 const pre=async r=>{
  const q=await invoke(pane,r,undefined);
  expect(!q.url && (!q.headers||q.headers['Accept-Language']===language),'lang');
  if (q.headers)r.headers=q.headers;
  return r;
 };
 const meta={name:t.title,duration:t.ms,artist:t[locale].map(name=>({name})),gid:t.gid,album:{name:t.album},has_lyrics:false};
 const single=mode==='single',json=mode!=='wire';
 const ip=single?'metadata/4/track/'+t.gid:'extended-metadata/v0/extended-metadata';
 const src=single?encode(meta):json?encode({extendedMetadata:[{extensionKind:'TRACK_V4',extensionData:[{entityUri:t.uri,extensionData:{'@type':'type.googleapis.com/spotify.metadata.Track',...meta}}]}]}):binary(t.pb[locale]);
 const mt=await invoke(enter,await pre(req(ip,single?'GET':'POST')),res(200,src,json?JSONTYPE:PB));
 expect(mt.body&&mt.body.byteLength>0,'metadata');
 if(json)expect(decode(mt.body).includes('"has_lyrics":true'),'metadata edit');
 const card=await invoke(enter,await pre(req('scrollsita/v1/scroll/'+t.uri)),res(200,binary(t.card)));
 expect(card.body && decode(card.body).includes(t.uri),'card');
 const r=await pre(req('color-lyrics/v2/track/'+t.id+'?clientLanguage='+language,'GET',format));
 const reply=await invoke(lyrics,r,res(404,mode==='single'?undefined:new Uint8Array(),format));
 expect(reply.status===200 && !!reply.body,'lyrics '+mode+' '+locale+' '+t.title+' '+events.join('|'));
 expect(decode(reply.body).includes('样本测试一'),'content');
 const count=triggered.length;
 const lyricSlot='SpotifyLyrics.stage.l',success=store.get(lyricSlot);
 expect(success?.endsWith('|f|404'),'HTTP 404 not recorded');
 if(mode!=='single') {
  const other=songCases.find(x=>x.id!==t.id);
  const preloaded=await pre(req('color-lyrics/v2/track/'+other.id+'?clientLanguage='+language));
  const restricted=await invoke(lyrics,preloaded,res(403,undefined,format));
  expect(store.get(lyricSlot)===success && !restricted.body && triggered.length===count,'mixed songs');
 }
 const cached=await invoke(lyrics,r,res(404,new Uint8Array(),format));
 expect(cached.status===200 && cached.body && triggered.length===count,'cache');
 const native=encode({lyrics:{syncType:'LINE_SYNCED',language:'zh',lines:[{words:'原生样本',startTimeMs:'1000',endTimeMs:'4000'}]}});
 const original=await invoke(lyrics,r,res(200,native,JSONTYPE));
 expect(!original.body && triggered.length===count,'original');
 const denied=await invoke(lyrics,r,res(403,new Uint8Array(),format));
 expect(!denied.body && triggered.length===count && !denied.status,'403');
 expect(!/PRIVATE|https:|千里之外|傻笑|样本/.test(events.join('')) && !songCases.some(x=>events.join('').includes(x.id)),'logs');
 result.cases.push({track:t.id,language,mode,format:format===PB?'proto':'json',backup,calls:count,card:card.body.length,status:reply.status,body:btoa(String.fromCharCode(...reply.body)),cached:true,native:true,denied:true,filtered:mode!=='single'});
}
(async()=>{
 for(const t of songCases)for(const locale of ['en','tw'])for(const mode of ['single','wire','typed'])await check(t,locale,mode,mode==='typed'?JSONTYPE:PB,mode==='wire'||locale==='tw');
 tell(result);
})().catch(e=>tell({error:String(e).slice(0,210),at:e.line||0,done:result.cases.length}));
})();void 0;`;
}
