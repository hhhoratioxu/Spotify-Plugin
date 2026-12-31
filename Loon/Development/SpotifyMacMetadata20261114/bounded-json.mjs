// Bound work before JSON.parse, reject duplicate members even when escaped,
// and record only the outermost offsets needed to preserve untouched bytes.
export function boundedJSON(input,maxNodes=32768) {
  if (typeof input!=='string'||input.length>262144) throw Error('json-limit');
  if (!Number.isInteger(maxNodes)||maxNodes<1||maxNodes>32768) throw Error('structure-limit');
  let i=0,nodes=0;
  const members=Object.create(null);
  function white() {
    while (i<input.length) {
      const c=input.charCodeAt(i);
      if (c!==32 && c!==9 && c!==10 && c!==13) return;
      i++;
    }
  }
  function string(key) {
    if (input.charCodeAt(i)!==34) throw Error('string');
    const start=i++;
    let escaped=false;
    while (i<input.length) {
      const c=input.charCodeAt(i++);
      if (c===34) {
        if (!key) return;
        return escaped?JSON.parse(input.slice(start,i)):input.slice(start+1,i-1);
      }
      if (c<32) throw Error('control');
      if (c===92) {
        escaped=true;
        // JSON.parse checks escapes. Step over the quoted character here
        // so an escaped quote cannot terminate this token.
        i++;
      }
    }
    throw Error('unterminated');
  }
  function value(depth) {
    if (depth>32 || ++nodes>maxNodes) throw Error('structure-limit');
    white();
    const c=input.charCodeAt(i);
    if (c===123) {
      i++; white();
      if (input.charCodeAt(i)===125) { i++; return; }
      const keys=new Set();
      while (true) {
        const key=string(true);
        if (keys.has(key)) throw Error('duplicate');
        keys.add(key);
        white();
        if (input.charCodeAt(i++)!==58) throw Error('colon');
        white();
        const at=i;
        value(depth+1);
        if (depth===0) members[key]=[at,i];
        white();
        const separator=input.charCodeAt(i++);
        if (separator===125) return;
        if (separator!==44) throw Error('comma');
        white();
      }
    }
    if (c===91) {
      i++; white();
      if (input.charCodeAt(i)===93) { i++; return; }
      while (true) {
        value(depth+1);
        white();
        const separator=input.charCodeAt(i++);
        if (separator===93) return;
        if (separator!==44) throw Error('comma');
      }
    }
    if (c===34) return string(false);
    if (input.startsWith('true',i) || input.startsWith('null',i)) { i+=4; return; }
    if (input.startsWith('false',i)) { i+=5; return; }
    if (!(c===45 || c>=48 && c<=57)) throw Error('number');
    // Find the end without allocating a substring or testing a regular
    // expression for every number. JSON.parse validates the full grammar.
    i++;
    while (i<input.length) {
      const n=input.charCodeAt(i);
      if (!(n>=48 && n<=57 || n===45 || n===43 || n===46 || n===69 || n===101)) break;
      i++;
    }
  }
  white();
  if (input[i]!=='{') throw Error('root');
  value(0); white();
  if (i!==input.length) throw Error('trailing');
  return {doc:JSON.parse(input),members};
}
