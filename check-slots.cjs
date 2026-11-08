// Run: node check-slots.cjs. Reads the Caca-niquel tables from ottobot.ino and checks the odds by exact enumeration
// (same rules as slotPay: three alike, two 7s, a pair, a lone 7 gives the bet back).
const assert = require('node:assert/strict');
const ino = require('node:fs').readFileSync(require('node:path').join(__dirname, 'ottobot', 'ottobot.ino'), 'utf8');
const arr = name => ino.match(new RegExp(name + '\\[SLOT_N\\] = \\{([^}]+)\\}'))[1].split(',').map(Number);
const W = arr('SLOT_W'), TRIPLE = arr('SLOT_TRIPLE'), BET = +ino.match(/SLOT_BET = (\d+)/)[1], SEVEN = 5;
const total = W.reduce((a, b) => a + b, 0);
let back = 0, p777 = 0;
for (let a = 0; a < W.length; a++) for (let b = 0; b < W.length; b++) for (let c = 0; c < W.length; c++) {
  const p = W[a] * W[b] * W[c] / total ** 3, sevens = (a === SEVEN) + (b === SEVEN) + (c === SEVEN);
  const pay = a === b && b === c ? TRIPLE[a] : sevens === 2 ? 50 : a === b || b === c || a === c ? 12 : sevens ? BET : 0;
  back += p * pay;
  if (a === SEVEN && b === SEVEN && c === SEVEN) p777 = p;
}
const rtp = back / BET;
assert(rtp > 0.7 && rtp < 0.9, `pays back ${(rtp * 100).toFixed(1)}%: should lose a little on average, never be a coin farm`);
assert(TRIPLE[SEVEN] === 350 && Math.max(...TRIPLE) === 350, '777 is the top prize');
assert(1 / p777 > 1000, '777 is rare');
console.log(`OK: pays back ${(rtp * 100).toFixed(1)}% on average, 777 once in ${Math.round(1 / p777)} spins.`);
