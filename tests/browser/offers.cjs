// What is offered at every moment of a free and a paid video. The camera page is a stand-in, so nothing is filmed or paid. CHROME=<browser> SHOTS=<folder>
const { SITE: U, run } = require('./kit.cjs'); const CAM = 'https://easysportstream.com';
run(async ({ open, ok, shot }) => {
  const p = await open(), x = p.context();
  await x.route(`${CAM}/**`, (r) => r.fulfill({ contentType: 'text/html', body: '<script>window.got=[];addEventListener("message",e=>{got.push(e.data)});parent.postMessage({from:"ess-film",state:"hello"},"*")</script>' }));
  const frame = () => p.frames().find((f) => f.url().startsWith(CAM));
  const say = async (m) => { await frame().evaluate((q) => parent.postMessage({ from: 'ess-film', code: '', text: '', viewers: 2, left: null, idle: null, link: 'https://easysportstream.com/w/x', room: 'abcdefghjkmn.eyJtIjoiYWJjIn0.' + 'a'.repeat(40), other: '', score: null, paid: false, passUsed: false, passEnds: 0, ...q }, '*'), m); await p.waitForTimeout(150); return p.textContent('#cambar'); };
  const check = (name, text, yes, no) => ok(name, yes.test(text) && !(no && no.test(text)), text);
  const start = async (how) => { await p.goto(`${U}/?film=x`); await p.waitForSelector('text=Filmimine on selles'); await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k !== 'film') localStorage.removeItem(k); }); await p.goto(`${U}/v/5YTG`); await p.locator('#panel button', { hasText: 'Filmi mängu' }).click(); await p.click('text=Muuda mängu reegleid'); await p.waitForSelector('#sp'); await p.click('.main:visible'); await p.click(how); await p.waitForTimeout(500); };
  await start('.inlink');
  check('before a free video', await say({ state: 'ready' }), /Tasuta kuni 10.*Terve mäng 3,99/); check('free, live', await say({ state: 'live', left: 400 }), /Tasuta 6:40/, /3,99/);
  check('free time over', await say({ state: 'ready', code: 'free_over', text: 'x' }), /Tasuta 10 minutit sai läbi.*Terve mäng 3,99/);
  check('paid, live, plenty left', await say({ state: 'live', left: 7000, paid: true }), /1:56:40/, /3,99|Tasuta/); check('paid, 30 minutes left', await say({ state: 'live', left: 1800, paid: true }), /30:00.*läbi saama.*Veel 2 tundi 3,99/); await shot(p, 'o1');
  await p.click('#cambar button:has-text("Veel 2")'); check('the page for two more hours', await p.textContent('.asking'), /Veel 2 tundi 3,99.*lisandub 2 tundi/, /Terve mäng/); await shot(p, 'o2'); await p.click('.asking .x');
  check('two hours added', await say({ state: 'live', left: 9000, paid: true }), /2:30:00/, /3,99/); check('paid time over', await say({ state: 'ready', code: 'free_over', text: 'x', passUsed: true }), /Makstud aeg sai läbi.*Veel 2 tundi 3,99/, /Tasuta/);
  await start('text=Nõus, filmi teise telefoniga'); await p.click('.main:visible');
  check('scorer, other phone free', await say({ state: 'ready', other: 'live' }), /VIDEO.*Terve mäng 3,99/); check('scorer, plenty of paid time', await say({ state: 'ready', other: 'live', paid: true, passEnds: Date.now() + 5400e3 }), /VIDEO/, /3,99/);
  check('scorer, it runs out', await say({ state: 'ready', other: 'live', paid: true, passEnds: Date.now() + 1200e3 }), /läbi saama.*Veel 2 tundi 3,99/); check('scorer, it is over', await say({ state: 'ready', passUsed: true }), /Makstud aeg sai läbi.*Veel 2 tundi 3,99/);
});
