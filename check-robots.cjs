// Checks the app's robot list logic (app/assets/index.html): old two-robot prefs migrate, and the chosen robot never
// adopts another one (by id, or by home IP for firmware without an id). Run: node check-robots.cjs
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const html = fs.readFileSync(__dirname + '/app/assets/index.html', 'utf8');
const code = html.slice(html.indexOf('// Robots: as many'), html.indexOf('function syncNativeRobot'));
const run = prefs => {
  const ctx = {A: {get: k => (k in prefs ? prefs[k] : null), set: (k, v) => { prefs[k] = v; }}, JSON, Math};
  vm.createContext(ctx);
  vm.runInContext('const cfg=(k,d)=>{ const v=A.get(k); return v==null||v===""?d:v; };' +
    'const put=(k,v)=>A.set(k,v==null?null:String(v));' + code +
    ';this.t={robots,set active(v){activeRobot=v},rightRobot,R};', ctx);
  return ctx.t;
};

const t = run({ip1: '192.168.33.228', robot2Added: '1', robot2Type: 's3', ip2: '192.168.33.50', activeRobot: '1'});
assert.equal(t.robots.length, 2);
assert.equal(t.R().type, 's3');
t.active = 0;  // OLED 1, no id yet
assert.equal(t.rightRobot({hw: 'oled', id: 'C248', home: ''}), false);                // a new robot on his own network
assert.equal(t.rightRobot({hw: 'oled', id: 'C248', home: '192.168.33.60'}), false);   // a new robot on the home Wi-Fi
assert.equal(t.rightRobot({hw: 'oled', id: 'AB12', home: '192.168.33.228'}), true);   // himself, newer firmware
assert.equal(t.rightRobot({hw: 'oled', home: '192.168.33.228'}), true);               // himself, old firmware
assert.equal(t.rightRobot({hw: 's3-480', home: '192.168.33.228'}), false);
t.robots[0].id = 'AB12';
t.robots.push({name: 'Ottobot C248', type: 'oled', id: 'C248', ip: ''});
assert.equal(t.rightRobot({hw: 'oled', id: 'C248', home: ''}), false);
t.active = 2;
assert.equal(t.rightRobot({hw: 'oled', id: 'C248', home: ''}), true);
assert.equal(t.rightRobot({hw: 'oled', id: 'AB12', home: '192.168.33.228'}), false);
console.log('robots ok');
