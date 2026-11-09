// Makes a release of the robot's firmware and the app, in Portuguese, English and Turkish (when built), and (with --publish) publishes it on
// GitHub, where the app finds it by itself: .../releases/latest/download/latest.json (latest-en.json for the English app).
// The app checks every few hours, notifies with the notes, and updates the robot (firmware) and itself (APK).
// Before:  raise FW_VERSION in ottobot/ottobot.ino and/or VERSION_CODE in build-apk.js (only higher numbers count as new),
//          node build-en.cjs && node build-apk.js && node build-apk.js --en, then compile ottobot/ and ottobot_en/
//          (arduino-cli ... --output-dir .ottobot-build/output and .ottobot-build/output-en)
// Turkish: node build-en.cjs --tr && node build-apk.js --tr, compile ottobot_tr/ (--output-dir .ottobot-build/output-tr)
// Run:     node release.js "o que mudou" --en "what changed" --tr "neler değişti" --publish
// It also refreshes instalar/ (the web installer: copy it to docs/instalar in the GitHub repo).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const REPO = 'FelipeOtto20/ottobot';
const GH = 'C:/Program Files/GitHub CLI/gh.exe';
const B = path.join(__dirname, '.ottobot-build');
const out = path.join(__dirname, 'release');
const web = path.join(__dirname, 'instalar');
const fw = +(fs.readFileSync(path.join(__dirname, 'ottobot', 'ottobot.ino'), 'utf8').match(/#define FW_VERSION (\d+)/) || [])[1];
const app = +(fs.readFileSync(path.join(__dirname, 'build-apk.js'), 'utf8').match(/VERSION_CODE = (\d+)/) || [])[1];
const args = process.argv.slice(2).filter(a => a !== '--publish'), at = f => { const i = args.indexOf(f); return i < 0 ? args.length : i; };
const part = (from, to) => args.slice(from, to).filter(a => !/^--(en|tr)$/.test(a)).join(' ');
const cut = Math.min(at('--en'), at('--tr')), notes = part(0, cut);
const notesEn = at('--en') < args.length ? part(at('--en') + 1, at('--tr') > at('--en') ? at('--tr') : args.length) : notes;
const notesTr = at('--tr') < args.length ? part(at('--tr') + 1, at('--en') > at('--tr') ? at('--en') : args.length) : notesEn;
const builds = [  // [suffix, firmware, apk, json, notes]
  ['', path.join(B, 'output', 'ottobot.ino.bin'), path.join(__dirname, 'ottobot.apk'), 'latest.json', notes],
  ['-en', path.join(B, 'output-en', 'ottobot_en.ino.bin'), path.join(__dirname, 'ottobot-en.apk'), 'latest-en.json', notesEn],
  ['-tr', path.join(B, 'output-tr', 'ottobot_tr.ino.bin'), path.join(__dirname, 'ottobot-tr.apk'), 'latest-tr.json', notesTr],
].filter(([sfx, bin]) => sfx !== '-tr' || fs.existsSync(bin));
if (!fw || !app || builds.some(([, bin, apk]) => !fs.existsSync(bin) || !fs.existsSync(apk))) throw new Error('compile both firmwares and build both apps first');

fs.mkdirSync(out, { recursive: true });
const files = [];
for (const [sfx, bin, apk, json, text] of builds) {
  fs.copyFileSync(bin, path.join(out, `ottobot${sfx}.bin`));
  fs.copyFileSync(apk, path.join(out, `ottobot${sfx}.apk`));
  const latest = { fw, app, fwUrl: `ottobot${sfx}.bin`, appUrl: `ottobot${sfx}.apk`, notes: text, date: new Date().toISOString().slice(0, 10) };
  fs.writeFileSync(path.join(out, json), JSON.stringify(latest, null, 2) + '\n');
  files.push(json, `ottobot${sfx}.bin`, `ottobot${sfx}.apk`);
}

// Web installer (ESP Web Tools): bootloader, partition table, boot_app0 and the app, at the ESP32-C3 offsets
const core = path.join(process.env.LOCALAPPDATA, 'Arduino15', 'packages', 'esp32', 'hardware', 'esp32');
const coreVer = fs.readdirSync(core).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop();
fs.copyFileSync(path.join(B, 'output', 'ottobot.ino.bootloader.bin'), path.join(web, 'bootloader.bin'));
fs.copyFileSync(path.join(B, 'output', 'ottobot.ino.partitions.bin'), path.join(web, 'partitions.bin'));
fs.copyFileSync(path.join(core, coreVer, 'tools', 'partitions', 'boot_app0.bin'), path.join(web, 'boot_app0.bin'));
const NAMES = { pt: 'português', en: 'English', tr: 'Türkçe' };
for (const [sfx, bin] of builds) {
  const lang = sfx.slice(1) || 'pt';
  fs.copyFileSync(bin, path.join(web, `ottobot-${lang}.bin`));
  const manifest = { name: `Ottobot (${NAMES[lang]})`, version: String(fw), new_install_prompt_erase: true,
    builds: [{ chipFamily: 'ESP32-C3', parts: [{ path: 'bootloader.bin', offset: 0 }, { path: 'partitions.bin', offset: 0x8000 },
      { path: 'boot_app0.bin', offset: 0xe000 }, { path: `ottobot-${lang}.bin`, offset: 0x10000 }] }] };
  fs.writeFileSync(path.join(web, `manifest-${lang}.json`), JSON.stringify(manifest, null, 2) + '\n');
}
console.log(`release/ and instalar/: firmware ${fw}, app ${app}, ${builds.map(b => b[0].slice(1) || 'pt').join(' + ')}`);

if (process.argv.includes('--publish')) {
  const tag = `fw${fw}-app${app}`;
  execFileSync(GH, ['release', 'create', tag, ...files.map(f => path.join(out, f)),
    '--repo', REPO, '--title', `Ottobot ${fw} / app ${app}`, '--notes', (notes || 'Melhorias') + (notesEn !== notes ? '\n\n🇺🇸 ' + notesEn : '') + (notesTr !== notesEn ? '\n\n🇹🇷 ' + notesTr : '')], { stdio: 'inherit' });
  console.log(`published: https://github.com/${REPO}/releases/tag/${tag}`);
}
