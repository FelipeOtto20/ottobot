// Turkish build (node build-en.cjs --tr): the en.cjs pairs, with each English text piece of their replacement swapped
// through tr-map.json {English: Turkish}. Pieces not in the map stay as they are (keys, ids, class names).
// The OLED font has no accents: the sketch's Turkish letters are folded to ASCII (the app's ascii() does the same for the AI).
const MAP = require('./tr-map.json');
const RX = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|>([^<>{}\n"?:]+)</g;  // same pieces as the ones listed for tr-map.json
const FOLD = { ç: 'c', Ç: 'C', ğ: 'g', Ğ: 'G', ı: 'i', İ: 'I', ö: 'o', Ö: 'O', ş: 's', Ş: 'S', ü: 'u', Ü: 'U', â: 'a', '’': "'" };
const has = k => Object.prototype.hasOwnProperty.call(MAP, k);

function tr(v) {
  if (has(v)) return MAP[v];  // a whole value (text outside quotes, template literals)
  return v.replace(RX, (m, dq, sq, tag) =>
    dq !== undefined ? (has(dq) ? `"${MAP[dq]}"` : m)
    : sq !== undefined ? (has(sq) ? `'${MAP[sq].replace(/\\?'/g, "\\'")}'` : m)
    : has(tag) ? `>${MAP[tag]}<` : m);
}

module.exports = en => Object.fromEntries(Object.entries(en).map(([file, pairs]) => [file, pairs.map(([pt, e]) => {
  const t = tr(e);
  return [pt, file === 'ottobot/ottobot.ino' ? t.replace(/[çÇğĞıİöÖşŞüÜâ’]/g, c => FOLD[c]) : t];
})]));

// fixes on the finished files: Turkish dates are day/month, the weather search in Turkish, plural "s" endings dropped
const AFTER = {
  'ottobot/ottobot.ino': [['DAYS[tm.tm_wday], tm.tm_mon + 1, tm.tm_mday,', 'DAYS[tm.tm_wday], tm.tm_mday, tm.tm_mon + 1,'],
    ['\\"use 8 to 63 letters, numbers or symbols\\"', '\\"8-63 harf, rakam veya sembol kullanin\\"']],
  'app/assets/index.html': [['language=en&', 'language=tr&'], ["const ascii=s=>s.replace(", "const ascii=s=>s.replace(/ı/g,'i').replace("], ["?'':'s'}", "?'':''}"],
    ['">Confirm 🪙 ${p}<', '">Onayla 🪙 ${p}<']],
};
module.exports.after = (file, s) => {
  for (const [a, b] of AFTER[file] || []) {
    if (!s.includes(a)) console.log(`tr.cjs: not found in ${file}: ${a}`);
    s = s.split(a).join(b);
  }
  return s;
};
