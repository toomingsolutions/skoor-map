// A live game reaches an open court page and the map by itself, and quickly; a silent server does not stop a page.
const { SITE, run } = require('./kit.cjs'); const C = `${SITE}/v/5YTG`, SOON = 10000;
run(async ({ open, ok }) => {
  const A = await open(), V = await open(), M = await open(), calls = []; V.on('request', (r) => /\/api\//.test(r.url()) && calls.push(new URL(r.url()).pathname));
  const since = async (name, f) => { const t = Date.now(); ok(name, await f().then(() => true, () => false), `not within ${SOON / 1000} s`); console.log(`     ${Date.now() - t} ms`); };
  await V.goto(C); await V.waitForSelector('#panel h1'); await M.goto(SITE); await M.waitForSelector('html[data-map=ready]'); await V.waitForTimeout(2000);
  await A.goto(`${C}/m`); await A.click('.main:visible'); await A.click('.tap >> nth=0'); await A.click('#golive');
  await since('it appears on an open court page', () => V.waitForSelector('.livebox', { timeout: SOON })); await since('and on the map', () => M.waitForFunction(() => !document.querySelector('#livetally').hidden, null, { timeout: SOON }));
  for (const want of ['2 : 0', '3 : 0']) { await A.click('.tap >> nth=0'); await since(`${want} arrives`, () => V.waitForFunction((w) => document.querySelector('.livebox b')?.innerText === w, want, { timeout: SOON })); }
  await A.waitForTimeout(1500); await A.click('#golive'); await since('switched off, it goes', () => V.waitForFunction(() => !document.querySelector('.livebox'), null, { timeout: SOON })); await V.waitForTimeout(2500); ok('and stays away', (await V.locator('.livebox').count()) === 0);
  ok('the watcher did not have to ask again and again', calls.length <= 5, calls.join(' '));
  ok('the way back to the whole map is there on the map', await M.locator('#whole').isVisible()); await M.goto(C); await M.waitForSelector('html[data-map=ready]'); await M.waitForTimeout(2500); ok('and when zoomed in', await M.locator('#whole').isVisible()); await M.click('#whole'); await M.waitForTimeout(1500); ok('it leads to the front page', new URL(M.url()).pathname === '/', M.url());
  const X = await open(); await X.route('**/api/**', () => {}); await X.goto(C); ok('with a silent server the page still draws', await X.waitForSelector('#panel h1', { timeout: 15000 }).then(() => true, () => false));
});
