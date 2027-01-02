import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const root = 'Shadowrocket/script/';
const moduleText = read(root + 'Spotify.sgmodule');
const pins = JSON.parse(read('provenance/shadowrocket-spotify.json'));
const sha = text => createHash('sha256').update(text).digest('hex');
const parse = (s, sep) => Object.fromEntries(s.split(',').map(pair => {
  const i = pair.indexOf(sep);
  assert.ok(i > 0, pair);
  return [pair.slice(0, i), pair.slice(i + 1)];
}));
const defaults = parse(moduleText.match(/^#!arguments=(.+)$/m)[1], ':');
function config(overrides = {}) {
  const args = {...defaults, ...overrides};
  const text = moduleText.replace(/\{\{\{(\w+)\}\}\}/g, (_, key) => {
    assert.ok(Object.hasOwn(args, key), key);
    return args[key];
  });
  const section = name => text.split('[' + name + ']\n')[1].split('\n\n')[0].trim().split('\n');
  const urls = section('Rule').filter(line => line.startsWith('URL-REGEX,')).map(line => {
    const [, pattern, action] = line.split(',');
    return [new RegExp(pattern), action];
  });
  const headers = section('Header Rewrite').map(line => {
    const [, pattern, action] = line.match(/^http-request (\S+) (.+)$/);
    return {pattern: new RegExp(pattern), action};
  });
  const scripts = section('Script').map(line => {
    const [name, data] = line.split(' = ');
    return {name, ...parse(data, '=')};
  });
  return {
    section, scripts,
    local: url => urls.find(([re]) => re.test(url))?.[1],
    strip: url => headers.some(h => h.pattern.test(url)),
    headerActions: url => headers.filter(h => h.pattern.test(url)).map(h => h.action),
    hooks: url => scripts.filter(s => new RegExp(s.pattern).test(url))
  };
}
const profile = config();
const hosts = ['spclient.wg.spotify.com', 'gew4-spclient.spotify.com'];
const host = 'https://' + hosts[1] + ':443/';
const cases = [
  ['browsita/v1/browse', 'spot-NoSearchAd.js'],
  ['casita/v1/home/default', 'spot-NoHomeAd.js'],
  ['scrollsita/v2/scroll/spotify:track:abc', 'spot-NoScrollAd.js'],
  ['bootstrap/v1/bootstrap', 'spot-proto-ev3.js'],
  ['user-customization-service/v1/customize', 'spot-proto-ev3.js'],
  ['remote-config-resolver/v3/configuration', 'spot-proto-ev3.js'],
  ['nebula/v1/configuration/attributes', 'spot-proto-ev3.js']
];

test('Spotify Shadowrocket pins every script, its original bytes and the MIT notice', () => {
  assert.match(pins.revision, /^[a-f0-9]{40}$/);
  assert.equal(pins.repository, 'hhhoratioxu/Spotify-Plugin');
  const prefix = 'https://raw.githubusercontent.com/' + pins.repository + '/' + pins.revision + '/' + root + 'Spotify/';
  assert.equal(profile.scripts.length, 4);
  assert.deepEqual(new Set(profile.scripts.map(s => s['script-path'])), new Set(Object.keys(pins.scripts).map(file => prefix + file)));
  for (const script of profile.scripts) {
    assert.equal(script.type, 'http-response');
    assert.equal(script['requires-body'], '1');
    assert.equal(script['binary-body-mode'], '1');
    assert.equal(script['max-size'], '4194304');
    assert.equal(script.timeout, '10');
  }
  for (const [file, pin] of Object.entries(pins.scripts)) {
    const code = read(root + 'Spotify/' + file);
    assert.equal(sha(code), pin.sha256);
    assert.ok(code.includes(pins.upstream + ' @ ' + pins.upstreamRevision));
    const original = code.split('// Upstream ' + file + '\n')[1];
    assert.equal(sha(original.slice(0, original.lastIndexOf('\n})('))), pin.upstreamSha256);
  }
  assert.equal(sha(read(root + 'Spotify/LICENSE')), '5568c5423ab11386c365ed012b08f5488344ff22b6f48889bd01b376d1f986ff');
});

test('only Spotify UDP 443 and aet are blocked at host level, only spclient is decrypted', () => {
  assert.deepEqual(profile.section('Rule').filter(l => !l.startsWith('URL-REGEX,')), [
    'AND,((DOMAIN-SUFFIX,spotify.com),(PROTOCOL,UDP),(DST-PORT,443)),REJECT-NO-DROP',
    'DOMAIN,aet.spotify.com,REJECT'
  ]);
  const names = ' = %APPEND% spclient.wg.spotify.com, *-spclient.spotify.com';
  assert.deepEqual(profile.section('MITM'), ['hostname' + names]);
  assert.deepEqual(profile.section('General'), ['force-http-engine-hosts' + names]);
});

test('both host forms, ports, query strings, header removal and local replies match the source', () => {
  for (const h of hosts) for (const port of ['', ':443']) {
    const base = 'https://' + h + port + '/';
    for (const [path, file] of cases) for (const query of ['', '?a=b&c=d']) {
      const url = base + path + query;
      const hooks = profile.hooks(url);
      assert.equal(hooks.length, 1, url);
      assert.equal(hooks[0]['script-path'].split('/').pop(), file);
      assert.equal(profile.strip(url), /^(bootstrap|user-customization-service|remote-config-resolver|nebula)\//.test(path));
      assert.equal(profile.local(url), undefined);
    }
    for (const path of ['ads', 'ads/foo', 'ad-logic/foo', 'ad-logic?slot=1', 'ad-on-app-open', 'v2/ad-on-app-open', 'premium-marketing/upsellOffer']) {
      assert.equal(profile.local(base + path), 'REJECT');
    }
    assert.equal(profile.local(base + 'gabo-receiver-service/v3/events'), 'REJECT-200');
    assert.equal(profile.local(base + 'pendragon'), 'REJECT-DICT');
    assert.equal(profile.local(base + 'pam-view-service/a'), h === hosts[0] ? undefined : 'REJECT-DICT');
  }
});

test('unrelated hosts, ports, lyrics, metadata and playback URLs are untouched', () => {
  for (const base of ['https://api.spotify.com/', 'https://gew4-spclient.spotify.com.example.org/', 'http://spclient.wg.spotify.com/', 'https://spclient.wg.spotify.com:8443/']) {
    for (const path of [...cases.map(([p]) => p), 'ads/x', 'pendragon', 'gabo-receiver-service']) {
      assert.deepEqual(profile.hooks(base + path), []);
      assert.equal(profile.local(base + path), undefined);
      assert.equal(profile.strip(base + path), false);
    }
  }
  for (const path of ['color-lyrics/v2/track/abc', 'metadata/4/track/123', 'connect-state/v1/devices/abc', 'other?next=/ad-on-app-open', 'nebula/v1/configuration/other', 'adsense/test', 'v1/customize-other', 'user-customization-service/v1/customize-prefs', 'bootstrap/v1/bootstrap/track']) {
    assert.deepEqual(profile.hooks(host + path), []);
    assert.equal(profile.local(host + path), undefined);
    assert.equal(profile.strip(host + path), false);
  }
});

test('three independent filters and the podcast switch keep their defaults across 16 combinations', () => {
  assert.deepEqual(defaults, {discovery_match: '^', membership_match: '^', ai_dj_match: '^', hide_podcast_recs: 'false', check_config: 'false'});
  const filters = ['discovery_match', 'membership_match', 'ai_dj_match'];
  const paths = ['watch-feed-entrypoints/v1/discovery-from-seed', 'pam-view-service/v1', 'playlist/37i9dQZF1EYkqdzj48dyYq'];
  for (let i = 0; i < 16; i++) {
    const args = {hide_podcast_recs: String(!!(i & 8))};
    filters.forEach((key, j) => { if (i & (1 << j)) args[key] = '(?!)'; });
    const c = config(args);
    paths.forEach((path, j) => assert.equal(c.local(host + path), i & (1 << j) ? undefined : 'REJECT-DICT'));
    assert.equal(c.hooks(host + cases[1][0])[0].argument, args.hide_podcast_recs);
  }
});

// Small synthetic protobuf messages. No client, account or network is required.
function field(n, ...items) {
  const bytes = Buffer.concat(items.map(s => Buffer.from(s)));
  assert.ok(bytes.length < 128);
  const key = n * 8 + 2;
  const tag = key < 128 ? [key] : [(key & 127) | 128, key >> 7];
  return Buffer.concat([Buffer.from([...tag, bytes.length]), bytes]);
}
function run(path, response, options = {}) {
  const url = host + path;
  const script = (options.profile || profile).hooks(url)[0];
  const code = read(root + 'Spotify/' + script['script-path'].split('/').pop());
  const calls = [];
  runInNewContext(code, {
    Uint8Array, ArrayBuffer, console: {log() {}}, $prefs: {}, $task: {},
    $request: {url, headers: {}, method: options.method ?? (path.startsWith('nebula') ? 'GET' : 'POST')},
    $notification: {post: (...args) => options.notices?.push(args)},
    $response: response, $argument: options.arg ?? script.argument, $done: data => calls.push(data)
  }, {timeout: 2000});
  assert.equal(calls.length, 1);
  assert.deepEqual(Object.keys(calls[0]), calls[0].body ? ['body'] : []);
  return calls[0].body ? Buffer.from(calls[0].body) : null;
}
test('home removes ads and preserves podcasts by default, with an opt-in for the main feed only', () => {
  const section = (name, id) => field(1, field(1, 's|' + name), field(id, 'a'));
  const ad = section('brand-ad', 20), podcast = section('podcast-recs-b', 4), music = section('mix', 3);
  const input = field(1, music, ad, podcast);
  const body = Uint8Array.from(input).buffer;
  const url = cases[1][0] + '?foo=1';
  assert.deepEqual(run(url, {status: 'HTTP/2 200 OK', body}), field(1, music, podcast));
  assert.deepEqual(run(url, {status: '200', body}, {arg: 'true'}), field(1, music));
  assert.deepEqual(run('casita/v1/home/podcast-chip', {status: 200, body}, {arg: 'true'}), field(1, music, podcast));
});
test('search and scroll remove their ad fields while preserving unrelated bytes', () => {
  const tile = field(1, 'music'), promoted = field(1, 'aet.spotify.com');
  const body = field(1, tile, promoted);
  assert.deepEqual(run(cases[0][0], {statusCode: 200, bodyBytes: [...body]}), field(1, tile));
  const scroll = field(1, tile, field(30, 'a'));
  assert.deepEqual(run(cases[2][0], {status: 200, body: scroll}), field(1, tile, field(1000, 'a')));
});
test('all four configuration paths accept binary payloads and status lines', () => {
  const attr = field(1, field(1, 'type'), field(2, field(4, 'free')));
  const customize = field(1, field(3, attr));
  const bootstrap = field(2, field(1, field(1, customize)));
  const conf = field(1, field(1, 'fixture'), [16, 1], field(3, field(1, field(1, 'scope'), field(2, 'key')), field(3, [8, 1])), [32, 1]);
  for (const [i, body] of [bootstrap, customize, conf, attr].entries()) {
    const result = run(cases[3 + i][0] + '?q=abc', {status: 'HTTP/1.1 200 OK', body});
    assert.ok(result && result.length > body.length, cases[3 + i][0]);
  }
});
test('empty, oversized, malformed and non-200 payloads pass through exactly once', () => {
  const oversized = new Uint8Array(4194305);
  for (const [path] of cases) {
    for (const body of [null, '', 'text', oversized, new Uint8Array(), Uint8Array.of(10,255)]) {
      assert.equal(run(path, {status: 200, body}), null);
    }
    for (const status of [204, 304, 401, 500]) assert.equal(run(path, {status, body: field(30, 'a')}), null);
  }
});

test('configuration hooks and cache rewrites use the same bounded paths', () => {
  for (const path of [...cases.slice(3).map(([path]) => path), 'v1/customize']) {
    for (const suffix of ['', '/', '?v=2', '/?v=2']) {
      const url = host + path + suffix;
      assert.deepEqual(profile.hooks(url).map(h => h.name), ['Spotify-Protobuf']);
      assert.deepEqual(profile.headerActions(url), [
        'header-del if-none-match', 'header-del if-modified-since', 'header-replace Accept-Encoding identity'
      ]);
    }
  }
  const attr = field(1, field(1, 'type'), field(2, field(4, 'free')));
  const body = field(1, field(3, attr));
  const response = {status: 200, body};
  const expected = run(cases[4][0], response);
  assert.ok(expected?.length > body.length);
  assert.deepEqual(run('v1/customize/?version=1', response), expected);
  assert.equal(run('v1/customize', response, {method: 'GET'}), null);
});

test('GET and POST resolver bodies agree and metadata remains byte-identical around the payload', () => {
  const url = 'remote-config-resolver/v3/configuration/';
  const body = field(1, field(1, 'id'), [16, 1], field(3, field(1, field(1, 'scope'), field(2, 'key')), field(3, [8, 1])), [32, 1]);
  const post = run(url, {status: 200, body});
  assert.ok(post?.length > body.length);
  const get = data => run(url + '?x=1', {statusCode: '200', body: data}, {method: 'GET'});
  assert.deepEqual(get(body), post);
  const before = field(9, 'before'), after = field(10, 'after');
  assert.deepEqual(get(Buffer.concat([before, body, after])), Buffer.concat([before, post, after]));
  assert.equal(get(Buffer.concat([body, body])), null);
  assert.equal(get(field(1, 'unrecognized')), null);
  assert.equal(run(url, {status: 200, body}, {method: 'DELETE'}), null);
});

test('foreign ArrayBuffers and empty primary views fall back without dropping binary bytes', () => {
  const att = field(1, field(1, 'type'), field(2, field(4, 'free')));
  const feeds = [
    field(1, field(1, 'aet.spotify.com'), field(1, 'keep')),
    field(1, field(1, field(1, 's|brand-ad'), field(20, 'a'))),
    field(1, field(30, 'a')), att
  ];
  const paths = [cases[0][0], cases[1][0], cases[2][0], cases[6][0]];
  for (const [i, body] of feeds.entries()) {
    const expected = run(paths[i], {status: 200, body});
    assert.ok(expected);
    const other = runInNewContext('new Uint8Array(input).buffer', {input: [...body]});
    assert.equal(other instanceof ArrayBuffer, false);
    assert.deepEqual(run(paths[i], {status: 200, body: other}), expected);
    assert.deepEqual(run(paths[i], {status: 200, body: new Uint8Array(0), bodyBytes: other}), expected);
  }
});

test('configuration check is opt-in, local, and excludes URLs, account data and headers', () => {
  const notices = [];
  const path = 'nebula/v1/configuration/attributes/?token=DO-NOT-LOG';
  const body = field(1, field(1, 'type'), field(2, field(4, 'free')));
  const response = {status: 200, body, headers: {'x-unknown':'DO-NOT-LOG'}};
  const result = run(path, response, {notices});
  assert.ok(result);
  assert.equal(notices.length, 0);
  const options = {notices, profile: config({check_config: 'true'})};
  assert.deepEqual(run(path, response, options), result);
  assert.equal(run(path, {status: 304}, options), null);
  assert.equal(run(path, {status: 200, body: 'abc'}, options), null);
  assert.equal(run(path, {status: 200, body: Uint8Array.of(31,139)}, options), null);
  assert.equal(run(path, {status: 200, body: Uint8Array.of(10,255)}, options), null);
  assert.equal(notices.length, 5);
  assert.match(notices[0][1], /200.*已改写/);
  assert.match(notices[1][1], /304.*缓存/);
  assert.match(notices[2][1], /二进制/);
  assert.match(notices[3][1], /gzip/);
  assert.match(notices[4][1], /未识别/);
  assert.doesNotMatch(JSON.stringify(notices), /DO-NOT-LOG|spotify\.com|free|x-unknown|token/);
});
