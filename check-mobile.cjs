// Run: node check-mobile.cjs (no packages required).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, 'app/assets/index.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, 'app/assets/mobile.css'), 'utf8');
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
assert.equal(ids.length, new Set(ids).size, 'Duplicate control IDs');
assert(html.includes('href="mobile.css"'), 'Offline stylesheet must be linked');
assert(!html.includes('maximum-scale'), 'Users must be able to zoom');
const home = html.split('<section class="page" id="p-home">')[1].split('</section>')[0];
assert.equal((home.match(/class="home-group"/g) || []).length, 4);
for (const id of ['tiles','games','pomoBtn','songList','videoBtn','dateList','diaryChart','traitTitle','medalGrid','reacts','looks','noteForm']) {
  assert(home.includes(`id="${id}"`), `Missing home control: ${id}`);
}
const beforeGroups = home.split('<details')[0];
assert(beforeGroups.includes('id="games"'), 'Games and stop control must remain directly accessible');
assert(beforeGroups.includes('id="playExit"'), 'Stop game must remain directly accessible');
for (const tab of ['home','shop','chat','near','set']) {
  assert(ids.includes('p-' + tab), `Missing page: ${tab}`);
  assert(html.includes(`data-tab="${tab}"`), `Missing navigation: ${tab}`);
}
for (const script of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) {
  new vm.Script(script[1]);
}
assert(css.includes('@media(max-width:360px)'), 'Small phone layout missing');
assert(css.includes('prefers-reduced-motion'), 'Reduced motion support missing');
console.log('OK: controls, groups, navigation, zoom, offline CSS and JavaScript syntax.');
