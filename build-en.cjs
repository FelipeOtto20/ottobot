// Makes the English build from the Portuguese sources, with the pairs in en.cjs (and en-app.cjs):
//   ottobot_en/ottobot_en.ino + setup_page.h   the English Arduino sketch (its ottobot_apk.h comes from build-apk.js --en)
//   .ottobot-build/app-en/, lab-en.html          what build-apk.js --en packs into ottobot-en.apk
// Run after changing the Portuguese code:  node build-en.cjs && node build-apk.js --en
// It lists pairs that no longer match (the Portuguese text changed: fix en.cjs) and lines that still look Portuguese.
const fs = require('fs');
const path = require('path');

const T = require('./en.cjs');
const B = path.join(__dirname, '.ottobot-build');
const OUT = { 'ottobot/ottobot.ino': 'ottobot_en/ottobot_en.ino', 'ottobot/setup_page.h': 'ottobot_en/setup_page.h', 'ottobot-lab.html': '.ottobot-build/lab-en.html' };
fs.mkdirSync(path.join(__dirname, 'ottobot_en'), { recursive: true });
fs.rmSync(path.join(B, 'app-en'), { recursive: true, force: true });
fs.cpSync(path.join(__dirname, 'app'), path.join(B, 'app-en'), { recursive: true, filter: f => !/keystore|[\\/]tests$/.test(f) });

const PT = /[áàâãéêíóôõúçÁÂÃÉÊÍÓÔÚÇ]|\b(voce|você|nao|não|está|toque|toques|segure|jogo|jogos|moedas|robô|telinha|ajustes|salvar|agora|hoje|amanhã|amanha|noite|bom|boa|para|com|sem|uma|seu|sua|mais|menos|ligado|desligado|conectado|procurando|pronto|recorde|fase|fases|vezes|perto|longe|quando|depois|ainda|muito|nada|tudo|ele|ela)\b/i;
let missing = 0, left = 0;
for (const [file, pairs] of Object.entries(T)) {
  const to = OUT[file] || file.replace(/^app\//, '.ottobot-build/app-en/');
  let s = fs.readFileSync(path.join(__dirname, file), 'utf8');
  for (const [pt, en] of [...pairs].sort((a, b) => b[0].length - a[0].length)) {
    if (!s.includes(pt)) { console.log(`not found in ${file}: ${pt.slice(0, 90)}`); missing++; continue; }
    s = s.split(pt).join(en);  // (split/join: a "$'" in the English text must stay literal)
  }
  fs.writeFileSync(path.join(__dirname, to), s);
  // what still looks Portuguese: string literals in C, any non-comment line elsewhere
  const c = /\.(ino|h)$/.test(file);
  if (file !== 'ottobot-lab.html') s.split('\n').forEach((line, i) => {  // (the lab page: only its screen names are used)
    if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
    const text = c ? (line.replace(/\/\/.*$/, '').match(/"(?:[^"\\]|\\.)*"/g) || []).join(' ') : line.replace(/\/\/ .*$/, '');
    if (PT.test(text) && left++ < 400) console.log(`${to}:${i + 1}: ${line.trim().slice(0, 160)}`);
  });
}
console.log(`${missing} pairs not found, ${left} lines that may still be Portuguese`);
