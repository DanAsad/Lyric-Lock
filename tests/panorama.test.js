// Runs the mod's scripts against a small fake of the Panorama API. This checks our logic, not the game.
// Usage: node --test tests/panorama.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const script = (name) => fs.readFileSync(path.join(__dirname, '../mod/panorama/scripts', name), 'utf8');
const layout = fs.readFileSync(path.join(__dirname, '../mod/panorama/layout/hud_screen_effects_low_health.xml'), 'utf8');
// In the order the layout loads them
const sources = [...layout.matchAll(/scripts\/(\w+)\.vjs_c/g)].map((m) => script(m[1] + '.js'));

function makePanel(id, parent, classes) {
  const p = {
    id, parent: null, kids: [], classes: classes || [], valid: true, style: {},
    IsValid: () => p.valid,
    BHasClass: (c) => p.classes.includes(c),
    GetParent: () => p.parent,
    GetChildCount: () => p.kids.length,
    GetChild: (i) => p.kids[i],
    SetParent(next) {
      if (p.parent) p.parent.kids.splice(p.parent.kids.indexOf(p), 1);
      p.parent = next; next.kids.push(p);
    },
    MoveChildBefore(child, before) {
      p.kids.splice(p.kids.indexOf(child), 1);
      p.kids.splice(p.kids.indexOf(before), 0, child);
    },
    FindChildTraverse(want) {
      for (const k of p.kids) { if (k.id === want) return k; const f = k.FindChildTraverse(want); if (f) return f; }
      return null;
    },
    AddClass(c) { if (!p.classes.includes(c)) p.classes.push(c); },
    SetHasClass(c, on) { p.RemoveClass(c); if (on) p.AddClass(c); },
    RemoveClass(c) { p.classes = p.classes.filter((x) => x !== c); },
    RemoveAndDeleteChildren() { p.kids.forEach(kill); p.kids = []; },
    SetURL(url) { p.urls = (p.urls || []).concat(url); },
    SetPanelEvent(name, fn) { p[name] = fn; },
    DeleteAsync() { kill(p); if (p.parent) p.parent.kids.splice(p.parent.kids.indexOf(p), 1); },
  };
  if (parent) p.SetParent(parent);
  return p;
}
function kill(p) { p.valid = false; p.kids.forEach(kill); }

function makeHud() {
  const hud = makePanel('Hud', null);
  const core = makePanel('', hud, ['HudCore']);
  makePanel('PingIndicator', core);
  const gameplay = makePanel('gameplay_hud', core);
  makePanel('CitadelHudHeroShop', core);
  const lowHealth = makePanel('low_health_screen_effect', makePanel('gameplay_hud_alive', gameplay));
  // The game makes this one after it has loaded our script.
  const addEscapeMenu = () => {
    const escape = makePanel('EscapeMenu', hud);
    const list = makePanel('SubOptions', makePanel('', escape));
    makePanel('', list, ['FeedbackRow']); makePanel('', list, ['SettingsRow']); makePanel('quit', list);
    return escape;
  };
  return { hud, core, addEscapeMenu, lowHealth };
}

function load(context) {
  const queue = [], logs = [];
  let now = 0;
  // Runs everything due in the next few seconds, in order.
  const advance = (seconds) => {
    const end = now + seconds;
    for (;;) {
      queue.sort((a, b) => a.at - b.at);
      if (!queue.length || queue[0].at > end) break;
      const job = queue.shift();
      now = job.at;
      job.fn();
    }
    now = end;
  };
  const $ = {
    GetContextPanel: () => context,
    // As in the game: a panel only gets our stylesheet if it is created somewhere under our own layout.
    CreatePanel: (type, parent, id) => {
      let owner = parent;
      while (owner && owner !== context) owner = owner.parent;
      return Object.assign(makePanel(id, parent), { type, styled: owner === context });
    },
    Schedule: (s, fn) => queue.push({ at: now + Math.max(s, 1 / 60), fn }), // 0 means the next frame
    RegisterEventHandler: (event, panel, fn) => { assert.equal(event, 'HTMLTitle'); panel.onTitle = fn; },
    Msg: (m) => logs.push(m),
    DispatchEvent: (...a) => logs.push('event ' + a.join(' ')),
  };
  const FakeDate = function () { this.getTime = () => 1e12 + now * 1000; };
  const game = {};
  for (const source of sources) new Function('$', 'Date', 'globalThis', source)($, FakeDate, game);
  return { logs, game, advance, step: () => advance(3), pending: () => queue.length };
}
const roots = (core) => core.kids.filter((k) => k.id === 'DLLyricsRoot');

test('places one non-interactive label under the gameplay HUD', () => {
  const { core, lowHealth } = makeHud();
  load(lowHealth);
  assert.equal(roots(core).length, 1);
  const ids = core.kids.map((k) => k.id);
  assert.ok(ids.indexOf('DLLyricsRoot') < ids.indexOf('gameplay_hud'));
  assert.equal(roots(core)[0].hittest, false);
  assert.equal(roots(core)[0].hittestchildren, false);
  const holder = roots(core)[0].kids[0];
  assert.equal(holder.kids.length, 2);
  const check = (p) => { assert.equal(p.hittest, false); p.kids.forEach(check); };
  check(roots(core)[0]);
  assert.equal(lowHealth.kids.length, 0);
});

test('loading twice does not duplicate', () => {
  const { core, lowHealth } = makeHud();
  load(lowHealth); load(lowHealth);
  assert.equal(roots(core).length, 1);
});

test('rebuilds once if the panel is destroyed', () => {
  const { core, lowHealth } = makeHud();
  const s = load(lowHealth);
  roots(core)[0].DeleteAsync();
  s.step(); s.step();
  assert.equal(roots(core).length, 1);
});

test('waits for the HUD, then attaches', () => {
  const lowHealth = makePanel('low_health_screen_effect', null);
  const s = load(lowHealth);
  s.step();
  assert.equal(s.logs.filter((l) => l.includes('waiting')).length, 1);
  const { core } = makeHud();
  lowHealth.SetParent(core);
  s.step();
  assert.equal(roots(core).length, 1);
});

test('stops when its own layout is gone', () => {
  const { lowHealth } = makeHud();
  const s = load(lowHealth);
  kill(lowHealth);
  s.step();
  assert.equal(s.pending(), 0);
});

function connected(prefs) {
  const { hud, core, addEscapeMenu, lowHealth } = makeHud();
  const s = load(lowHealth);
  const escape = addEscapeMenu();
  s.advance(3.1);
  const [holder, , bridge] = roots(core)[0].kids;
  const [a, b] = holder.kids.map((anchor) => anchor.kids[0]);
  const used = (p) => !!p.text; // spare ones are empty
  const rows = (block) => block.kids[0].kids.filter((r) => r.kids[1].kids.some(used));
  // A row holds a line of glows, one for each word, and a line of letters.
  const glows = (block) => rows(block).flatMap((r) => r.kids[0].kids.filter(used));
  const letters = (block) => rows(block).flatMap((r) => r.kids[1].kids.filter(used));
  const words = glows;
  const isIn = (p) => p.style.color !== '#00000001' && Number(p.style.opacity) > 0; // drawn in a colour you can see
  const out = (block) => !rows(block).length || block.classes.includes('Out');      // leaving, or gone
  const lit = (block) => letters(block).filter(isIn).length;
  const line = (row, kind, pad) => row.kids[kind].kids.filter(used).map((w) => w.text.replace('\u00a0', ' ') + (parseFloat(w.style.marginRight) > parseFloat(pad) + 1 ? ' ' : '')).join('');
  const text = (block) => rows(block).map((r) => {
    assert.equal(line(r, 0, '-24px'), line(r, 1, '-16px'), 'letters and glows match');
    return line(r, 0, '-24px');
  }).join('/');
  const current = () => [a, b].filter((x) => words(x).length && !out(x));
  let seq = 0;
  const raw = (t) => { bridge.onTitle(bridge, t); s.advance(0.08); }; // until the first letter has started
  const send = (kind, data) => raw(`DLL2|${++seq}|${kind}|${JSON.stringify(data)}`);
  const at = (block, pattern) => Number(pattern.exec(block.parent.style.transform)[1]);
  const c = {
    ...s, hud, core, escape, root: roots(core)[0], holder, a, b, bridge, lowHealth, rows, words, letters, isIn, out, lit, text, raw, send,
    show: (words, hold = 3000, hue = null) => send('show', { hold, hue, text: words }),
    hide: (why) => send('hide', { text: why }),
    prefs: (p, songSync = 0) => send('prefs', { prefs: p && { look: 3, ...p }, songSync }),
    shown: () => current().length === 1 && lit(current()[0]) > 0 && text(current()[0]),
    sizes: (block) => words(block).map((w) => parseInt(w.style.fontSize)),
    x: (block) => at(block, /translate3d\((-?[\d.]+)px/),
    y: (block) => at(block, /px, (-?[\d.]+)px, /),
    z: (block) => at(block, /, (-?[\d.]+)px\)/),
    turn: (block) => at(block, /rotateY\((-?[\d.]+)deg/),
    opacity: (block) => Number(block.parent.style.opacity),
    saved: () => (bridge.urls || []).filter((u) => u.includes('#')).map((u) => JSON.parse(decodeURIComponent(u.split('#')[1]))),
  };
  if (prefs) c.prefs({ motion: 'none', mouse: 0, ...prefs });
  return c;
}
const PLAIN = { layout: 'rows', width: 26 };

test('shows a line, keeping separators and quotes in the text', () => {
  const s = connected({ layout: 'line' });
  s.show('a | b || "c" {d}');
  assert.equal(s.shown(), 'a | b || "c" {d}');
  assert.equal(s.bridge.type, 'CitadelHTMLPanel');
  assert.equal(s.bridge.hittest, false);
});

test('ignores repeats, other titles and other panels', () => {
  const s = connected(PLAIN);
  s.raw('DLL2|90|show|{"hold":4000,"text":"one"}');
  s.letters(s.a)[0].text = s.words(s.a)[0].text = 'marker';
  s.letters(s.a).slice(1).forEach((l) => { l.text = ''; });
  s.raw('DLL2|90|show|{"hold":4000,"text":"one"}');
  for (const t of ['GitHub Pages', '', undefined, 'DLL1|2|show|1|a|1|1|x', 'DLL2|3|show', 'DLL2|4|show|{broken}', 'DLL2|5|other|{}', 'DLL2|6|show|{"text":7}']) s.raw(t);
  s.bridge.onTitle(makePanel('other'), 'DLL2|91|show|{"hold":4000,"text":"two"}');
  assert.equal(s.shown(), 'marker');
});

test('hides on request, and by itself if the page goes quiet', () => {
  const s = connected({ ...PLAIN, stay: 15 });
  s.show('one', 4000);
  s.hide('paused');
  assert.ok(!s.shown());
  assert.ok(![s.a, s.b].map(s.text).includes('paused'));
  s.show('two', 4000);
  s.advance(5.5); assert.ok(s.shown());
  s.advance(1); assert.ok(!s.shown());
  s.show('three', 'nonsense');
  s.advance(17.5); assert.ok(!s.shown());
});

test('an old line timing out does not hide the new one', () => {
  const s = connected({ ...PLAIN, stay: 15 });
  s.show('one', 1000);
  s.advance(1);
  s.show('two', 9000);
  s.advance(5);
  assert.equal(s.shown(), 'two');
});

test('letters appear one at a time across the line, even in quick ones, and nothing shows a word early', () => {
  const s = connected({ ...PLAIN, letterGap: 55 });
  const written = (block) => s.letters(block).map((l) => (s.isIn(l) ? '#' : '.')).join('');
  s.show('one two three four five six seven eight nine', 9000);
  assert.match(written(s.a), /^#\.+$/);
  for (let n = 0, last = 1; n < 66; n++) {
    s.advance(1 / 60);
    const now = written(s.a); assert.match(now, /^#+\.+$/);
    const count = now.lastIndexOf('#') + 1;
    assert.ok(count === last + 1 || count === last, now); last = count;
    // The glow of a word waits for its last letter
    let end = 0;
    s.words(s.a).forEach((w) => { end += w.text.length; if (s.isIn(w)) assert.ok(count >= end, w.text); });
  }
  s.show('one two three four five six seven eight nine', 2000);
  s.advance(0.4); assert.match(written(s.b), /^#+\.+$/);
  s.advance(0.9); assert.match(written(s.b), /^#+$/);
  s.show('four five six', 600);
  assert.match(written(s.a), /^#{1,4}\.+$/, 'quick lines are written too');
  s.advance(0.36); assert.match(written(s.a), /^#+$/);
  s.prefs({ ...PLAIN, letterGap: 0 });
  s.show('four five six', 9000);
  assert.match(written(s.b), /^#+$/);
});

// When each letter or word came in, as [text, seconds since the line started]
function timeline(prefs, words, hold) {
  const s = connected({ ...PLAIN, ...prefs });
  s.show(words, hold);
  const all = s.letters(s.a); // a line is emptied once it has left
  const seen = new Map();
  for (let i = 0; i <= 500; i++) {
    s.letters(s.a).forEach((l) => { if (s.isIn(l) && !seen.has(l)) seen.set(l, 0.08 + i * 0.01); });
    s.words(s.a).forEach((w) => { if (s.isIn(w)) assert.ok(s.letters(s.a).filter((l) => seen.has(l)).map((l) => l.text).join('').length >= w.text.length); });
    s.advance(0.01);
  }
  assert.equal(seen.size, all.length, 'everything appears');
  return { s, list: [...seen].map(([l, at]) => [l.text, at]), order: all.map((l) => [...seen.keys()].indexOf(l)) };
}
const near = (a, b, by = 0.025) => assert.ok(Math.abs(a - b) <= by, `${a} is not near ${b}`);

test('word by word: whole words, one after another, at the chosen pace', () => {
  const { list, order } = timeline({ write: 'word', wordGap: 300 }, 'four little words here', 9000);
  assert.deepEqual(list.map((w) => w[0]), ['four', 'little', 'words', 'here']);
  assert.deepEqual(order, [0, 1, 2, 3]);
  for (let i = 1; i < 4; i++) near(list[i][1] - list[i - 1][1], 0.3);
  // A slow pace is hurried so the last word is still seen
  const quick = timeline({ write: 'word', wordGap: 800 }, 'four little words here', 1500).list;
  assert.ok(quick.at(-1)[1] < 0.95, String(quick.at(-1)[1]));
  const atOnce = timeline({ write: 'word', wordGap: 0 }, 'four little words here', 9000).list;
  assert.equal(atOnce[0][1], atOnce[3][1]);
});

test('spread over the line: words and letters use most of its time, and longer words get more', () => {
  const words = timeline({ write: 'word', wordTiming: 'fit', stay: 15 }, 'a wonderful time tonight', 4000).list.map((w) => w[1]);
  assert.ok(words[3] > 2 && words[3] < 3.3, String(words));
  assert.ok(words[2] - words[1] > 2 * (words[1] - words[0]), String(words));
  const letters = timeline({ letterTiming: 'fit', stay: 15 }, 'hold on tonight', 4000).list.map((w) => w[1]);
  near(letters.at(-1), 0.8 * 4, 0.35);
});

test('orders: from the middle, and scattered', () => {
  assert.deepEqual(timeline({ letterOrder: 'middle', letterGap: 100 }, 'abcde', 9000).order, [3, 1, 0, 2, 4]);
  const line = 'one two three four five six seven';
  const { order } = timeline({ write: 'word', wordOrder: 'random', width: 40 }, line, 9000);
  assert.deepEqual([...order].sort(), [0, 1, 2, 3, 4, 5, 6]);
});

test('each way of writing has its own look, and an old letter pace is kept', () => {
  const both = { enter: 'pop', letterTravel: 'big', letterFade: 'slow', wordEnter: 'drop', wordFade: 'snap' };
  const letter = entrance(both), word = entrance({ ...both, write: 'word' });
  assert.match(letter.path[0], /^translate3d\(0\.0px, 0\.0px, 0px\).*scale3d\(0\.0/); near(letter.took, 0.9, 0.04);
  assert.match(word.path[0], /^translate3d\(0\.0px, -/); near(word.took, 0.12, 0.04);
  const { s } = letter;
  assert.equal(s.game.LyricLock.load({ look: 3, pace: 'slow' }).letterGap, 90);
  assert.equal(s.game.LyricLock.load({ look: 3, pace: 'slow', letterGap: 10 }).letterGap, 10);
  assert.equal(s.game.LyricLock.load({ look: 3 }).letterGap, 55);
});

test('rows are placed before the first letter shows and never move sideways as they fill', () => {
  const s = connected({ layout: 'stack' });
  s.show("Won't the devil guide your hand for good", 9000);
  const places = () => JSON.stringify([s.a.kids[0].style.width, ...s.rows(s.a).map((r) => [r.kids[0].style.marginLeft, r.kids[1].style.marginLeft, r.style.height])]);
  const first = places();
  assert.ok(!first.includes('null') && !first.includes('NaN'), first);
  s.advance(3); assert.equal(places(), first);
});

test('every panel shown has our styles, however many lines have played', () => {
  const s = connected();
  for (let n = 1; n <= 6; n++) s.show(`line number ${n} with a few more words in it`);
  const check = (p) => { assert.ok(p.styled, `${p.type} "${p.text || p.classes}" was created outside our layout`); p.kids.forEach(check); };
  check(s.root);
  check(s.escape.kids[1]);
  check(s.escape.FindChildTraverse('DLMenuOpen'));
});

test('lines take turns, or keep to the side you chose', () => {
  const s = connected();
  const sides = [];
  for (let n = 1; n <= 4; n++) {
    s.show(`line ${n}`);
    const [now, before] = n % 2 ? [s.a, s.b] : [s.b, s.a];
    assert.ok(!s.out(now) && s.out(before));
    sides.push(Math.sign(s.x(now)));
  }
  assert.deepEqual(sides, [1, -1, 1, -1]);
  s.prefs({ side: 'left' });
  s.show('five'); assert.ok(s.x(s.a) < 0);
  s.show('six'); assert.ok(s.x(s.b) < 0);
});

test('fixed places: no sideways move, and the old line stays where it was', () => {
  const s = connected({ ...PLAIN, height: 40 });
  s.show('beside');
  s.prefs({ ...PLAIN, motion: 'none', place: 'lower', height: 40 });
  s.show('subtitle');
  assert.ok(s.x(s.a) > 300);
  assert.ok(!s.a.parent.classes.includes('AtBottom') && s.b.parent.classes.includes('AtBottom'));
  assert.deepEqual([s.x(s.b), s.y(s.b), s.turn(s.b)].map((n) => n + 0), [0, -40, 0]);
});

test('lines keep clear of the crosshair and of the screen edge', () => {
  for (const spread of [14, 40]) {
    const s = connected({ layout: 'rows', width: 26, size: 130, spread, side: 'right' });
    s.show('Somebody left the evening running', 9000);
    const wide = parseInt(s.a.kids[0].style.width) - 120;
    assert.ok(wide > 150 && wide < 620, String(wide));
    assert.ok(s.x(s.a) - wide / 2 >= 229 && s.x(s.a) + wide / 2 <= 905, `${s.x(s.a)} ${wide}`);
  }
});

test('hovering: the line and its rows keep moving gently, and stay still with motion off', () => {
  const spread = (motion) => {
    const s = connected({ motion, depth: 0, stay: 15 });
    s.show("Won't the devil guide your hand for good", 9000);
    const lines = [], rows = [];
    for (let i = 0; i < 60; i++) { s.advance(0.1); lines.push(s.y(s.a)); rows.push(s.rows(s.a).map((r) => Number(/, (-?[\d.]+)px, 0px/.exec(r.style.transform)[1]))); }
    const range = (list) => Math.max(...list) - Math.min(...list);
    return [range(lines), range(rows.map((r) => r[0] - r[1]))];
  };
  const [line, rows] = spread('float');
  assert.ok(line > 15 && line < 30, String(line)); assert.ok(rows > 3 && rows < 15, String(rows));
  assert.deepEqual(spread('none'), [0, 0]);
});

test('leaves the minimap and the rest of the HUD alone', () => {
  const s = connected({});
  const map = makePanel('hud_minimap', makePanel('minimap_persp', s.core));
  for (const p of [map, map.parent]) Object.defineProperty(p, 'style', { get() { throw new Error('touched'); } });
  s.hud.AddClass('connectedToHideout'); s.show('one', 9000); s.advance(8);
  assert.ok(!s.logs.some((l) => /minimap|heading|failed/.test(l)));
  assert.ok(s.pending() <= 2, 'idle once the line is gone: ' + s.pending());
});

test('quick lines move faster, both ways', () => {
  const s = connected(PLAIN);
  s.show('one');
  s.show('two', 1200);
  assert.ok(s.rows(s.a).length, 'still fading'); s.advance(0.2); assert.equal(s.rows(s.a).length, 0);
  s.show('three', 500);
  assert.ok(s.rows(s.b).length, 'still fading'); s.advance(0.08); assert.equal(s.rows(s.b).length, 0);
});

test('a line leaves after the longest time you allow, even if the next is far off', () => {
  const s = connected({ ...PLAIN, stay: 4 });
  s.show('one', 9000);
  s.advance(3.8); assert.ok(s.shown());
  s.advance(0.3); assert.ok(!s.shown() && s.out(s.a));
  s.show('two', 9000); s.advance(3); assert.ok(s.shown(), 'and the timer starts again');
});

test('a hide partway through stops the remaining words', () => {
  const s = connected(PLAIN);
  s.show('one two three', 9000);
  s.hide('paused');
  const seen = () => s.a.kids[0].kids.flatMap((r) => r.kids[1].kids).filter((l) => l.text && s.isIn(l)).length;
  assert.equal(seen(), 1, 'the first letter, on its way out');
  s.advance(10);
  assert.ok(s.out(s.a));
  assert.equal(seen(), 0);
  s.show('next');
  assert.ok(s.out(s.a) && !s.out(s.b));
});

test('stack: a big key word, small filler on the same rows, and no text is lost', () => {
  const s = connected({ layout: 'stack', width: 14, contrast: 150 });
  s.show("Won't the devil guide your");
  const size = Object.fromEntries(s.words(s.a).map((w, i) => [w.text, s.sizes(s.a)[i]]));
  assert.ok(size.devil === 30 || size.guide === 30); assert.equal(Math.max(...Object.values(size)), 45);
  assert.ok(size.the < 22 && size.your < 22, JSON.stringify(size));
  assert.ok(s.text(s.a).split('/').some((r) => r.includes('the ') && r.length > 6), s.text(s.a));
  for (const line of ['Every street I ever knew is folded in a paper map that no one thought to bring along tonight', 'La la la la la', 'Oh', 'the and of', '(What?) ... "maybe"', 'supercalifragilisticexpialidociously done', 'caf\u00e9 \ud83c\udfb5 nai\u0308ve']) {
    s.show(line);
    const block = s.out(s.a) ? s.b : s.a;
    assert.equal(s.text(block).replaceAll('/', ' ').replace(/ +/g, ' ').trim(), line);
    assert.ok(s.rows(block).length <= 6);
  }
});

test('rows are short and even, one line stays one, and very long text still fits', () => {
  const long = 'Every street I ever knew is folded in a paper map that no one thought to bring along tonight';
  const s = connected(PLAIN);
  s.show(long, 9000);
  const lengths = s.text(s.a).split('/').map((r) => r.length);
  assert.ok(lengths.length <= 5 && Math.max(...lengths) <= 27, String(lengths));
  s.prefs({ layout: 'line' });
  s.show('Every street I ever knew is folded in a map', 9000);
  assert.equal(s.rows(s.b).length, 1);
  s.prefs({ layout: 'rows', width: 10 });
  const huge = Array.from({ length: 50 }, (_, i) => 'word' + i).join(' ');
  s.show(huge);
  assert.equal(s.text(s.a).replaceAll('/', ' ').replace(/ +/g, ' ').trim(), huge);
  s.show('short one');
  assert.equal(s.text(s.b), 'short one');
  s.show('a '.repeat(30) + 'end');
  assert.equal(s.text(s.a).replaceAll('/', ' ').replace(/ +/g, ' ').trim(), 'a '.repeat(30) + 'end');
});

test('word by word: each word in turn, then nothing left behind', () => {
  const s = connected({ layout: 'word' });
  s.show('one two three', 3000);
  const seen = [];
  for (let i = 0; i < 28; i++) { const now = s.shown(); if (now && now !== seen.at(-1)) seen.push(now); s.advance(0.1); }
  assert.deepEqual(seen, ['one', 'two', 'three']);
  s.hide('gap'); assert.ok(!s.shown());
  s.show('four five six', 3000); s.hide('paused'); s.advance(5);
  assert.ok(!s.shown());
});

test('other scripts: Japanese wraps without spaces, Hebrew rows stay whole', () => {
  for (const layout of ['stack', 'rows']) {
    const s = connected({ layout, width: 26 });
    const japanese = '夜の港に灯りが揺れて誰かの声が遠くで響く';
    s.show(japanese, 9000);
    assert.ok(s.rows(s.a).length >= 2);
    assert.equal(s.text(s.a).replaceAll('/', ''), japanese);
    s.show('אור קטן בחלון', 9000);
    assert.equal(s.words(s.b).length, s.rows(s.b).length);
    assert.equal(s.text(s.b).replaceAll('/', ' '), 'אור קטן בחלון');
  }
});

test('colour: album, fallback without a cover, and the fixed choices', () => {
  const s = connected({ ...PLAIN, tint: 'full' });
  const colour = (hue) => { s.show('x', 3000, hue); return s.letters(s.out(s.a) ? s.b : s.a)[0].style.color; };
  const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.substr(i, 2), 16));
  const [r, g, b] = channels(colour(8)); assert.ok(b > r && b > g && b > 200);
  const warm = colour(null); assert.ok(channels(warm)[0] > channels(warm)[2]);
  assert.equal(colour(99), warm);
  s.prefs({ ...PLAIN, colour: 'white' }); assert.equal(colour(8), '#f2efe8');
  s.prefs({ ...PLAIN, colour: 'custom', hue: 120, tint: 'full' });
  const green = channels(colour(8)); assert.ok(green[1] > green[0] && green[1] > green[2]);
});

test('preferences: classes follow them, and damaged ones fall back to defaults', () => {
  const s = connected();
  s.prefs({ enter: 'pop', glow: 'strong', bold: false, opacity: 60, size: 9999, width: 'x', nonsense: 1, card: null, motionSpeed: NaN });
  for (const c of ['GlowStrong']) assert.ok(s.holder.classes.includes(c), c);
  for (const c of ['GlowOff', 'Bold']) assert.ok(!s.holder.classes.includes(c), c);
  assert.equal(s.holder.style.opacity, '0.6');
  s.show('fine'); assert.equal(s.shown(), 'fine');
  s.prefs({ show: false }); assert.ok(!s.shown());
  s.show('hidden'); assert.ok(!s.shown());
  s.prefs(null); s.show('back'); assert.ok(s.shown());
});

test('a save from before the look changed gets the new look but keeps its song settings', () => {
  const s = connected();
  s.send('prefs', { prefs: { size: 160, enter: 'pop', sync: 300, card: 'off', place: 'world', look: 2 }, songSync: 0 });
  const m = openMenu(s);
  assert.ok(m.value('Letter style').includes('Wave'));
  assert.equal(m.value('Text size').at(-1), '100%'); assert.equal(m.value('Sync, all songs').at(-1), '+300 ms');
  m.press('+', m.row('Text size')); s.advance(1);
  s.send('prefs', { prefs: s.saved().at(-1).prefs, songSync: 0 }); // what comes back is kept
  assert.equal(m.value('Text size').at(-1), '110%');
});

test('song title: shows when a song starts, then leaves; off and always work', () => {
  const s = connected();
  const card = s.root.kids[1];
  const shown = () => card.classes.includes('Shown');
  const play = (title, extra) => s.send('song', { playing: true, at: 0, length: 200000, hue: 3, artist: 'The Harbour', title, ...extra });
  play('Paper Boats'); assert.ok(shown());
  assert.deepEqual([card.kids[0].text, card.kids[1].text], ['Paper Boats', 'The Harbour']);
  s.advance(9); assert.ok(!shown());
  play('Paper Boats', { playing: false }); play('Paper Boats', { at: 9000 }); assert.ok(!shown(), 'resuming is not a new song');
  play('Other'); assert.ok(shown());
  play('Other', { playing: false }); assert.ok(!shown());
  s.prefs({ card: 'always' }); play('Third', { at: 100000 }); s.advance(20); assert.ok(shown());
  const width = parseFloat(card.kids[2].kids[0].style.width); assert.ok(Math.abs(width - 60) < 1.5, String(width));
  s.hide('no player: x'); assert.ok(!shown());
  s.prefs({ card: 'off' }); play('Fourth'); assert.ok(!shown());
});

// ---- The menu
function openMenu(s) {
  const menu = s.escape.kids[1];
  const all = (p) => [p, ...p.kids.flatMap(all)];
  const labels = (p) => all(p).filter((k) => k.type === 'Label').map((k) => k.text);
  const press = (label, within = menu) => { const b = all(within).find((k) => k.type === 'Button' && k.kids.some((c) => c.type === 'Label' && c.text === label)); assert.ok(b, 'button ' + label); b.onactivate(); s.advance(0.01); };
  const row = (label) => all(menu).find((k) => k.classes.includes('DLRow') && k.kids[0].text === label);
  s.hud.AddClass('ShowEscapeMenu');
  s.escape.FindChildTraverse('DLMenuOpen').onactivate();
  return { menu, all, labels, press, row, value: (label) => labels(row(label).kids[1]) };
}

test('menu: sits in the Escape menu, and only its own controls catch the mouse', () => {
  const s = connected();
  assert.deepEqual(s.escape.kids.map((k) => k.id), ['', 'DLMenuRoot']);
  const list = s.escape.FindChildTraverse('SubOptions');
  assert.deepEqual(list.kids.map((k) => k.id || k.classes[0]), ['FeedbackRow', 'SettingsRow', 'quit'], 'no extra row');
  assert.deepEqual(list.kids[1].kids.map((k) => k.id), ['DLMenuOpen']);
  const m = openMenu(s);
  assert.equal(m.menu.hittest, false);
  for (const p of m.all(m.menu)) {
    const solid = p.type === 'Button' || p.classes.includes('DLMenu') || p.classes.includes('DLPage');
    assert.equal(!!p.hittest, solid, p.type + ' ' + p.classes);
  }
  assert.ok(m.menu.classes.includes('Open'));
  const hint = () => m.labels(m.menu).at(-1);
  m.press('Position'); assert.match(hint(), /Close the menu/); m.press('Text'); assert.match(hint(), /save/);
  s.hud.RemoveClass('ShowEscapeMenu'); s.advance(0.5);
  assert.ok(!m.menu.classes.includes('Open'), 'closes with the Escape menu');
  s.advance(6);
  assert.ok(s.pending() <= 2, 'and goes idle: ' + s.pending());
});

test('menu: waits however long the Escape menu takes, adds one, and comes back if it is rebuilt', () => {
  const { hud, addEscapeMenu, lowHealth } = makeHud();
  const s = load(lowHealth);
  s.advance(40);
  assert.equal(s.logs.filter((l) => l.includes('Escape menu')).length, 1);
  const first = addEscapeMenu();
  s.advance(12);
  const count = (escape) => [escape.kids.filter((k) => k.id === 'DLMenuRoot').length, escape.FindChildTraverse('SubOptions').kids.flatMap((k) => [k, ...k.kids]).filter((k) => k.id === 'DLMenuOpen').length];
  assert.deepEqual(count(first), [1, 1]);
  first.DeleteAsync();
  const second = addEscapeMenu();
  s.advance(4);
  assert.deepEqual(count(second), [1, 1]);
});

test('menu: every option changes the setting and is saved once', () => {
  const s = connected({});
  const m = openMenu(s);
  m.press('+', m.row('Text size')); m.press('+', m.row('Text size'));
  assert.equal(m.value('Text size').at(-1), '120%');
  m.press('Strong', m.row('Glow')); m.press('›', m.row('Letter style')); m.press('On', m.row('Bold'));
  assert.ok(s.holder.classes.includes('GlowStrong') && m.value('Letter style').includes('Pop') && !s.holder.classes.includes('Bold'));
  assert.equal(s.saved().length, 0);
  s.advance(1);
  assert.equal(s.saved().length, 1);
  const { prefs } = s.saved()[0];
  assert.deepEqual([prefs.size, prefs.glow, prefs.enter, prefs.bold], [120, 'strong', 'pop', false]);
  for (let i = 0; i < 20; i++) m.press('+', m.row('Text size'));
  assert.equal(m.value('Text size').at(-1), '180%');
  // Every option in the list has a working row
  s.game.LyricLock.eachItem((item) => assert.ok(m.row(item.label), item.label));
});

test('menu: the writing page shows only the options for the way in use, and resets only those', () => {
  const s = connected({ letterGap: 100, wordGap: 400 });
  const m = openMenu(s);
  const off = (label, c = 'Hidden') => m.row(label).classes.includes(c);
  m.press('Writing');
  assert.deepEqual([off('Letter style'), off('Word style')], [false, true]);
  m.press('Word by word');
  assert.deepEqual([off('Letter style'), off('Word style'), off('Time between words', 'Off')], [true, false, false]);
  m.press('Reset this page'); s.advance(1);
  const { prefs } = s.saved().at(-1);
  assert.deepEqual([prefs.write, prefs.letterGap, prefs.wordGap], ['word', 100, 220]);
  m.press('Sing Along');
  assert.ok(off('Time between words', 'Off'), 'the pace does nothing while words are spread over the line');
});

test('menu: presets keep your song settings, and reset only touches its page', () => {
  const s = connected({ sync: 200, size: 60, glow: 'strong' });
  s.send('song', { playing: true, at: 0, length: 1000, hue: 1, artist: 'A', title: 'B' });
  const m = openMenu(s);
  m.press('+', m.row('Sync, this song'));
  m.press('Colour'); m.press('Reset this page');
  s.advance(1);
  let last = s.saved().at(-1);
  assert.deepEqual([last.prefs.glow, last.prefs.size, last.prefs.sync, last.songSync], ['off', 60, 200, 50]);
  m.press('Subtitles'); s.advance(1);
  last = s.saved().at(-1);
  assert.deepEqual([last.prefs.place, last.prefs.size, last.prefs.sync, last.songSync], ['lower', 80, 200, 50]);
});

test('menu: previews look changes, and says when the player is missing', () => {
  const s = connected();
  const m = openMenu(s);
  s.advance(1);
  const preview = m.all(m.menu).find((k) => k.classes.includes('Preview'));
  const text = () => m.labels(preview).filter(Boolean).join(' ');
  assert.ok(text().length > 5);
  assert.ok(!s.shown(), 'nothing extra in the HUD');
  s.hide('no player: x');
  assert.ok(m.menu.classes.includes('NeedsPlayer'));
  m.press('Get Lyric Lock Player');
  assert.ok(s.logs.at(-1).includes('https://github.com/DanAsad/Lyric-Lock/releases'));
  s.hide('gap'); assert.ok(!m.menu.classes.includes('NeedsPlayer'));
});

test('menu: a problem building it does not stop the lyrics', () => {
  const { core, addEscapeMenu, lowHealth } = makeHud();
  const s = load(lowHealth);
  addEscapeMenu().GetChildCount = () => { throw new Error('changed by an update'); };
  s.advance(12);
  assert.equal(s.logs.filter((l) => l.includes('menu failed')).length, 1, 'tried once');
  const bridge = roots(core)[0].kids[2];
  bridge.onTitle(bridge, 'DLL2|1|show|{"hold":3000,"text":"still here"}'); s.advance(0.1);
  assert.ok(roots(core)[0].kids[0].kids.some((anchor) => anchor.style.transform));
});

test('options: every preset is valid and different', () => {
  const { LyricLock } = connected().game;
  const seen = LyricLock.PRESETS.map((p) => {
    const full = LyricLock.complete(p.set);
    for (const [k, v] of Object.entries(p.set)) assert.equal(full[k], v, p.name + ' ' + k);
    return JSON.stringify(full);
  });
  assert.equal(new Set(seen).size, seen.length);
  LyricLock.eachItem((item) => assert.equal(LyricLock.check(item, item.value), item.value, item.key));
});

test('reloads a page that never answers, but not one that did', () => {
  const quiet = connected();
  quiet.advance(65);
  assert.equal(quiet.bridge.urls.length, 3);
  const good = connected();
  good.hide('starting');
  good.advance(65);
  assert.equal(good.bridge.urls.length, 1);
});

test('removes its panels when its layout goes away', () => {
  const s = connected();
  s.lowHealth.valid = false;
  s.step();
  assert.equal(roots(s.core).length, 0);
  assert.equal(s.escape.FindChildTraverse('DLMenuRoot'), null);
  assert.equal(s.escape.FindChildTraverse('DLMenuOpen'), null);
});

test('sway: lines are pushed by the mouse, swing past, settle, and never go further than the limit', () => {
  const run = (prefs, moves) => {
    const s = connected({ motion: 'none', depth: 0, mouse: 100, ...prefs });
    s.show("Won't the devil guide your hand for good", 9000);
    s.advance(0.3);
    const rest = s.x(s.a), xs = [], rows = [];
    const rowX = (r) => Number(/translate3d\((-?[\d.]+)px/.exec(r.style.transform)[1]);
    const shape = s.rows(s.a).map(rowX);
    let n = 5000; // the total can start anywhere
    s.raw(`DLL2|${900000 + n}|mouse|{"x":${n},"y":7}`);
    for (let i = 0; i < 60; i++) {
      if (i < moves.length) { n += moves[i]; s.bridge.onTitle(s.bridge, `DLL2|${900000 + i}|mouse|{"x":${n},"y":7}`); }
      s.advance(0.05); xs.push(s.x(s.a) - rest); rows.push(rowX(s.rows(s.a)[2]) - shape[2]);
    }
    return { s, xs, rows, most: Math.max(...xs), least: Math.min(...xs) };
  };
  const flick = [150, 150, 150];
  const behind = run({}, flick);
  assert.ok(behind.least < -15 && behind.least > -70, String(behind.least)); // the mouse goes right, the line hangs back to the left
  assert.ok(behind.most > 2, 'swings past: ' + behind.most);
  assert.ok(Math.abs(behind.xs.at(-1)) < 1, 'settles: ' + behind.xs.at(-1));
  assert.ok(Math.max(...behind.rows.map(Math.abs)) > 3, 'lower rows trail');
  assert.ok(run({ mouseWay: 'along' }, flick).most > 15);
  const wild = run({}, Array(40).fill(3900));
  assert.ok(wild.least >= -70.1, String(wild.least));
  const off = run({ mouse: 0 }, flick);
  assert.deepEqual([off.most, off.least].map(Math.abs), [0, 0]);
  const jump = run({}, [90000]);
  assert.deepEqual([jump.most, jump.least].map(Math.abs), [0, 0], 'a restarted count is not a movement');
  for (const bad of ['{}', '{"x":null,"y":"a"}', '{"x":1e999,"y":0}']) behind.s.raw(`DLL2|77${bad.length}|mouse|${bad}`);
  behind.s.advance(0.2); assert.ok(isFinite(behind.s.x(behind.s.a)));
});

test('sway: tells the page once that it wants the mouse', () => {
  const s = connected();
  s.send('prefs', { prefs: {}, songSync: 40 });
  assert.equal(s.saved().length, 1);
  assert.deepEqual([s.saved()[0].prefs.mouse, s.saved()[0].songSync], [100, 40]);
  s.send('prefs', { prefs: s.saved()[0].prefs, songSync: 40 });
  assert.equal(s.saved().length, 1);
});

// Every place the first letter or word is drawn at, frame by frame, from when it can be seen until it rests
const AT_REST = /^translate3d\(-?0\.0px, -?0\.0px, 0px\) rotateX\(-?0\.0deg\) rotateZ\(-?0\.0deg\) scale3d\(1\.000, 1\.000, 1\)$/;
function entrance(prefs, hold = 9000) {
  const s = connected({ ...PLAIN, letterGap: 0, wordGap: 0, ...prefs });
  s.show('lanterns drift', hold);
  const label = s.letters(s.a)[0];
  const path = [], blurs = [], seen = [];
  for (let i = 0; i < 90; i++) {
    if (s.isIn(label)) { path.push(label.style.transform); blurs.push(label.style.blur); seen.push(Number(label.style.opacity)); }
    s.advance(1 / 60);
  }
  const rests = path.findIndex((p, i) => path.slice(i).every((q) => AT_REST.test(q)) && blurs.slice(i).every((b) => b === 'none'));
  assert.ok(rests >= 0, 'comes to rest: ' + path.at(-1) + ' ' + blurs.at(-1));
  assert.equal(seen.at(-1), 1);
  return { s, path: path.slice(0, rests + 1), blurs, seen, took: rests / 60 };
}

test('styles: each one is drawn moving over many frames, and none looks like another', () => {
  const { LyricLock } = connected().game;
  const options = {};
  LyricLock.eachItem((item) => { options[item.key] = (item.options || []).map((o) => o[0]); });
  for (const [write, style, travel] of [['letter', 'enter', 'letterTravel'], ['word', 'wordEnter', 'wordTravel']]) {
    const looks = new Set();
    for (const enter of options[style]) for (const far of options[travel]) {
      const { path, blurs, seen } = entrance({ write, [style]: enter, [travel]: far });
      const name = `${write} ${enter} ${far}`;
      if (enter === 'fade') {
        assert.ok(new Set(blurs).size > 5, name); assert.ok(seen.filter((o) => o < 1).length > 10, name);
        continue;
      }
      assert.ok(new Set(path).size >= 15, name + ' moves in only ' + new Set(path).size + ' steps');
      // It must still be well on its way once it can be seen clearly
      const clear = seen.findIndex((o) => o >= 0.5);
      assert.ok(!AT_REST.test(path[clear]), name + ' arrives before it can be seen');
      const look = path[clear] + blurs[clear];
      assert.ok(!looks.has(look), name + ' looks like another'); looks.add(look);
    }
  }
  const took = (speed, hold) => entrance({ letterFade: speed }, hold).took;
  assert.ok(took('snap') < took('quick') && took('quick') < took('normal') && took('normal') < took('slow'));
  assert.ok(took('slow', 1500) <= 0.3 && took('slow', 600) <= 0.2, 'quick lines do not wait for slow letters');
});

test('nothing of a word can be seen before its turn: no glow, no shadow, no faint letters', () => {
  for (const write of ['letter', 'word']) for (const glow of ['soft', 'strong']) {
    const s = connected({ ...PLAIN, write, glow, wordGap: 300, letterGap: 60 });
    // Twice through, as blocks are used again and must not keep the colours of the line before
    for (const text of ['one two three four', 'five six seven eight', 'nine ten eleven twelve']) {
      s.show(text, 9000);
      const block = s.out(s.a) ? s.b : s.a;
      const hidden = (p) => p.style.color === '#00000001' && p.style.textShadow === 'none' && Number(p.style.opacity) === 0.01;
      let waited = 0;
      for (let i = 0; i < 100; i++) {
        let at = 0;
        s.words(block).forEach((glowing) => {
          const mine = write === 'word' ? [s.letters(block)[s.words(block).indexOf(glowing)]] : s.letters(block).slice(at, at += glowing.text.length);
          for (const p of [...mine, glowing]) assert.ok(s.isIn(p) || hidden(p), p.text);
          if (!mine.every(s.isIn)) { waited++; assert.ok(hidden(glowing), 'glow of ' + glowing.text + ' is early'); }
        });
        s.advance(1 / 60);
      }
      assert.ok(waited > 20);
    }
  }
});

// A screenshot from 2026-12-28 showed letters where they had been in earlier lines. This copies that: the game works out places again
// only when something that affects them changes, and leaves out text that is fully clear at that moment. (A model, not the game itself.)
test('letters are never drawn where they were in an earlier line', () => {
  const places = new Map(), looks = new Map();
  const number = (v) => parseFloat(v) || 0;
  const layOutRows = (block) => block.kids[0].kids.forEach((row) => row.kids.forEach((line) => {
    const look = line.kids.map((l) => [l.text, l.style.fontSize, l.style.marginLeft, l.style.marginRight].join()).join('|');
    if (looks.get(line) === look) return;
    looks.set(line, look);
    let x = number(line.style.marginLeft);
    for (const l of line.kids) {
      if (!l.text) continue;
      const left = l.style.marginLeft === undefined ? -16 : number(l.style.marginLeft);
      if (!/^#\w{6}00$/.test(l.style.color) && Number(l.style.opacity) >= 0.01) places.set(l, x + left);
      x += left + 32 + l.text.length * number(l.style.fontSize) * 0.6 + number(l.style.marginRight);
    }
  }));
  for (const write of ['letter', 'word']) for (const order of ['forward', 'middle', 'random']) {
    const s = connected({ write, letterOrder: order, wordOrder: order, enter: 'rise' });
    for (const text of ["a long line of many little words", "he's Jigga went to see", 'wonderful', 'I am so into it all right now', "he's Jigga went to see"]) {
      s.show(text, 6000);
      const block = s.out(s.a) ? s.b : s.a;
      for (let i = 0; i < 150; i++) {
        layOutRows(block);
        for (const row of s.rows(block)) for (const line of row.kids) {
          let last = -Infinity;
          for (const l of line.kids.filter((l) => l.text && s.isIn(l))) {
            assert.ok(places.get(l) > last, `${write} ${order}: "${l.text}" of "${text}" is out of place`); last = places.get(l);
          }
        }
        s.advance(1 / 60);
      }
    }
  }
});

test('no panel of a line ever goes into hiding, as the game gives it no place when it comes back', () => {
  const css = fs.readFileSync(path.join(__dirname, '../mod/panorama/styles/dl_lyrics.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, rule, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    if (/visibility: collapse/.test(body)) assert.match(rule, /DLLyrics(Sky|Spark)\b/);
  const s = connected({ ...PLAIN, glow: 'off' });
  s.show('glow is off', 5000); s.advance(2);
  s.words(s.a).forEach((glow) => assert.ok(!s.isIn(glow)));
});

test('leaving: letters and glows fade step by step in the time you choose, while the line moves away', () => {
  const leave = (prefs, hold = 9000) => {
    const s = connected({ ...PLAIN, letterGap: 0, stay: 15, glow: 'soft', ...prefs });
    s.show('lanterns drift', 9000); s.advance(2);
    const all = [...s.letters(s.a), ...s.words(s.a)];
    const start = all.map((p) => Number(p.style.opacity)), y = s.y(s.a);
    assert.ok(start[0] === 1 && start.at(-1) === 0.4, String(start));
    s.bridge.onTitle(s.bridge, `DLL2|999|show|{"hold":${hold},"text":"next"}`);
    const steps = [];
    for (let i = 0; i < 90 && all[0].text; i++) {
      s.advance(1 / 60);
      if (all[0].text) steps.push({ part: all.map((p, n) => Number(p.style.opacity) / start[n]), y: s.y(s.a) - y });
    }
    steps.forEach((step, i) => {
      step.part.forEach((p) => assert.ok(Math.abs(p - step.part[0]) < 0.03, 'letters and glows fade together'));
      if (i) assert.ok(step.part[0] <= steps[i - 1].part[0]);
    });
    assert.ok(!all.some((p) => p.text), 'nothing is left behind');
    return { seconds: steps.length / 60, levels: new Set(steps.map((x) => x.part[0])).size, last: steps.at(-1) };
  };
  const usual = leave({ exit: 'rise' });
  near(usual.seconds, 0.35, 0.04); assert.ok(usual.levels >= 18, String(usual.levels));
  assert.ok(usual.last.part[0] < 0.1 && usual.last.y < -17, JSON.stringify(usual.last.y));
  assert.ok(leave({ exit: 'sink' }).last.y > 17); assert.equal(leave({ exit: 'fade' }).last.y, 0);
  near(leave({ exitTime: 800 }).seconds, 0.8, 0.04); near(leave({ exitTime: 100 }).seconds, 0.1, 0.04);
  assert.ok(leave({ exitTime: 1000 }, 1500).seconds <= 0.27, 'quick lines do not wait');
});

test('the game log says whether letters are in place, without the words', () => {
  const s = connected({ ...PLAIN, stay: 15 });
  const play = (text, place) => { s.show(text, 5000); const b = s.out(s.a) ? s.b : s.a; s.letters(b).forEach((l, i) => { l.actualxoffset = place(i); }); s.advance(3); };
  const said = () => s.logs.filter((l) => l.includes('of place'));
  play('lanterns', (i) => i * 20); play('harbour', (i) => i * 20);
  assert.equal(said().length, 1); assert.match(said()[0], /lines checked: 1, with letters out of place: 0/);
  for (let n = 0; n < 8; n++) play('midnight', (i) => (i === 3 ? 5 : i === 7 ? 3.4028234663852886e38 : i * 20));
  assert.equal(said().length, 6); assert.match(said()[1], /out of place: 0 20 40 5 80 100 120 none \//);
  for (let n = 0; n < 15; n++) play('lanterns', (i) => i * 20);
  assert.match(said().at(-1), /lines checked: 25, with letters out of place: 8/);
  assert.ok(!s.logs.join().match(/lanterns|harbour|midnight/));
});

test('the game is left no transitions of its own on lyrics, which it times wrongly', () => {
  const css = fs.readFileSync(path.join(__dirname, '../mod/panorama/styles/dl_lyrics.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((r) => /transition/.test(r[2])).map((r) => r[1].trim());
  assert.deepEqual(rules, ['.DLLyricsCard']);
});

test('script is ES5 style', () => {
  for (const source of sources) assert.doesNotMatch(source.replace(/\/\/.*/g, ''), /=>|\b(let|const|class)\s|`/);
});
