// Shared by the module generator and the three pinned Surge scripts.
// These functions are compiled into the host scripts, not imported at runtime.
export const surgeVersion = '2026.12.31.2';

export function surgeLogging(value) {
  return /^(?:true|1|on|yes)$/i.test(String(value ?? '').trim());
}

// Only the optional module setting supplies a scope. Compare the complete
// case-sensitive ID from the route before recording any diagnostic event.
// The short configuration checksum separates old panel slots when the user
// changes the filter. It is never used to select a song or match a request.
export function surgeScope(env, id) {
  const focus = String(env.LOOKUP_TRACK ?? '').trim();
  if (!focus || /^all$/i.test(focus)) return surgeVersion;
  if (!/^[0-9A-Za-z]{22}$/.test(focus) || (id !== undefined && id !== focus)) return '';
  let value = 0;
  for (let i=0; i<focus.length; i++) value = (Math.imul(value,31) + focus.charCodeAt(i)) >>> 0;
  return surgeVersion + '.' + value.toString(36);
}

// One fixed slot per stage. No URL, identity, response text, headers or
// diagnostic messages are accepted. A failed write must never affect playback.
export function surgeNote(stage, state, code, scope) {
  try {
    if (!scope || !/^[gtbpacl]$/.test(stage) || !/^[qrinkdfu]$/.test(state)) return;
    const status = Number.isInteger(code) && code >= 100 && code <= 599 ? code : 0;
    $persistentStore.write([scope, Date.now(), state, status].join('|'), 'SpotifyLyrics.stage.' + stage);
  } catch {}
}

// User-initiated panel refresh only. The local feature reads do not need
// an external HTTP server, user profile, traffic capture or an API key.
export function surgePanel(env, valid, done) {
  const title = 'SpotifyLyrics · ' + surgeVersion;
  const logging = surgeLogging(env.LOOKUP_LOG);
  const scope = surgeScope(env), focused = scope && scope !== surgeVersion;
  const disabled = env.DISCOVER_MISSING === 'false' || env.FALLBACK_PROVIDER === 'off';
  const names = {g:'启动', t:'单曲', b:'批量', p:'列表', a:'播放状态', c:'卡片', l:'歌词'};
  const states = {q:'仅见请求', r:'保留', i:'已补入口', n:'已有入口', k:'已更新', d:'发现关闭', f:'已补词', u:'查询忙'};
  const now = Date.now(), events = [], flags = {};
  let storage = true, completed = false, timer;
  try {
    for (const key of Object.keys(names)) {
      const slot = 'SpotifyLyrics.stage.' + key;
      const value = $persistentStore.read(slot);
      if (value == null) continue;
      const parts = typeof value === 'string' && value.length <= 64 ? value.split('|') : [];
      const [version, time, state, code] = parts;
      const age = now - Number(time);
      if (!logging || !scope || version !== scope || parts.length !== 4 || !/^\d{13}$/.test(time) ||
          age < 0 || age > 180000 || !Object.hasOwn(states, state) || !/^(?:0|[1-5]\d\d)$/.test(code)) {
        $persistentStore.write(null, slot);
        continue;
      }
      events.push({key,age,state,line:names[key] + (code === '0' ? '' : ' ' + code) + ' ' + states[state]});
    }
  } catch { storage = false; }
  function finish() {
    if (completed) return;
    completed = true;
    if (timer !== undefined && typeof clearTimeout === 'function') clearTimeout(timer);
    const flag = v => v === true ? '开' : v === false ? '关' : '未知';
    const lines = ['脚本 ' + flag(flags.scripting) + ' · HTTPS 解密 ' + flag(flags.mitm) + ' · 日志 ' + flag(logging)];
    let style = 'alert';
    if (flags.scripting === false || flags.mitm === false) lines.push('请检查本机 Surge 的脚本及 HTTPS 解密开关。');
    else if (!valid) lines.push('模块参数无效，请检查歌词源和翻译语言。');
    else if (disabled) lines.push('发现已关闭，请检查 DISCOVER_MISSING 和 FALLBACK_PROVIDER。');
    else if (!logging) {
      style = 'info';
      lines.push('排查时将 LOOKUP_LOG 设为 true，切歌后点刷新。');
    } else if (!scope) lines.push('单曲筛选请填 22 位曲目 ID 或 all，无需粘贴分享链接。');
    else if (!storage) lines.push('无法读取本地状态，请查看脚本日志。');
    else if (!events.length && focused) lines.push('近 3 分钟未见指定歌曲的卡片或歌词请求。请核对曲目 ID，重开 Spotify 再刷新。');
    else if (!events.length) lines.push('近 3 分钟未见匹配请求。请检查脚本下载与 spclient 解密，重开 Spotify 再刷新。');
    else {
      events.sort((a,b)=>a.age-b.age);
      const card = events.find(e=>e.key === 'c'), lyrics = events.find(e=>e.key === 'l');
      const recent = events.filter(e=>e!==card && e!==lyrics).slice(0,2);
      lines.push('近 3 分钟 · 最近 ' + Math.floor(events[0].age/1000) + ' 秒前 · ' + (focused ? '仅指定歌曲' : '可能含预加载歌曲'));
      if (recent.length) lines.push(recent.map(e=>e.line).join(' · '));
      lines.push((card?.line || '未见卡片') + ' · ' + (lyrics?.line || '未见歌词'));
      if (events.some(e=>e.state==='q')) lines.push('若持续仅见请求，检查响应大小与同类脚本。');
      else if (!card && !lyrics) lines.push('仅见播放器数据，尚未触发卡片或歌词。');
      else if (lyrics) style = 'info';
    }
    if (env.NETWORK_MODE === 'cache-only') lines.push('仅缓存模式，未联网补词。');
    if (logging) { try { console.log('[SpotifyLyrics] ' + lines.join(' / ')); } catch {} }
    done({title, content:lines.join('\n'), style});
  }
  if (typeof $httpAPI !== 'function' || typeof setTimeout !== 'function') return finish();
  timer = setTimeout(finish, 1000);
  for (const feature of ['mitm','scripting']) {
    const receive = result => {
      if (completed) return;
      flags[feature] = typeof result?.enabled === 'boolean' ? result.enabled : null;
      if (Object.keys(flags).length === 2) finish();
    };
    try { $httpAPI('GET', '/v1/features/' + feature, {}, receive); }
    catch { receive(); }
  }
}
