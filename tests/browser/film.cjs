// Films a game with a made-up camera, through the real EasySportStream, and watches it as a viewer. CODE=<test code> CHROME=<browser> SHOTS=<folder>
const { chromium, devices } = require('playwright-core');
const LOCAL = 'http://localhost:8840', SITE = 'https://skoor.ee';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errors = [], shot = async (p, n) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${n}.png` });
  const x = await b.newContext({ ...devices['iPhone 13'], permissions: ['camera', 'microphone'] });
  // The camera page answers only to https://skoor.ee: the local copy is shown under that name.
  await x.route(`${SITE}/**`, async (r) => { const q = r.request(), u = q.url().replace(SITE, LOCAL); const a = await x.request.fetch(u, { method: q.method(), headers: { ...q.headers(), origin: LOCAL, host: 'localhost:8840' }, data: q.postDataBuffer() ?? undefined }); await r.fulfill({ status: a.status(), headers: a.headers(), body: await a.body() }); });
  const p = await x.newPage(); p.on('pageerror', (e) => errors.push(`skoor: ${e.stack || e}`)); p.on('dialog', (d) => { console.log('dialog:', d.message()); d.accept(); });
  const until = async (name, f, ms = 40000) => { const t = Date.now(); let v; while (Date.now() - t < ms) { v = await f().catch((e) => String(e)); if (v === true) { console.log('PASS', name, `${Date.now() - t} ms`); return true; } await p.waitForTimeout(250); } console.log('FAIL', name, v); await shot(p, 'fail'); return false; };
  const bar = () => p.textContent('#cambar');
  try {
    const film = () => p.locator('#panel button', { hasText: 'Filmi mängu' });
    await p.goto(`${SITE}/v/5YTG`); await p.waitForSelector('.main:visible'); console.log(await film().count() === 0 ? 'PASS' : 'FAIL', 'no film button without the code');
    // As a person does it: the link opens the front page, then a court, then its button.
    await p.goto(`${SITE}/?film=${process.env.CODE}`); await until('the link says what to do', async () => /Filmimine on selles telefonis avatud/.test(await p.textContent('#panel'))); await shot(p, '0-link');
    console.log(/film=/.test(p.url()) ? 'FAIL' : 'PASS', 'the code leaves the address');
    await p.goto(`${SITE}/v/5YTG`); await film().click(); await p.click('text=Muuda mängu reegleid'); await p.waitForSelector('#sp');
    await p.selectOption('#sp', 'tennis'); await p.fill('#na', 'Mari'); await p.fill('#nb', 'Jaan'); await p.click('.main:visible');
    await p.waitForSelector('.inlink'); await shot(p, '1-ask'); await p.click('.inlink'); await p.click('.side.home .tap');
    await until('the camera page is ready', async () => /Alusta otsepilti/.test(await bar()) || bar()); await shot(p, '2-ready');
    await p.click('#cambar .go');
    if (!await until('live', async () => /OTSE/.test(await bar()) || bar(), 60000)) return;
    await p.waitForTimeout(1500); await shot(p, '3-live'); console.log('bar:', await bar());
    const link = await p.evaluate(() => new Promise((ok) => { addEventListener('message', (e) => e.data?.link && ok(e.data.link)); document.querySelector('#cam iframe').contentWindow.postMessage({ to: 'ess-film', do: 'state' }, 'https://easysportstream.com'); }));
    const v = await (await b.newContext({ ...devices['Pixel 7'] })).newPage(); v.on('pageerror', (e) => errors.push(`watch: ${e}`));
    await v.goto(link);
    await until('the viewer gets a moving picture', () => v.evaluate(() => [...document.querySelectorAll('video')].some((e) => e.videoWidth > 0 && e.currentTime > 0.5)));
    const score = () => v.evaluate(() => document.getElementById('scoreboard').innerText.replace(/\s+/g, ' '));
    await until('the viewer sees 15:0', async () => { const s = await score(); return (/Mari/.test(s) && /0:0 · 15:0/.test(s)) || s; });
    await p.click('.side.home .tap'); await until('a point reaches the viewer', async () => { const s = await score(); return /30:0/.test(s) || s; }, 10000);
    for (let i = 0; i < 6; i += 1) await p.click('.side.away .tap', { delay: 5 }); // 30:40, then the game, then 0:30
    await until('quick taps end with the right score', async () => { const s = await score(); return /0:1 · 0:30/.test(s) || s; }, 15000); await shot(v, '4-viewer');
    await until('the bar counts the viewer', async () => /1 vaataja/.test(await bar()) || bar());
    await p.click('#golive'); await until('the court says that it is being filmed', async () => { const l = (await (await x.request.get(`${LOCAL}/api/now`)).json()).live[0]; return l?.filmed === true || JSON.stringify(l); }, 15000);
    const seen = JSON.stringify(await (await x.request.get(`${LOCAL}/api/now`)).json()); console.log(/easysportstream|\/w\//.test(seen) ? 'FAIL' : 'PASS', 'the link is not told to the public');
    await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(800); await shot(p, '5-landscape'); await p.setViewportSize({ width: 390, height: 664 });
    await p.click('#cambar button:last-child'); await until('filming stops, the game goes on', async () => (await p.locator('#cam').count()) === 0 && await p.locator('.tap').count() === 2, 8000);
    await until('the sign goes away', async () => { const l = (await (await x.request.get(`${LOCAL}/api/now`)).json()).live[0]; return l?.filmed === false || JSON.stringify(l); }, 15000);
    await until('the viewer is told', async () => !(await v.evaluate(() => document.getElementById('scoreboard').style.display !== 'none')), 20000);
  } finally { console.log('errors', errors); await b.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
