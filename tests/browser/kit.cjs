// What every test needs: a browser, phones, and a run that fails by itself when something is not as it should be.
const { isDeepStrictEqual } = require('node:util'); const { chromium, webkit, devices } = require('playwright-core');
const SITE = process.env.SITE || 'http://localhost:8840', TILES = 'https://tiles.openfreemap.org';
const GRAPHICS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
// The map service, so that no test waits for somebody else's server: an empty map with its name on it.
const STREETS = { version: 8, sources: { openmaptiles: { type: 'vector', tiles: [`${TILES}/none/{z}/{x}/{y}.pbf`], attribution: 'OpenFreeMap' } }, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#e8eeea' } }, { id: 'roads', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation' }] };
// A few lines in the form of public/register.json, which is not in the repository: two halls and a name.
const REGISTER = { add: [['WCGW', 59.42, 24.8, [3], 'Beach44', 'Tallinn', 1], ['9D9H', 58.38, 26.72, [0, 4, 7], 'Väga pika nimega spordihoone ja palliväljakute keskus', 'Tartu', 1]], change: { '5YTG': ['Paide Karja tn korvpalliväljak', 0] } };

exports.SITE = SITE;
// work({ b, open, ok, same, shot }): `open(options, { register })` gives a page of its own phone (an iPhone 13 unless told otherwise).
exports.run = async (work) => {
  let b, failed = 0; const errors = [];
  const ok = (name, v, more = '') => { if (!v) failed += 1; console.log(v ? 'PASS' : 'FAIL', name, v ? '' : more); };
  const same = (name, got, want) => ok(name, isDeepStrictEqual(got, want), `${JSON.stringify(got)} instead of ${JSON.stringify(want)}`);
  const open = async (options = devices['iPhone 13'], { register = false } = {}) => {
    const x = await b.newContext(options); await x.route(`${TILES}/**`, (r) => (r.request().url().endsWith('/styles/positron') ? r.fulfill({ json: STREETS }) : r.fulfill({ status: 204 })));
    await x.route('**/register.json', (r) => (register ? r.fulfill({ json: REGISTER }) : r.fulfill({ status: 404 }))); // whether or not there is a real one here
    const p = await x.newPage(); p.on('pageerror', (e) => errors.push(e.stack || String(e))); p.on('dialog', (d) => d.accept().catch(() => {})); return p;
  };
  const shot = async (p, n, more) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${n}.png`, ...more });
  try {
    b = process.env.WEBKIT ? await webkit.launch({ executablePath: process.env.WEBKIT }) : await chromium.launch({ executablePath: process.env.CHROME, args: GRAPHICS });
    await work({ b, open, ok, same, shot });
    ok('no errors on any page', !errors.length);
  } catch (e) { ok('the test ran to its end', false, String(e.stack || e).slice(0, 1500)); }
  for (const e of new Set(errors)) console.log('page error:', e);
  await b?.close(); process.exitCode = failed ? 1 : 0;
};
// The names and numbers of the big score, and the small ones beside it.
exports.big = (p) => p.locator('.tap strong').allInnerTexts();
exports.rows = async (p) => (await p.locator('.setrow').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim());
exports.line = async (at) => (await at.innerText()).replace(/\s*\n+\s*/g, ' | ').trim();
exports.tap = async (p, sides) => { for (const s of sides) await p.click(s === 'h' ? '.side.home .tap' : '.side.away .tap'); };
