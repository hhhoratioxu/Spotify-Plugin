// Syntax/duplicate/work guard plus top-level token locations. No reserialization.
export function boundedJSON(input,maxNodes=32768) {
  if(typeof input!=='string'||input.length>262144)throw Error('json-limit');
  if(!Number.isInteger(maxNodes)||maxNodes<1||maxNodes>32768)throw Error('structure-limit');
  let i=0,nodes=0;const members=Object.create(null);
  const isSpace=c=>c===32||c===9||c===10||c===13;
  const white=()=>{while(i<input.length&&isSpace(input.charCodeAt(i)))i++;};
  // Only keys need to be decoded during the duplicate check. Decode the
  // values once, when JSON.parse materializes the validated document.
  const string=(key=false)=>{
    if(input[i]!=='"')throw Error('string');const start=i++;
    let escapedKey=false;
    while(i<input.length){
      const c=input.charCodeAt(i++);
      if(c===34)return key?(escapedKey?JSON.parse(input.slice(start,i)):input.slice(start+1,i-1)):undefined;
      if(c<32)throw Error('control');
      if(c===92){escapedKey=true;const escaped=input[i++];if(escaped==='u'){if(!/^[0-9a-fA-F]{4}$/.test(input.slice(i,i+4)))throw Error('escape');i+=4;}else if(!'"\\/bfnrt'.includes(escaped||'\u0000'))throw Error('escape');}
    }throw Error('unterminated');
  };
  function value(depth){
    if(depth>32||++nodes>maxNodes)throw Error('structure-limit');white();const start=i,c=input[i];
    if(c==='{'){
      i++;white();const keys=new Set();if(input[i]==='}'){i++;return;}
      while(true){white();const key=string(true);if(keys.has(key))throw Error('duplicate');keys.add(key);white();if(input[i++]!==':')throw Error('colon');white();const at=i;value(depth+1);if(depth===0)members[key]=[at,i];white();const separator=input[i++];if(separator==='}')return;if(separator!==',')throw Error('comma');}
    }
    if(c==='['){i++;white();if(input[i]===']'){i++;return;}while(true){value(depth+1);white();const separator=input[i++];if(separator===']')return;if(separator!==',')throw Error('comma');}}
    if(c==='"'){string();return;}
    for(const token of ['true','false','null'])if(input.startsWith(token,i)){i+=token.length;return;}
    while(i<input.length&&!isSpace(input.charCodeAt(i))&&input[i]!==','&&input[i]!==']'&&input[i]!=='}')i++;
    if(!/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/.test(input.slice(start,i)))throw Error('number');
  }
  white();if(input[i]!=='{')throw Error('root');value(0);white();if(i!==input.length)throw Error('trailing');
  return {doc:JSON.parse(input),members};
}
