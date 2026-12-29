// Pays for one whole match with LHV's published test card, in LHV's sandbox, and films it. CODE=<test code> CHROME=<browser> SHOTS=<folder>
const { chromium, devices } = require('playwright-core');
const LOCAL = 'http://localhost:8840', SITE = 'https://skoor.ee';
const CARD = { good: ['5168830788067541', '0827', '973'], bad: ['5413330089010020', '0827', '111'] }; // https://merchant.lhv.ee/help/en/articles/12807566-test-cards
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), errors = [];
  const phone = async () => {
    const x = await b.newContext({ ...devices['iPhone 13'], permissions: ['camera', 'microphone'] });
    if (!process.env.LIVE) await x.route(`${SITE}/**`, async (r) => { const q = r.request(), u = q.url().replace(SITE, LOCAL); const a = await x.request.fetch(u, { method: q.method(), headers: { ...q.headers(), origin: LOCAL, host: 'localhost:8840' }, data: q.postDataBuffer() ?? undefined }); await r.fulfill({ status: a.status(), headers: a.headers(), body: await a.body() }); });
    const p = await x.newPage(); p.on('pageerror', (e) => errors.push(e.stack)); p.on('dialog', (d) => d.accept()); return p;
  };
  const p = await phone();
  const until = async (q, name, f, ms = 40000) => { const t = Date.now(); let v; while (Date.now() - t < ms) { v = await f().catch((e) => String(e).slice(0, 200)); if (v === true) { console.log('PASS', name, `${Date.now() - t} ms`); return true; } await q.waitForTimeout(250); } console.log('FAIL', name, v); if (process.env.SHOTS) await q.screenshot({ path: `${process.env.SHOTS}/pay-fail.png` }); return false; };
  const has = (q, re) => async () => { const s = await q.textContent('#cambar'); return re.test(s) || s; };
  const start = async (q) => { await q.goto(`${SITE}/?film=${process.env.CODE}`); await q.waitForSelector('text=Filmimine on selles'); await q.goto(`${SITE}/v/5YTG`); await q.locator('#panel button', { hasText: 'Filmi mängu' }).click(); await q.waitForSelector('#sp'); await q.click('.main:visible'); };
  const pay = async (q, card) => {
    await q.click('#cambar button:has-text("Terve mäng")'); await q.click('.asking .main'); await q.waitForURL(/payment\.sandbox\.lhv\.ee|every-pay/, { timeout: 30000 });
    const form = q.frameLocator('iframe[src*="every-pay"]'); for (const [name, v] of [['number', card[0]], ['expiry', card[1]], ['cvc', card[2]], ['name', 'Test Test']]) await form.locator(`input[name=${name}]`).pressSequentially(v, { delay: 30 });
    await form.locator('button:has-text("Maksa")').click();
    for (let i = 0; i < 60 && !q.url().startsWith(SITE); i += 1) { await q.waitForTimeout(1000); for (const f of q.frames()) for (const sel of ['text=/^\\s*Yes\\s*$/', 'input[value=Yes]', 'button:has-text("Submit")', 'button:has-text("Confirm")', 'button:has-text("Kinnita")', 'input[type=submit]', 'button:has-text("Authenticate")', 'button:has-text("Tagasi")', 'a:has-text("Tagasi")']) { const e = f.locator(sel).first(); if (!q.url().startsWith(SITE) && await e.isVisible().catch(() => false)) await e.click({ timeout: 1500 }).catch(() => {}); } }
    if (!q.url().startsWith(SITE)) { console.log('still at', new URL(q.url()).host, (await q.locator('body').innerText()).slice(0, 300)); if (process.env.SHOTS) await q.screenshot({ path: `${process.env.SHOTS}/pay-bank.png` }); }
  };
  try {
    await start(p); await p.click('text=Nõus, ava kaamera'); await until(p, 'the offer before the start', has(p, /Tasuta kuni 10 minutit.*Terve mäng 3,99/));
    if (!process.env.SKIP_BAD) { await pay(p, CARD.bad); await until(p, 'a refused card is said', async () => { const s = await p.textContent('#full'); return /ei õnnestunud/.test(s) || s; }, 60000); await p.click('#full .main'); await until(p, 'and the free video is still there', has(p, /Alusta otsepilti/)); }
    await pay(p, CARD.good); await until(p, 'back at the game, paid', has(p, /Makstud: kuni 2 tundi/), 60000); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/p4-paid.png` });
    await p.click('#cambar .go'); await until(p, 'live for two hours', has(p, /OTSE1:59:\d\d/), 60000); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/p5-live.png` });
    await p.reload(); await until(p, 'after a reload the paid video is there', has(p, /Alusta otsepilti.*Makstud/)); await p.click('#cambar .go'); await until(p, 'and goes on with the time that is left', has(p, /OTSE1:5\d:\d\d/), 60000);
    await p.click('#cambar button:last-child'); await until(p, 'closed', async () => (await p.locator('#cambar').count()) === 0); await p.click('.camera'); await until(p, 'the camera button opens the same paid video', has(p, /Makstud/)); await p.context().close();
    // The scorer pays while another phone is live.
    const A = await phone(), B = await phone(); await start(A); await A.click('text=Nõus, filmi teise telefoniga'); await A.waitForSelector('.filmqr svg'); const room = await A.evaluate(() => JSON.parse(Object.entries(localStorage).find(([, v]) => /"room":"/.test(v))[1]).room); await A.click('.main:visible');
    await B.goto(`${SITE}/f#${room}`); await B.click('text=Nõus, ava kaamera'); await B.waitForSelector('#cambar .go'); await B.click('#cambar .go'); await until(B, 'the other phone is live, free', has(B, /OTSETasuta 9:/), 60000);
    await until(A, 'the scorer is offered the whole match', has(A, /Terve mäng 3,99/)); if (process.env.SHOTS) await A.screenshot({ path: `${process.env.SHOTS}/p6-scorer.png` });
    await pay(A, CARD.good); await until(A, 'the scorer is back at the game', async () => (await A.locator('.tap').count()) === 2 || A.url(), 60000); await until(A, 'and still connected', has(A, /VIDEO|Ootan/));
    await until(B, 'the live video goes on, now for two hours', has(B, /OTSE1:59:\d\d/), 100000); await B.click('#cambar button:last-child');
  } finally { console.log('errors', errors); await b.close(); }
})().catch((e) => { console.error(String(e).slice(0, 700)); process.exit(1); });
