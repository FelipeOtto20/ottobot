// node check-release.cjs — verify the signed AAB's Android entry points and WebView bridge after R8.
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');
const { execFileSync } = require('child_process');

const root = __dirname;
const bundle = path.join(root, 'ottobot.aab');
const bundletool = process.env.BUNDLETOOL_JAR || path.join(root, '.ottobot-build', 'bundletool.jar');
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const xml = run('java', ['-jar', bundletool, 'dump', 'manifest', '--bundle=' + bundle, '--module=base']);
const pkg = xml.match(/\bpackage="([^"]+)"/)[1];
assert.equal(pkg, 'com.otto.bot');
const version = xml.match(/android:versionCode="(\d+)"/)[1];
const work = path.join(root, '.ottobot-build', 'release-check');
fs.mkdirSync(work, { recursive: true });
const metadata = 'BUNDLE-METADATA/com.android.tools.build.obfuscation/proguard.map';
run('jar', ['xf', bundle, 'base/dex/classes.dex', metadata], work);
const mapping = fs.readFileSync(path.join(work, metadata), 'utf8');
assert.match(mapping, /^# compiler: R8$/m, 'The bundle must include its R8 mapping');
assert.equal(mapping, fs.readFileSync(path.join(root, `ottobot-r8-mapping-v${version}.txt`), 'utf8'));

const dex = fs.readFileSync(path.join(work, 'base/dex/classes.dex'));
assert.equal(dex.subarray(0, 3).toString(), 'dex');
const u32 = at => dex.readUInt32LE(at);
function uleb(at) {
  let value = 0, shift = 0, byte;
  do { byte = dex[at++]; value |= (byte & 127) << shift; shift += 7; } while (byte & 128);
  return { value, next: at };
}
const strings = Array.from({ length: u32(56) }, (_, i) => {
  const start = uleb(u32(u32(60) + i * 4)).next;
  return dex.toString('utf8', start, dex.indexOf(0, start));
});
const types = Array.from({ length: u32(64) }, (_, i) => strings[u32(u32(68) + i * 4)]);
const classes = new Map(Array.from({ length: u32(96) }, (_, i) => {
  const at = u32(100) + i * 32;
  return [types[u32(at)], at];
}));
const descriptor = name => 'L' + name.replace(/\./g, '/') + ';';
const components = [...xml.matchAll(/<(?:activity|service|receiver)\b[^>]*android:name="([^"]+)"/g)]
  .map(m => m[1].startsWith('.') ? pkg + m[1] : m[1]);
assert(components.length >= 6, 'Expected manifest components');
for (const name of components) assert(classes.has(descriptor(name)), `R8 removed or renamed ${name}`);

const bridge = descriptor(pkg + '.MainActivity$Bridge');
assert(classes.has(bridge), 'R8 must keep the WebView bridge class');
const dir = u32(classes.get(bridge) + 20);
assert(dir > 0, 'Bridge runtime annotations must survive');
const annotated = new Set();
for (let i = 0; i < u32(dir + 8); i++) {
  const entry = dir + 16 + u32(dir + 4) * 8 + i * 8;
  const method = u32(92) + u32(entry) * 8;
  const name = strings[u32(method + 4)];
  const set = u32(entry + 4);
  for (let j = 0; j < u32(set); j++) {
    const annotation = u32(set + 4 + j * 4);
    if (dex[annotation] === 1 && types[uleb(annotation + 1).value] === 'Landroid/webkit/JavascriptInterface;') annotated.add(name);
  }
}
const source = fs.readFileSync(path.join(root, 'app/java/com/otto/bot/MainActivity.java'), 'utf8');
const exposed = [...source.matchAll(/@JavascriptInterface\s+public\s+\w+\s+(\w+)\(/g)].map(m => m[1]);
assert(exposed.length > 0);
for (const name of exposed) assert(annotated.has(name), `WebView method ${name} lost its name or annotation`);
run('java', ['-jar', bundletool, 'validate', '--bundle=' + bundle]);
assert.match(run('jarsigner', ['-verify', bundle]), /jar verified\./);
console.log(`OK: ${pkg}, versionCode ${version}, R8 mapping, ${components.length} Android components, ${exposed.length} annotated bridge methods, bundle structure and signature.`);
