// Runs the real player and the real bridge page in headless Chrome or Edge, and watches the page title.
// The bridge's public hostname is mapped to a local HTTPS server, so nothing goes online.
// It can't show that Deadlock's older built-in browser behaves the same.
// It uses its own port and settings folder, so a player you have open is left alone.
// Usage: node tests/chain.e2e.js <LyricLock.exe>      (about 40 seconds)
const { spawn, execFileSync } = require('node:child_process');
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
const bridge = new URL(config.bridgeUrl);
const PORT = 38918;
const page = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const html = page.replaceAll(':' + config.port, ':' + PORT);
const helperExe = path.resolve(process.argv[2]);
const browserExe = ['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const openssl = ['C:/Program Files/Git/mingw64/bin/openssl.exe'].find((p) => fs.existsSync(p)) || 'openssl';
const HTTPS_PORT = 38443, DEBUG_PORT = 38933;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-lyrics-e2e-'));

let helper, browser, server;
const startHelper = () => { helper = spawn(helperExe, ['--demo', '--port', String(PORT), '--data', path.join(temp, 'data')], { stdio: 'ignore' }); };

function ask(options) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: '/v1/state', ...options }, (res) => {
      let body = ''; res.on('data', (d) => (body += d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    r.on('error', reject); r.end();
  });
}
async function until(what, ms, check) {
  const start = Date.now();
  while (Date.now() - start < ms) { try { const v = await check(); if (v) return v; } catch {} await sleep(50); }
  throw new Error('timed out: ' + what);
}
// Records every title as the game would see it: DLL2|seq|kind|{JSON}
const titles = [];
let call;
async function watchTitles() {
  const target = await until('browser opens', 15000, async () =>
    (await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json()).find((p) => p.type === 'page' && p.url.startsWith(bridge.origin)));
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (socket.onopen = r));
  let id = 0;
  const waiting = new Map();
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { waiting.get(m.id)?.(m.result); return; }
    if (m.method !== 'Runtime.bindingCalled') return;
    const [, seq, kind, json] = /^DLL2\|(\d+)\|(\w+)\|(.*)$/s.exec(m.params.payload) || [];
    if (kind) titles.push({ seq: +seq, kind, ...JSON.parse(json) });
  };
  call = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); socket.send(JSON.stringify({ id, method, params })); });
  await call('Runtime.enable');
  await call('Page.enable');
  await call('Runtime.addBinding', { name: 'seenTitle' });
  await call('Page.addScriptToEvaluateOnNewDocument', { source:
    "new MutationObserver(() => { if (document.title !== self.lastTitle) seenTitle(self.lastTitle = document.title); }).observe(document, { childList: true, subtree: true, characterData: true });" });
  await call('Page.reload');
}
const last = (...kinds) => titles.findLast((t) => kinds.includes(t.kind));
const line = () => { const t = last('show', 'hide'); return t?.kind === 'show' ? t.text : ''; };

async function main() {
  assert.ok(page.split(`http://127.0.0.1:${config.port}`).length === 3, 'bridge page and config.json use the same port');

  assert.ok(await ask({}).then(() => false, () => true), `port ${PORT} is already in use`);
  startHelper();
  const Origin = bridge.origin;
  await until('helper starts', 10000, async () => (await ask({ headers: { Origin } })).status === 200);

  const good = await ask({ headers: { Origin } });
  assert.equal(good.headers['access-control-allow-origin'], Origin);
  const state = JSON.parse(good.body);
  assert.equal(state.v, 2);
  assert.ok(state.lines.length > 5);
  assert.equal(JSON.parse((await ask({ path: '/v1/state?have=demo', headers: { Origin } })).body).lines, null);
  for (const [name, options] of Object.entries({
    'no origin': {},
    'other site': { headers: { Origin: 'https://evil.example' } },
    'lookalike site': { headers: { Origin: Origin + '.evil.example' } },
    'null origin': { headers: { Origin: 'null' } },
    'rebound host': { headers: { Origin, Host: 'evil.example:' + PORT } },
    'localhost name': { headers: { Origin, Host: 'localhost:' + PORT } },
  })) {
    const r = await ask(options);
    assert.equal(r.status, 403, name);
    assert.equal(r.body, '', name);
    assert.equal(r.headers['access-control-allow-origin'], undefined, name);
  }
  assert.equal((await ask({ method: 'POST', headers: { Origin } })).status, 405);
  assert.equal((await ask({ path: '/', headers: { Origin } })).status, 404);
  assert.equal((await ask({ path: '/v1/mouse' })).status, 403, 'mouse, no origin');
  assert.equal((await ask({ path: '/v1/mouse', headers: { Origin: 'https://evil.example' } })).status, 403, 'mouse, other site');
  const pre = await ask({ method: 'OPTIONS', headers: { Origin } });
  assert.equal(pre.headers['access-control-allow-private-network'], 'true');
  const listening = execFileSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8' }).split('\n')
    .filter((l) => l.includes(':' + PORT + ' ') && /LISTENING/.test(l));
  assert.equal(listening.length, 1);
  assert.ok(listening[0].includes('127.0.0.1:' + PORT), listening[0]);
  console.log('ok  helper answers only the bridge page, on loopback only');

  execFileSync(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=' + bridge.hostname,
    '-keyout', path.join(temp, 'key.pem'), '-out', path.join(temp, 'cert.pem')], { stdio: 'ignore' });
  server = https.createServer({ key: fs.readFileSync(path.join(temp, 'key.pem')), cert: fs.readFileSync(path.join(temp, 'cert.pem')) },
    (req, res) => { const hit = req.url === bridge.pathname; res.writeHead(hit ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(hit ? html : ''); });
  await new Promise((r) => server.listen(HTTPS_PORT, '127.0.0.1', r));

  browser = spawn(browserExe, ['--headless=new', '--no-first-run', '--ignore-certificate-errors', '--user-data-dir=' + path.join(temp, 'profile'),
    `--remote-debugging-port=${DEBUG_PORT}`, `--host-resolver-rules=MAP ${bridge.hostname}:443 127.0.0.1:${HTTPS_PORT}`, config.bridgeUrl], { stdio: 'ignore' });
  await watchTitles();
  await until('page connects', 15000, () => last('show') || last('hide')?.text === 'gap');
  const song = last('song');
  assert.deepEqual([song.title, song.artist, song.length, song.playing], ['Paper Boats', 'The Harbour', 50000, true]);
  assert.ok(song.hue >= 0 && song.hue < 12);
  assert.deepEqual(last('prefs').prefs, {});
  console.log('ok  page passes on the song, and starts with no saved look');

  // Compare what the page shows with what the helper's clock says should be showing.
  const expected = (ms) => state.lines.filter((l) => l.t <= ms).pop()?.text || '';
  const seen = new Set();
  let checks = 0;
  const compare = async (ms) => {
   for (const end = Date.now() + ms; Date.now() < end;) {
    const before = JSON.parse((await ask({ path: '/v1/state?have=demo', headers: { Origin } })).body).positionMs;
    const text = line();
    const after = JSON.parse((await ask({ path: '/v1/state?have=demo', headers: { Origin } })).body).positionMs;
    // 150 ms of slack either side of a change
    const allowed = [before - 150, before, after, after + 150].map(expected);
    if (after >= before) { assert.ok(allowed.includes(text), `at ${before} ms: got "${text}", expected "${allowed}"`); checks++; }
    if (text) seen.add(text);
    await sleep(60);
   }
  };
  await compare(20000);
  assert.ok(titles.every((t, i) => i === 0 || t.seq === titles[i - 1].seq + 1), 'no title was missed or repeated');
  console.log(`ok  page matched the helper's clock within 150 ms in ${checks} checks, ${seen.size} different lines, ${titles.length} titles`);

  // Swaying with the mouse: only once it is asked for, and never at the cost of a lyric.
  assert.ok(!titles.some((t) => t.kind === 'mouse'), 'no mouse unless wanted');
  const follow = (prefs) => call('Runtime.evaluate', { expression: `location.hash = ${JSON.stringify(encodeURIComponent(JSON.stringify({ n: Math.random(), prefs })))}` });
  await follow({ mouse: 100 });
  await until('mouse arrives', 3000, () => last('mouse'));
  let from = titles.length;
  await sleep(4000);
  const mouse = titles.slice(from).filter((t) => t.kind === 'mouse');
  assert.ok(mouse.length > 60, `only ${mouse.length} mouse titles in 4 s`);
  const xs = mouse.map((t) => t.x);
  const range = Math.max(...xs) - Math.min(...xs);
  assert.ok(range > 1100 && range < 1300, 'range ' + range);
  await compare(8000); // lyrics stay on time meanwhile
  await follow({ mouse: 0 });
  await sleep(300); from = titles.length; await sleep(500);
  assert.ok(!titles.slice(from).some((t) => t.kind === 'mouse'), 'stops when turned off');
  console.log(`ok  mouse movement passes through ${Math.round(mouse.length / 4)} times a second, only when wanted, with lyrics on time`);

  // The menu saves its choices by changing the part of the address after #, which must not reload the page.
  const setHash = (message) => call('Runtime.evaluate', { expression: `location.hash = ${JSON.stringify(encodeURIComponent(JSON.stringify(message)))}` });
  await setHash({ n: 1, prefs: { size: 120, sync: 2000 }, songSync: 500 });
  await sleep(700);
  const ahead = JSON.parse((await ask({ path: '/v1/state?have=demo', headers: { Origin } })).body).positionMs + 2500;
  assert.ok([ahead - 200, ahead, ahead + 200].map(expected).includes(line()), `sync moves the lines: at ${ahead} ms got "${line()}", expected "${expected(ahead)}"`);
  titles.length = 0;
  await call('Page.reload');
  await until('saved look comes back', 5000, () => last('prefs')?.songSync === 500);
  assert.deepEqual(last('prefs').prefs, { size: 120, sync: 2000 });
  console.log('ok  look and sync are saved, and survive a restart');

  await until('a line is showing', 20000, () => line());
  helper.kill();
  const killed = Date.now();
  await until('page gives up', 9000, () => last('show', 'hide').text.startsWith('no player'));
  console.log(`ok  helper killed: page hid after ${((Date.now() - killed) / 1000).toFixed(1)} s ("${last('hide').text}")`);
  startHelper();
  const restarted = Date.now();
  await until('page recovers', 12000, () => line());
  console.log(`ok  helper restarted: lines back after ${((Date.now() - restarted) / 1000).toFixed(1)} s`);
}

main().catch((error) => { console.error('FAILED', error.message); process.exitCode = 1; }).finally(async () => {
  if (helper) helper.kill();
  if (browser) try { execFileSync('taskkill', ['/PID', String(browser.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
  if (server) { server.closeAllConnections(); server.close(); }
  await sleep(500);
  try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch {}
});
