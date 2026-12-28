// Checks that the player starts and stops with the game, using a stand-in program in place of Deadlock.
// Uses invented lines, its own port and its own folder. Usage: node tests/lifecycle.e2e.js <LyricLock.exe>   (about 25 seconds)
const { spawn, execFileSync } = require('node:child_process');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const PORT = 38919;
const exe = path.resolve(process.argv[2]);
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'lyriclock-life-'));
const gameName = 'lyriclockfakegame';
const gameExe = path.join(temp, gameName + '.exe');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const answers = () => new Promise((r) => { const s = net.connect(PORT, '127.0.0.1', () => { s.destroy(); r(true); }); s.on('error', () => r(false)); });
async function until(what, ms, check) {
  const start = Date.now();
  while (Date.now() - start < ms) { if (await check()) return ((Date.now() - start) / 1000).toFixed(1); await sleep(100); }
  throw new Error('timed out: ' + what);
}
// Processes whose parent is the waiting copy we started
const children = (pid) => execFileSync('powershell', ['-NoProfile', '-Command',
  `Get-CimInstance Win32_Process -Filter 'ParentProcessId=${pid}' | ForEach-Object ProcessId`], { encoding: 'utf8' }).split(/\s+/).filter(Boolean).map(Number);

let waiter, game;
const startGame = () => { game = spawn(gameExe, ['-n', '600', '127.0.0.1'], { stdio: 'ignore' }); };
const started = [];

async function main() {
  fs.copyFileSync('C:/Windows/System32/ping.exe', gameExe);
  assert.equal(await answers(), false, `port ${PORT} is already in use`);
  waiter = spawn(exe, ['--wait', '--demo', '--port', String(PORT), '--game', gameName, '--data', path.join(temp, 'data')], { stdio: 'ignore' });
  await sleep(3000);
  assert.equal(await answers(), false);
  assert.equal(waiter.exitCode, null);
  console.log('ok  nothing is open while the game is closed');

  startGame();
  console.log(`ok  opened ${await until('starts with the game', 9000, answers)} s after the game`);
  const [player] = children(waiter.pid);
  started.push(player);

  // The same as choosing Exit in the tray: it stays closed for the rest of this game
  process.kill(player);
  await until('closes', 3000, async () => !(await answers()));
  await sleep(3000);
  assert.equal(await answers(), false);
  console.log('ok  stays closed for this game once you exit it');

  game.kill();
  await sleep(2600);
  startGame();
  await until('starts with the next game', 9000, answers);
  started.push(...children(waiter.pid));
  game.kill();
  console.log(`ok  closed ${await until('stops with the game', 6000, async () => !(await answers()))} s after the game`);
  await until('player process is gone', 5000, () => children(waiter.pid).length === 0);
  assert.equal(waiter.exitCode, null);
  const memory = execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${waiter.pid}).PrivateMemorySize64`], { encoding: 'utf8' });
  console.log(`ok  only the waiting part is left, using ${(memory / 1048576).toFixed(0)} MB`);
}

main().catch((error) => { console.error('FAILED', error.message); process.exitCode = 1; }).finally(async () => {
  for (const p of [game, waiter]) if (p) p.kill();
  for (const pid of started) try { process.kill(pid); } catch {}
  await sleep(500);
  try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch {}
});
