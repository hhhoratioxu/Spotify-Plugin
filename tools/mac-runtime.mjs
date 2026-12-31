import {macMetadataEntry} from '../src/mac-metadata.mjs';
import {macTrackStorage} from '../src/mac-network.mjs';
import {macFallbackCompat} from '../Loon/Development/SpotifyMacMetadata20261114/mac-fallback-compat.mjs';
import {candidateCodec} from '../Loon/Development/SpotifyMacMetadata20261114/candidate-codec.mjs';
import {macMetadataCacheRuntime} from './mac-metadata-cache.mjs';
import {macDisplay} from '../Loon/Development/SpotifyMac20261114/mac-display.mjs';

export function macMetadataRuntime(entry,source) {
  return '(function(hostDone){\n'+candidateCodec(131072)+macMetadataEntry.toString()+'\n'+macMetadataCacheRuntime(source)+`
let patched;try{patched=macMetadataEntry($request,$response,nativeArguments(),{settings,utf8Size,utf8,text,scanJSON:boundedJSON,catalogISRC,rememberAvailable:true,remember:macRememberMetadata});}catch{}
if(patched){hostDone(patched);return;}
const $done=hostDone;
`+entry+'\n})($done);\n';
}

export function macNetworkRuntime(lyrics) {
  return '(function(hostStore){\n'+macTrackStorage.toString()+'\nconst $persistentStore=macTrackStorage(hostStore,typeof $request==="undefined"?null:$request?.url);\n'+lyrics+'\n})($persistentStore);\n';
}

export function macLyricsRuntime(lyrics) {
  const body='(function(hostDone){\n'+candidateCodec(262144)+macFallbackCompat.toString()+`
const $done=result=>hostDone(macFallbackCompat($response,result,{utf8Size,utf8,text,scanJSON:boundedJSON,providers:Object.keys(SOURCES)}));
`+lyrics+'\n})($done);\n';
  return macNetworkRuntime(body);
}

export function surgeLyricsRuntime(lyrics) {
  return `(function(hostDone,hostStore){
if (typeof $request === "undefined" || ($request.method && $request.method !== "GET")) { hostDone({}); return; }
const desktop = typeof $environment !== "undefined" && $environment?.system === "macOS";
${macTrackStorage.toString()}
const mobile = typeof $environment !== "undefined" && $environment?.system === "iOS";
const mobileStatus = mobile && typeof $response !== "undefined" ? Number($response?.statusCode ?? $response?.status) || 0 : 0;
const $persistentStore = desktop || mobile ? macTrackStorage(hostStore,$request?.url,mobile ? mobileStatus : undefined) : hostStore;
const $done = desktop ? desktopOutput(hostDone) : hostDone;
function desktopOutput(done) {
${candidateCodec(262144)}
${macDisplay.toString()}
${macFallbackCompat.toString()}
  const codec = {utf8Size,utf8,text,scanJSON:boundedJSON,providers:Object.keys(SOURCES)};
  return output => {
    const response = typeof $response === "undefined" ? null : $response;
    const argument = typeof $argument === "undefined" ? undefined : $argument;
    done(macFallbackCompat(response,macDisplay(response,output,argument,codec),codec));
  };
}
${lyrics}
})($done,$persistentStore);
`;
}
