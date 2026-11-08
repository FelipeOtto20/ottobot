const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function main() {
  const notificationsOnly = process.argv.includes('--notifications');
  const check = process.argv.includes('--check') || notificationsOnly;
  const assets = path.resolve(__dirname, process.env.ASSETS || '../app/assets');  // English: ASSETS=../.ottobot-build/app-en/assets
  const files = { '/': 'index.html', '/index.html': 'index.html', '/mobile.css': 'mobile.css', '/screens.js': 'screens.js', '/missoes.js': 'missoes.js' };
  const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
  const server = http.createServer((req, res) => {
    const name = files[(req.url || '/').split('?')[0]];
    if (!name) { res.writeHead(404); res.end(); return; }
    res.setHeader('Content-Type', types[path.extname(name)] + '; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    const stream = fs.createReadStream(path.join(assets, name));
    stream.on('error', () => { res.statusCode = 500; res.end(); });
    stream.pipe(res);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: check });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    if (check) await context.addInitScript(() => {
      localStorage.setItem('name', 'Otto');
      localStorage.setItem('gender', 'm');
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.stack || error.message));
    let robotState = null, aiReply = { fala: 'Oba! Vamos brincar.', acao: 'alegria' };
    if (check) await context.route('**/*', async route => {
      const address = new URL(route.request().url());
      if (address.hostname === '127.0.0.1') return route.continue();
      if (address.hostname === 'generativelanguage.googleapis.com') {
        return route.fulfill({ json: { candidates: [{ content: { parts: [{ text: typeof aiReply === 'string' ? aiReply : JSON.stringify(aiReply) }] } }] } });
      }
      if (robotState && address.pathname.startsWith('/api/')) return route.fulfill({ json: address.pathname === '/api/state' ? robotState : {} });
      return route.abort();
    });
    const url = `http://127.0.0.1:${server.address().port}/`;
    await page.goto(url);
    if (!check) {
      console.log(`Prévia do OttoBot aberta em formato celular: ${url}`);
      console.log('Feche a janela ou pressione Ctrl+C para encerrar. O robô aparece desconectado nesta prévia.');
      browser.on('disconnected', () => server.close());
      process.once('SIGINT', () => { browser.close(); server.close(); });
      return;
    }
    const output = path.join(__dirname, 'screenshots');
    fs.mkdirSync(output, { recursive: true });
    if (!notificationsOnly) {
    for (const width of [320, 390, 430, 768]) {
      await page.setViewportSize({ width, height: 844 });
      for (const tab of ['home', 'chat', 'shop', 'near', 'set']) {
        await page.locator(`nav button[data-tab="${tab}"]`).click();
        await page.locator(`#p-${tab}`).waitFor({ state: 'visible' });
        assert.equal(await page.locator('.page:visible').count(), 1, 'Only one tab should be visible');
        const overflow = await page.locator(`#p-${tab}`).evaluate(el => el.scrollWidth > el.clientWidth + 1);
        assert(!overflow, `${tab} overflows horizontally at ${width}px`);
        await page.locator(`#p-${tab}`).evaluate(el => { el.scrollTop = 0; });
        await page.screenshot({ path: path.join(output, `${tab}-${width}.png`) });
      }
      await page.locator('nav button[data-tab="home"]').click();
      for (const [grid, button, total] of [['tiles', 'moreActions', 10], ['games', 'moreGames', 15]]) {
        assert.equal(await page.locator(`#${grid} .tile:visible`).count(), 3, 'Shortcuts start compact');
        await page.locator('#' + button).click();
        assert.equal(await page.locator(`#${grid} .tile:visible`).count(), total, 'All shortcuts remain accessible');
        assert(!(await page.locator('#p-home').evaluate(el => el.scrollWidth > el.clientWidth + 1)));
        await page.locator('#' + button).click();
      }
      for (const group of ['Brincar', 'Rotina', 'Meu Otto', 'Telinha']) {
        const details = page.locator('.home-group').filter({ has: page.locator('summary b', { hasText: group }) });
        await details.locator('summary').click();
        assert.equal(await details.getAttribute('open'), '', `${group} should expand`);
        const overflow = await page.locator('#p-home').evaluate(el => el.scrollWidth > el.clientWidth + 1);
        assert(!overflow, `${group} overflows horizontally at ${width}px`);
        await details.locator('summary').click();
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('nav button[data-tab="chat"]').click();
    await page.locator('#say').fill('Minha mensagem');
    await page.locator('#sendChat').click();
    await page.locator('#secAi[open]').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#say').inputValue(), 'Minha mensagem', 'Setup must preserve unsent text');
    await page.locator('#settingsSearch').fill('inteligência');
    assert.equal(await page.locator('#p-set>.sec:visible').count(), 1, 'Settings search handles accents');
    await page.locator('#settingsSearch').fill('sem resultado 123');
    await page.locator('#settingsEmpty').waitFor({ state: 'visible' });
    await page.locator('#settingsSearch').fill('');
    await page.locator('nav button[data-tab="near"]').click();
    assert(await page.locator('#calib').isDisabled(), 'No calibration without a fresh beacon');
    await page.evaluate(() => onPerms({ scan: false, notify: true, btOn: true }));
    assert.equal(await page.locator('#rssiTxt').textContent(), 'Sem permissão');
    await page.evaluate(() => onPerms({ scan: true, notify: true, btOn: false }));
    assert.equal(await page.locator('#rssiTxt').textContent(), 'Bluetooth desligado');
    await page.evaluate(() => {
      onPerms({ scan: true, notify: true, btOn: true });
      put('rssi', -60); put('seenAt', Date.now()); onBeacon({ rssi: -60 });
    });
    assert(!(await page.locator('#calib').isDisabled()));
    await page.locator('#calib').click();
    assert.equal(await page.evaluate(() => cfg('near')), '-66', 'Calibration keeps the six dBm margin');
    await page.evaluate(() => { beacon.t = Date.now() - 9000; renderNear(); });
    assert(await page.locator('#calib').isDisabled(), 'Stale beacons cannot calibrate');
    const timeout = await page.evaluate(async () => {
      const original = A.http; A.http = () => {};
      try { return await http('GET', '/test-timeout', '', {}, 5); }
      finally { A.http = original; }
    });
    assert.equal(timeout.body, 'timeout', 'AI request timeout releases the caller');
    await page.evaluate(() => put('aiKey', 'preview-test-key'));
    aiReply = { fala: 'Uma resposta bem comprida para verificar o limite da telinha. '.repeat(5), acao: 'acao-inexistente', depois: ['alegria', 'invalida'] };
    const reply = await page.evaluate(() => gemini([{ role: 'user', parts: [{ text: 'Oi' }] }], ''));
    assert(reply.fala.length <= 120, 'Speech fits the robot screen');
    assert.equal(reply.acao, 'nenhuma', 'Unknown actions are ignored');
    assert.deepEqual(reply.depois, ['alegria']);
    aiReply = 'JSON incompleto';
    await page.locator('nav button[data-tab="chat"]').click();
    await page.locator('#say').fill('Responda');
    await page.locator('#sendChat').click();
    await page.locator('[data-retry]').waitFor({ state: 'visible' });
    assert(!(await page.locator('#sendChat').isDisabled()), 'An AI error releases the composer');
    aiReply = { fala: 'Funcionou!', acao: 'alegria' };
    await page.locator('[data-retry]').last().click();
    await page.locator('.msg.bot .bubble').filter({ hasText: 'Funcionou!' }).waitFor({ state: 'visible' });
    assert.equal(await page.locator('.msg.me').count(), 1, 'Retry must not duplicate the user message');
    }
    robotState = { mode: 0, love: 75, needy: 1, fw: 1, app: 0, screen: 'normal', keys: 'normal',
      smode: 1, interval: 10, sleep: 10, bfrom: 1260, bto: 420, vol: 50, sound: 1, qfrom: 1320, qto: 420,
      home: '192.0.2.1', ssid: 'Rede de teste', apdef: 0, fps: 20, loopMax: 30, heap: 100000, heapMin: 90000,
      temp: 35, up: 600, reset: 1, coins: 250, earned: 40, dates: '', medals: 0 };
    await page.evaluate(() => poll());
    await page.locator('#conn.on').waitFor({ state: 'visible' });
    await page.locator('nav button[data-tab="set"]').click();
    await page.evaluate(() => {
      window.notificationAllowed = false;
      window.accessRequested = false;
      A.notificationAccess = () => window.notificationAllowed;
      A.askNotificationAccess = () => { window.accessRequested = true; };
      window.notificationTests = [];
      const original = A.http;
      A.http = (id, method, url, headers, body) => {
        if (url.endsWith('/api/say')) {
          window.notificationTests.push(new URLSearchParams(body).get('t'));
          __http(id, 200, JSON.stringify(st));
        } else original(id, method, url, headers, body);
      };
      renderPhoneNotifications();
    });
    await page.locator('#secPhoneNotifications').evaluate(el => { el.open = true; });
    assert.equal(await page.locator('#phoneNotificationMode').inputValue(), 'title', 'Title only by default');
    assert(!(await page.locator('#phoneNotifications').isChecked()), 'Relay starts disabled');
    await page.locator('#phoneNotifications').check();
    assert.match(await page.locator('#phoneNotificationStatus').textContent(), /Permita o acesso/);
    await page.locator('#phoneNotificationAccess').click();
    assert(await page.evaluate(() => window.accessRequested), 'The access button opens Android settings');
    await page.evaluate(() => { window.notificationAllowed = true; onResumeApp(); });
    assert.match(await page.locator('#phoneNotificationStatus').textContent(), /Pronto para receber/);
    await page.locator('#testPhoneNotification').click();
    await page.locator('#phoneNotificationMode').selectOption('text');
    await page.locator('#testPhoneNotification').click();
    assert.deepEqual(await page.evaluate(() => window.notificationTests), ['WhatsApp: Ana', 'WhatsApp: Ana - Oi! Esta e uma notificacao de teste.']);
    assert.equal(await page.evaluate(() => cfg('phoneNotificationMode')), 'text', 'Display mode persists');
    await page.locator('#secPhoneNotifications').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(output, 'notifications-390.png') });
    await page.locator('#phoneNotifications').uncheck();
    await page.evaluate(() => onResumeApp());
    assert(!(await page.locator('#phoneNotifications').isChecked()), 'Turning relay off survives resume');
    for (const width of [320, 390, 430, 768]) {
      await page.setViewportSize({ width, height: 844 });
      await page.locator('#p-set').evaluate(el => el.querySelectorAll('.sec').forEach(d => { d.open = true; }));
      assert(!(await page.locator('#p-set').evaluate(el => el.scrollWidth > el.clientWidth + 1)), `Connected settings overflow at ${width}px`);
      await page.locator('#p-set').evaluate(el => { el.scrollTop = 0; });
      await page.screenshot({ path: path.join(output, `settings-connected-${width}.png`) });
    }
    assert.deepEqual(errors, [], 'JavaScript runtime errors');
    console.log(notificationsOnly ? 'OK: notificações desativadas por padrão, acesso do Android, retorno dos ajustes, título/texto, envio para /api/say, persistência e layout em 4 larguras.' : 'OK: 5 telas em 4 larguras; atalhos, busca, calibração, permissões, IA simulada, limite de fala, timeout e nova tentativa. Sem erros de JavaScript ou rolagem horizontal.');
    console.log(`Capturas: ${output}`);
    await browser.close();
    server.close();
  } catch (error) {
    if (browser) await browser.close();
    server.close();
    throw error;
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
