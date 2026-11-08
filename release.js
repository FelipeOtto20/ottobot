// Makes a release of the robot's firmware and the app, in Portuguese and English, and (with --publish) publishes it on
// GitHub, where the app finds it by itself: .../releases/latest/download/latest.json (latest-en.json for the English app).
// The app checks every few hours, notifies with the notes, and updates the robot (firmware) and itself (APK).
// Before:  raise FW_VERSION in ottobot/ottobot.ino and/or VERSION_CODE in build-apk.js (only higher numbers count as new),
//          node build-en.cjs && node build-apk.js && node build-apk.js --en, then compile ottobot/ and ottobot_en/
//          (arduino-cli ... --output-dir .ottobot-build/output and .ottobot-build/output-en)
// Run:     node release.js "o que mudou" --en "what changed" --publish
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
const args = process.argv.slice(2).filter(a => a !== '--publish'), en = args.indexOf('--en');
const notes = (en < 0 ? args : args.slice(0, en)).join(' '), notesEn = en < 0 ? notes : args.slice(en + 1).join(' ');
const builds = [  // [suffix, firmware, apk, json, notes]
  ['', path.join(B, 'output', 'ottobot.ino.bin'), path.join(__dirname, 'ottobot.apk'), 'latest.json', notes],
  ['-en', path.join(B, 'output-en', 'ottobot_en.ino.bin'), path.join(__dirname, 'ottobot-en.apk'), 'latest-en.json', notesEn],
];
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
for (const [lang, sfx, bin] of [['pt', '', builds[0][1]], ['en', '-en', builds[1][1]]]) {
  fs.copyFileSync(bin, path.join(web, `ottobot-${lang}.bin`));
  const manifest = { name: `Ottobot (${lang === 'pt' ? 'português' : 'English'})`, version: String(fw), new_install_prompt_erase: true,
    builds: [{ chipFamily: 'ESP32-C3', parts: [{ path: 'bootloader.bin', offset: 0 }, { path: 'partitions.bin', offset: 0x8000 },
      { path: 'boot_app0.bin', offset: 0xe000 }, { path: `ottobot-${lang}.bin`, offset: 0x10000 }] }] };
  fs.writeFileSync(path.join(web, `manifest-${lang}.json`), JSON.stringify(manifest, null, 2) + '\n');
}
console.log(`release/ and instalar/: firmware ${fw}, app ${app}, pt + en`);

if (process.argv.includes('--publish')) {
  const tag = `fw${fw}-app${app}`;
  execFileSync(GH, ['release', 'create', tag, ...files.map(f => path.join(out, f)),
    '--repo', REPO, '--title', `Ottobot ${fw} / app ${app}`, '--notes', (notes || 'Melhorias') + (notesEn !== notes ? '\n\n🇺🇸 ' + notesEn : '')], { stdio: 'inherit' });
  console.log(`published: https://github.com/${REPO}/releases/tag/${tag}`);
}
