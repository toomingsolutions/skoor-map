// One phone keeps the score, another scans its QR code and films, a third device watches. CODE=<test code> CHROME=<browser> SHOTS=<folder>
const { chromium, devices } = require('playwright-core');
const LOCAL = 'http://localhost:8840', SITE = 'https://skoor.ee';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errors = [], shot = async (p, n) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${n}.png` });
  const phone = async () => {
  const x = await b.newContext({ ...devices['iPhone 13'], permissions: ['camera', 'microphone'] });
  // The camera page answers only to https://skoor.ee: the local copy is shown under that name.
  await x.route(`${SITE}/**`, async (r) => { const q = r.request(), u = q.url().replace(SITE, LOCAL); const a = await x.request.fetch(u, { method: q.method(), headers: { ...q.headers(), origin: LOCAL, host: 'localhost:8840' }, data: q.postDataBuffer() ?? undefined }); await r.fulfill({ status: a.status(), headers: a.headers(), body: await a.body() }); });
  const p = await x.newPage(); p.on('pageerror', (e) => errors.push(`skoor: ${e.stack || e}`)); p.on('dialog', (d) => { console.log('dialog:', d.message()); d.accept(); }); return p; };
  const A = await phone(), B = await phone();
  const until = async (name, f, ms = 40000) => { const t = Date.now(); let v; while (Date.now() - t < ms) { v = await f().catch((e) => String(e)); if (v === true) { console.log('PASS', name, `${Date.now() - t} ms`); return true; } await A.waitForTimeout(250); } console.log('FAIL', name, v); await shot(A, 'fail-a'); await shot(B, 'fail-b'); return false; };
  const bar = (p) => p.textContent('#cambar'), has = (p, re) => async () => { const s = await bar(p); return re.test(s) || s; };
  const now = async () => (await (await A.request.get(`${LOCAL}/api/now`)).json()).live[0];
  try {
    await A.goto(`${SITE}/?film=${process.env.CODE}`); await A.waitForSelector('text=Filmimine on selles'); await A.goto(`${SITE}/v/5YTG`); await A.locator('#panel button', { hasText: 'Filmi mängu' }).click(); await A.click('text=Muuda mängu reegleid'); await A.waitForSelector('#sp');
    await A.selectOption('#sp', 'volleyball'); await A.fill('#na', 'Karud'); await A.fill('#nb', 'Hundid'); await A.check('#lv'); await A.click('.main:visible');
    await A.click('text=Nõus, filmi teise telefoniga'); await until('the QR code', async () => (await A.locator('.filmqr svg').count()) === 1); await shot(A, 'q1-code');
    const link = await A.evaluate(() => `https://skoor.ee/f#${JSON.parse(Object.entries(localStorage).find(([k, v]) => /"room":"/.test(v))[1]).room}`); // what the code says
    await A.click('.main:visible'); await A.waitForSelector('.tap'); await until('the scorer waits', has(A, /Ootan teist telefoni/)); await A.click('.side.home .tap'); await shot(A, 'q2-waiting');
    await B.goto(link); await B.waitForSelector('text=Nõus, alusta otsepilti'); await shot(B, 'q3-agree'); await B.click('.main:visible');
    if (!await until('it goes live by itself', has(B, /OTSE/), 60000)) return; await until('it sees the score', has(B, /Karud0:0Hundid1:0/));
    await until('the scorer sees that it films', has(A, /VIDEO/)); await until('the map says that it is being filmed', async () => (await now())?.filmed === true, 15000);
    const v = await (await b.newContext({ ...devices['Pixel 7'] })).newPage(), watch = await B.evaluate(() => new Promise((ok) => { addEventListener('message', (e) => e.data?.link && ok(e.data.link)); document.querySelector('#cam iframe').contentWindow.postMessage({ to: 'ess-film', do: 'state' }, 'https://easysportstream.com'); }));
    await v.goto(watch); await until('the viewer gets a moving picture', () => v.evaluate(() => [...document.querySelectorAll('video')].some((e) => e.videoWidth > 0 && e.currentTime > 0.5)));
    const score = async (re) => { const s = await v.evaluate(() => document.getElementById('scoreboard').innerText.replace(/\s+/g, ' ')); return re.test(s) || s; };
    await A.click('.side.away .tap'); await until('a point of the scorer reaches the viewer', () => score(/Karud 0 : 0 Hundid 1:1/), 10000); await until('and the filmer', has(B, /1:1/)); await until('the scorer sees the viewer', has(A, /1 vaataja/)); await shot(A, 'q4-scorer'); await shot(B, 'q5-filmer');
    const pic = (p, id) => p.frames().find((f) => id.test(f.url())), whole = async (f, sel) => f.evaluate((q) => { const v = document.querySelector(q); return v.videoWidth > 0 && v.currentTime > 0.3 && getComputedStyle(v).objectFit === 'contain' && v.muted; }, sel);
    await until('the scorer sees the picture, whole and silent', () => whole(pic(A, /\/w\//), '#video'), 20000); await until('the filmer sees the whole picture', () => whole(pic(B, /\/film\//), '#preview'));
    console.log((await v.evaluate(() => document.getElementById('viewers').textContent)).includes('1') ? 'PASS' : 'FAIL', 'the picture on the scoring page is no viewer', await v.evaluate(() => document.getElementById('viewers').textContent));
    const clear = (p) => p.evaluate(() => { const r = document.querySelector('#cam').getBoundingClientRect(), b = document.querySelector('.camrow').getBoundingClientRect(); return document.body.classList.contains('sideways') ? Math.round(r.height) === innerHeight && [...document.querySelectorAll('.camrow button')].every((x) => { const q = x.getBoundingClientRect(); return q.top >= 0 && q.bottom <= innerHeight; }) : r.top >= b.bottom; });
    console.log(await clear(B) ? 'PASS' : 'FAIL', 'nothing lies on the picture'); await shot(B, 'q6-filmer'); await B.setViewportSize({ width: 844, height: 280 }); await B.waitForTimeout(700); console.log(await clear(B) ? 'PASS' : 'FAIL', 'held sideways too'); await shot(B, 'q7-filmer-side'); await B.setViewportSize({ width: 390, height: 664 });
    await shot(A, 'q8-scorer-picture'); await A.setViewportSize({ width: 1280, height: 640 }); await A.waitForTimeout(700); await shot(A, 'q9-scorer-wide'); await A.setViewportSize({ width: 390, height: 664 });
    console.log(/Tasuta \d:\d\d/.test(await bar(B)) ? 'PASS' : 'FAIL', 'the time says what it is'); await B.click('.time'); await until('and tells how to film for longer', has(B, /Kuidas kauem filmida/), 3000); await B.waitForTimeout(400); await shot(B, 'q10-longer'); await B.setViewportSize({ width: 844, height: 330 }); await B.waitForTimeout(600); await shot(B, 'q11-longer-side'); await B.setViewportSize({ width: 390, height: 664 }); await B.click('.camsay button'); await B.waitForSelector('.asking'); await B.click('.asking .x');
    await until('no note once the picture moves', async () => A.evaluate(() => document.querySelector('.picnote').hidden), 8000);
    await A.route('https://easysportstream.com/w/**', (r) => r.abort()); await A.evaluate(() => { document.querySelector('#picture iframe').src = 'about:blank'; }); await until('a picture that stays away is explained', async () => A.evaluate(() => !document.querySelector('.picnote').hidden), 9000); await shot(A, 'q12-no-picture'); await A.unroute('https://easysportstream.com/w/**'); await until('and comes back by itself', async () => A.evaluate(() => document.querySelector('.picnote').hidden), 40000);
    await A.click('text=Peida pilt'); await until('hidden when asked', async () => (await A.locator('#picture').count()) === 0 && !(await A.evaluate(() => document.body.classList.contains('filming'))), 5000); await A.click('text=Näita pilti');
    await A.reload(); await A.waitForSelector('.tap'); await until('after a reload the scorer is connected again', has(A, /VIDEO|Ootan/)); await A.click('.side.away .tap'); await until('and the score goes on', () => score(/Hundid 1:2/), 15000); await until('and it knows that the other films', has(A, /VIDEO/), 45000);
    await B.click('#cambar button:last-child'); await B.waitForSelector('text=Nõus, alusta otsepilti'); await until('the scorer hears of the end', has(A, /Ootan teist telefoni/), 8000); await until('the map too', async () => (await now())?.filmed === false, 15000);
    await A.click('.side.home .tap'); console.log(/3|2/.test(await A.textContent('.side.home strong')) ? 'PASS' : 'FAIL', 'the game goes on');
    await B.goto(`${SITE}/f#abcdefghjkmn.eyJtIjoiYWJjIn0.${'a'.repeat(40)}`); await B.reload(); await B.click('.main:visible'); await until('an old code says so', has(B, /ei kehti/), 15000);
  } finally { console.log('errors', errors); await b.close(); }
})().catch((e) => { console.error(String(e).slice(0, 600)); process.exit(1); });
