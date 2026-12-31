// Strict ProtoJSON counterpart to extendedTracks. Inspect only TRACK_V4
// extensions with a typed Any and a matching track URI/GID. The bounded JSON
// parser validates syntax and rejects duplicate keys before locating edits.
export function surgeTrackBatch(input,scan,hexFromId,encode) {
  const fail=()=>{throw Error('track-batch-shape');};
  const object=o=>o!==null && typeof o==='object' && !Array.isArray(o);
  function key(o,camel,snake) {
    if (!Object.hasOwn(o,camel)) return snake;
    if (Object.hasOwn(o,snake)) fail();
    return camel;
  }
  const guards=['error','errors','contentAccessStatus','content_access_status','showUpsell','show_upsell','restriction','restrictions'];
  function restricted(o) {
    if (!object(o)) return true;
    for (const k of guards) if (Object.hasOwn(o,k) && !(k.startsWith('restriction') && Array.isArray(o[k]) && !o[k].length)) return true;
    return false;
  }
  function accepted(o,group=false) {
    if (restricted(o)) return false;
    if (!Object.hasOwn(o,'header')) return true;
    const h=o.header;
    if (restricted(h)) return false;
    const code=group?key(h,'providerErrorStatus','provider_error_status'):key(h,'statusCode','status_code');
    return !Object.hasOwn(h,code) || h[code]===0 || h[code]===200;
  }
  function gid(value) {
    if (typeof value!=='string') return '';
    if (/^[0-9a-f]{32}$/.test(value)) return value;
    if (!/^[A-Za-z0-9+/]{21}[AQgw]==$/.test(value)) return '';
    let bits=0,acc=0,out='';
    for(const c of value.slice(0,22)){
      acc=(acc<<6)|'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'.indexOf(c);
      bits+=6;
      if (bits>=8) { bits-=8; out+=((acc>>bits)&255).toString(16).padStart(2,'0'); }
    }
    return out;
  }
  // The root scanner has already validated every token and duplicate key.
  // Find only an immediate member's value. Never reparse the entire array,
  // its enclosing group or each row to get individual flag offsets.
  function space(i) {
    while(i<input.length) {
      const c=input.charCodeAt(i);
      if (c!==32 && c!==9 && c!==10 && c!==13) break;
      i++;
    }
    return i;
  }
  function position(begin,end,field) {
    let depth=0,quote=-1,escaped=false;
    for (let i=begin;i<end;i++) {
      const c=input.charCodeAt(i);
      if (quote>=0) {
        if (c===92) { escaped=true;i++;continue; }
        if (c!==34) continue;
        if (depth===1) {
          const colon=space(i+1);
          if (input.charCodeAt(colon)===58 && (input.slice(quote+1,i)===field ||
              escaped && JSON.parse(input.slice(quote,i+1))===field)) return space(colon+1);
        }
        quote=-1;escaped=false;
      } else if (c===34) quote=i;
      else if(c===123 || c===91) depth++;
      else if(c===125 || c===93) depth--;
    }
    fail();
  }
  // Work only on validated arrays of objects. Preserve unknown fields and
  // 64-bit numbers byte for byte, including fields inside an edited Track.
  function each(items,lo,hi,limit,visit) {
    if (!Array.isArray(items) || items.length>limit || !items.every(object)) fail();
    if (input.charCodeAt(lo)!==91) fail();
    let depth=0,quoted=false,at=0,index=0;
    for(let i=lo+1;index<items.length && i<hi-1;i++) {
      const c=input.charCodeAt(i);
      if (quoted && c===92) { i++; continue; }
      if (c===34) { quoted=!quoted;continue; }
      if (quoted) continue;
      if (c===123 && depth++===0) at=i;
      if (c===125 && --depth===0) visit(items[index++],at,i+1);
    }
    if (index!==items.length) fail();
  }
  const top=scan(input,6144),records=[],seen=new Set();
  const root=key(top.doc,'extendedMetadata','extended_metadata');
  if (restricted(top.doc) || Object.hasOwn(top.doc,'header') && restricted(top.doc.header)) fail();
  const label=s=>typeof s==='string' && s.length<=256 && s.trim() && !/[\u0000-\u001f]/.test(s);
  let visited=0;
  if (!top.members[root]) fail();
  each(top.doc[root],...top.members[root],128,(group,a,b)=>{
    const kind=group[key(group,'extensionKind','extension_kind')];
    if ((kind!=='TRACK_V4' && kind!==10) || !accepted(group,true)) return;
    const list=key(group,'extensionData','extension_data');
    if (!Object.hasOwn(group,list)) return;
    each(group[list],position(a,b,list),b,100,(item,begin,end)=>{
      if (++visited>100) fail();
      if (!accepted(item)) return;
      const ref=item[key(item,'entityUri','entity_uri')],data=key(item,'extensionData','extension_data');
      const track=item[data];
      if (typeof ref!=='string' || !/^spotify:track:[0-9A-Za-z]{22}$/.test(ref) || restricted(track) ||
          track['@type']!=='type.googleapis.com/spotify.metadata.Track') return;
      const id=ref.slice(14);
      if (hexFromId(id)!==gid(track.gid) || !label(track.name) || !Number.isInteger(track.duration) ||
          track.duration<=0 || track.duration>86400000 || !Array.isArray(track.artist) || !track.artist.length ||
          track.artist.length>16 || !track.artist.every(i=>object(i)&&label(i.name)) ||
          Object.hasOwn(track,'album') && !label(track.album?.name)) return;
      if (seen.has(id)) fail();
      seen.add(id);
      const meta={id,title:track.name,duration:track.duration/1000,album:track.album?.name||'',artists:track.artist.map(i=>i.name)};
      if (track.artist.length<=8) {
        const ids=track.artist.map(i=>gid(i.gid));
        if (ids.every(s=>s && !/^0+$/.test(s)) && new Set(ids).size===ids.length) meta.artistGids=ids;
      }
      let flag=key(track,'hasLyrics','has_lyrics');
      const present=Object.hasOwn(track,flag);
      if (present && typeof track[flag]!=='boolean') return;
      const record={meta,hasLyrics:track[flag]===true};
      if (!record.hasLyrics) {
        const offset=position(begin,end,data);
        if (input.charCodeAt(offset)!==123) fail();
        if (present) {
          const p=position(offset,end,flag);
          if (!input.startsWith('false',p)) fail();
          record.edit=[p,p+5,'true'];
        } else {
          if (data==='extensionData') flag='hasLyrics';
          record.edit=[offset+1,offset+1,'"'+flag+'":true,'];
        }
      }
      records.push(record);
    });
  });
  return {records,writeFlags(selected){
    const pieces=[];
    let at=0;
    for(const {edit:[lo,hi,value]} of selected) {
      if (lo<at) fail();
      pieces.push(input.slice(at,lo),value);
      at=hi;
    }
    pieces.push(input.slice(at));
    return encode(pieces.join(''));
  }};
}
