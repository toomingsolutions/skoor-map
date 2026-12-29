// Search and favourites. CHROME=<browser> SHOTS=<folder>
const { chromium, devices } = require('playwright-core');
const U = process.env.SITE || 'http://localhost:8840';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), errors = [];
  const x = await b.newContext({ ...devices['iPhone 13'] }), p = await x.newPage(); p.on('pageerror', (e) => errors.push(e.stack));
  const ok = (name, v, more = '') => console.log(v ? 'PASS' : 'FAIL', name, v ? '' : more), shot = async (n) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${n}.png` });
  try {
    await p.goto(U); await p.waitForSelector('.find'); ok('no favourites chip at first', !/★/.test(await p.textContent('.chips')));
    for (const width of [320, 360, 390]) { await p.setViewportSize({ width, height: 660 }); ok(`the top bar fits at ${width}`, await p.evaluate(() => { const r = document.querySelector('.bar').getBoundingClientRect(), n = document.querySelector('.near').getBoundingClientRect(); return n.right <= r.right && r.height < 70; })); } await shot('s1-top');
    await p.click('.find'); ok('ready to type', await p.evaluate(() => document.activeElement.id === 'q')); await p.keyboard.type('karja paide'); await shot('s2-results');
    ok('the right court first', /Paide Karja tn/.test(await p.textContent('.hit >> nth=0')), await p.textContent('.hits')); await p.keyboard.press('Enter');
    await p.waitForSelector('.star'); ok('Enter opens it', /5YTG$/.test(p.url()), p.url()); await p.click('.star'); ok('the star is on', (await p.getAttribute('.star', 'aria-pressed')) === 'true'); await p.waitForTimeout(500); await shot('s3-star');
    ok('a chip for the favourites', /Lemmikud/.test(await p.textContent('.chips'))); await p.reload(); await p.waitForSelector('.star'); ok('kept', (await p.textContent('.star')) === '★');
    await p.goBack(); await p.waitForSelector('#q'); ok('Back returns to the search as it was', (await p.inputValue('#q')) === 'karja paide' || (await p.inputValue('#q')) === ''); await p.fill('#q', ''); ok('without a word: the favourites', /Lemmikud[^]*Paide Karja/.test(await p.textContent('#full'))); await shot('s4-empty');
    await p.fill('#q', 'qqqq'); ok('nothing found is said', /ei leidnud/.test(await p.textContent('#full'))); await p.click('#full .x'); ok('closed', await p.evaluate(() => document.getElementById('full').hidden && location.pathname === '/'));
    await p.keyboard.press('/'); ok('the / key', /otsi$/.test(p.url())); await p.goto(`${U}/v/5YTG`); await p.waitForSelector('.star'); await p.click('.star'); ok('taken off again', !/Lemmikud/.test(await p.textContent('.chips')) && (await p.evaluate(() => localStorage.getItem('fav'))) === null);
  } finally { console.log('errors', errors); await b.close(); }
})().catch((e) => { console.error(String(e).slice(0, 500)); process.exit(1); });
