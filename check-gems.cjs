// Diamantes: runs the sketch's rules (gemsMove / gemsRocks / gemsBugs in ottobot.ino, keep them in step) on every
// mission of app/assets/missoes.js and finds a way through. Run: node check-gems.cjs [mission]
// (or node check-gems.cjs drafts.txt [n]: "...", lines of new maps). Fails if a mission can't be finished (without
// dying), is too big, has rows of different widths, or if the sketch's GM_LEVELS are not the first missions.
const fs = require('fs'), vm = require('vm');
const draft = process.argv[2] && !/^\d+$/.test(process.argv[2]) ? process.argv.splice(2, 1)[0] : null;
let LEVELS;
if (draft) LEVELS = [...fs.readFileSync(draft, 'utf8').matchAll(/^\s*"([^"]+)",/gm)].map(m => m[1]);
else {
  const missions = vm.runInNewContext(fs.readFileSync(__dirname + '/app/assets/missoes.js', 'utf8') + ';MISSOES');
  LEVELS = missions.map(x => x.m.join('/'));
  const src = fs.readFileSync(__dirname + '/ottobot/ottobot.ino', 'utf8');
  const block = src.slice(src.indexOf('const char *const GM_LEVELS[] = {'), src.indexOf('const uint8_t GM_COUNT'));
  const builtIn = [...block.matchAll(/^\s*"([^"]+)",/gm)].map(m => m[1]);
  builtIn.forEach((m, i) => { if (m !== LEVELS[i]) { console.log(`GM_LEVELS[${i}] in ottobot.ino is not mission ${i + 1} of missoes.js`); process.exitCode = 1; } });
}
const [EMPTY, WALL, DIRT, ROCK, GEM, KEY, DOOR, GATE, HOLE, SPIKE, BUG, FAKE, CHEST, HAMMER, BREAK, HOOK] = [...Array(16).keys()];
const FALL = 0x10, MOVED = 0x20, BASE = 0xC0, PLATE = 0x40, CHECK = 0x80, EXIT = 0xC0;
const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1], NAMES = 'RDLU';
const CELL = {'#': WALL, ':': DIRT, O: ROCK, '*': GEM, k: KEY, D: DOOR, '|': GATE, H: HOLE, '^': SPIKE, S: BUG, s: BUG | FALL, _: PLATE, C: CHECK, E: EXIT, '%': FAKE, $: CHEST, m: HAMMER, X: BREAK, g: HOOK};

// needChest: the chest must be taken too (checks that every secret treasure can be reached)
function load(text, needChest) {
  const rows = text.split('/'), w = rows[0].length, h = rows.length;
  if (rows.some(r => r.length !== w)) throw new Error('rows of different widths');
  if (w * h > 1024) throw new Error(`too big: ${w}x${h}`);
  const s = {w, h, m: new Uint8Array(w * h), px: 0, py: 0, keys: 0, gems: 0, need: 0, tools: 0, ticks: 0, dead: false, won: false, needChest};
  rows.forEach((r, y) => [...r].forEach((ch, x) => {
    s.m[y * w + x] = CELL[ch] || EMPTY;
    if (ch === '*' || (needChest && ch === '$')) s.need++;
    if (ch === '@') s.px = x, s.py = y;
  }));
  if (!text.includes('@') || !text.includes('E')) throw new Error('no @ or no E');
  return s;
}

const at = (s, x, y) => y * s.w + x, you = (s, x, y) => x === s.px && y === s.py;
function open(s) {
  if ((s.m[at(s, s.px, s.py)] & BASE) === PLATE) return true;
  return s.m.some(c => (c & BASE) === PLATE && (c & 15) === ROCK);
}

function move(s, d) {
  let tx = s.px + DX[d], ty = s.py + DY[d], m = s.m;
  if (tx < 0 || ty < 0 || tx >= s.w || ty >= s.h) return;
  const i = at(s, tx, ty), c = m[i];
  let base = c & BASE;
  switch (c & 15) {
    case EMPTY: break;
    case DIRT: m[i] = base; break;
    case GEM: m[i] = base; s.gems++; break;
    case KEY: m[i] = base; s.keys++; break;
    case DOOR: if (!s.keys) return; s.keys--; m[i] = base; break;
    case GATE: if (!open(s)) return; break;
    case ROCK: {
      const bx = tx + DX[d];
      if (d === 1 || d === 3 || (c & FALL) || bx < 0 || bx >= s.w) return;
      const j = at(s, bx, ty), b = m[j];
      if ((b & 15) === EMPTY) m[j] = (b & BASE) | ROCK | MOVED;
      else if ((b & 15) === HOLE) m[j] = b & BASE;
      else return;
      m[i] = base;
      break;
    }
    case SPIKE: case BUG: s.px = tx; s.py = ty; s.dead = true; return;
    case FAKE: m[i] = base; break;
    case CHEST: m[i] = base; if (s.needChest) s.gems++; break;
    case HAMMER: case HOOK: s.tools |= (c & 15) === HAMMER ? 1 : 2; m[i] = base; break;
    case BREAK: if (!(s.tools & 1)) return; m[i] = base; break;
    case HOLE: {
      const bx = tx + DX[d], by = ty + DY[d];
      if (!(s.tools & 2) || bx < 0 || by < 0 || bx >= s.w || by >= s.h || (m[at(s, bx, by)] & 15)) return;
      tx = bx; ty = by; base = m[at(s, bx, by)] & BASE;
      break;
    }
    default: return;
  }
  s.px = tx; s.py = ty;
  if (base === EXIT && s.gems >= s.need) s.won = true;
}

function rocks(s) {
  const m = s.m;
  for (let y = s.h - 2; y >= 0; y--)
    for (let x = 0; x < s.w; x++) {
      const i = at(s, x, y), c = m[i];
      if ((c & 15) !== ROCK || (c & MOVED)) continue;
      const j = i + s.w, b = m[j], u = you(s, x, y + 1);
      if ((b & 15) === EMPTY && !u) { m[j] = (b & BASE) | ROCK | FALL | MOVED; m[i] = c & BASE; }
      else if ((b & 15) === HOLE) { m[j] = b & BASE; m[i] = c & BASE; }
      else if ((c & FALL) && u) { s.dead = true; return; }
      else if ((c & FALL) && (b & 15) === BUG) { m[j] = (b & BASE) | GEM | MOVED; m[i] = c & ~FALL; }
      else if ((b & 15) === ROCK || (b & 15) === GEM || (b & 15) === CHEST) {
        let rolled = false;
        for (const k of [-1, 1]) {
          const sx = x + k;
          if (rolled || sx < 0 || sx >= s.w || (m[i + k] & 15) || (m[j + k] & 15) || you(s, sx, y) || you(s, sx, y + 1)) continue;
          m[i + k] = (m[i + k] & BASE) | ROCK | FALL | MOVED;
          m[i] = c & BASE;
          rolled = true;
        }
        if (!rolled) m[i] = c & ~FALL;
      } else m[i] = c & ~FALL;
    }
}

function bugs(s) {
  const m = s.m;
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      const i = at(s, x, y), c = m[i];
      if ((c & 15) !== BUG || (c & MOVED)) continue;
      const nx = x + (c & FALL ? -1 : 1);
      if (you(s, nx, y)) { s.dead = true; return; }
      if (nx >= 0 && nx < s.w && !(m[at(s, nx, y)] & 15)) {
        m[at(s, nx, y)] = (m[at(s, nx, y)] & BASE) | BUG | (c & FALL) | MOVED;
        m[i] = c & BASE;
      } else m[i] = c ^ FALL;
    }
}

function tick(s, d) {  // = gemsTick
  if (d >= 0) move(s, d);
  if (s.dead || s.won) return;
  rocks(s);
  if (!s.dead && s.ticks % 2) bugs(s);
  for (let i = 0; i < s.m.length; i++) s.m[i] &= ~MOVED;
  s.ticks++;
}

const copy = s => ({...s, m: Uint8Array.from(s.m)});
const key = (s, bugsToo) => Buffer.from(s.m).toString('latin1') + s.px + ',' + s.py + ',' + s.keys + ',' + s.gems + ',' + s.tools + (bugsToo ? ',' + (s.ticks % 2) : '');

// How far from done: diamonds left, then the way to the nearest one (or to the exit)
function guess(s) {
  let best = 1e9;
  for (let i = 0; i < s.m.length; i++) {
    const c = s.m[i];
    if (s.gems < s.need ? (c & 15) === GEM || (s.needChest && (c & 15) === CHEST) : (c & BASE) === EXIT)
      best = Math.min(best, Math.abs(i % s.w - s.px) + Math.abs(Math.floor(i / s.w) - s.py));
  }
  return (s.need - s.gems) * 30 + (best < 1e9 ? best : 0);
}

// Best-first (weighted A*): finds a way through fast, not always the shortest. Every dug cell is a new state, so a
// plain breadth-first search drowns in dirt.
function solve(s0, limit = 2e6) {
  const bugsToo = s0.m.some(c => (c & 15) === BUG), k0 = key(s0, bugsToo);
  const seen = new Map([[k0, null]]), heap = [];
  const push = (f, s, k) => { heap.push([f, s, k]); let i = heap.length - 1; while (i && heap[(i - 1) >> 1][0] > f) { [heap[i], heap[(i - 1) >> 1]] = [heap[(i - 1) >> 1], heap[i]]; i = (i - 1) >> 1; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } } return top; };
  push(0, Object.assign(s0, {g: 0}), k0);
  while (heap.length) {
    const [, s, k] = pop();
    for (let d = -1; d < 4; d++) {
      const t = copy(s);
      tick(t, d);
      if (t.dead) continue;
      const kt = key(t, bugsToo);
      if (seen.has(kt)) continue;
      seen.set(kt, [k, d]);
      t.g = s.g + 1;
      if (t.won) {  // the way back
        let path = '', cur = kt;
        while (seen.get(cur)) { const [prev, dd] = seen.get(cur); path = (dd < 0 ? '.' : NAMES[dd]) + path; cur = prev; }
        return {ticks: t.g, path, states: seen.size};
      }
      push(t.g + 3 * guess(t), t, kt);
    }
    if (seen.size > limit) return {states: seen.size, gaveUp: true};
  }
  return {states: seen.size};
}

const only = process.argv[2] ? [+process.argv[2] - 1] : LEVELS.map((_, i) => i);
let bad = 0;
for (const i of only) {
  try {
    const s = load(LEVELS[i]), r = solve(s);
    const moves = r.path ? r.path.replace(/\./g, '').length : 0;
    console.log(`missao ${i + 1} (${s.w}x${s.h}, ${s.need} diamantes): ` +
      (r.path ? `ok em ${r.ticks} passos (${moves} movimentos, ${r.states} estados) ${r.path}` : r.gaveUp ? `?? desisti com ${r.states} estados` : `IMPOSSIVEL (${r.states} estados)`));
    if (!r.path) bad++;
    if (LEVELS[i].includes('$')) {  // the secret treasure: can it be taken (and the mission still finished)?
      const c = solve(load(LEVELS[i], true));
      console.log(`   tesouro: ${c.path ? `ok em ${c.ticks} passos` : c.gaveUp ? '?? desisti' : 'IMPOSSIVEL DE PEGAR'}`);
      if (!c.path) bad++;
    }
  } catch (e) { console.log(`missao ${i + 1}: ERRO ${e.message}`); bad++; }
}
if (!LEVELS.length) { console.log('no levels found'); bad++; }
process.exit(bad || process.exitCode ? 1 : 0);
