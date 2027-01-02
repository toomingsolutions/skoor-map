// Who may hide or delete a game: two different people hide its names, and only the phone that saved it may do more.
const { SITE, run } = require('./kit.cjs'); const C = `${SITE}/v/5YTG`, API = `${SITE}/api/court/5YTG`;
const post = (action, body, ip) => fetch(`${API}/${action}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: SITE, ...(ip ? { 'cf-connecting-ip': ip } : {}) }, body: JSON.stringify(body) }).then((r) => r.status);
const games = async () => (await (await fetch(API)).json()).results;
run(async ({ open, ok, same }) => {
  const A = await open(), V = await open(), first = async () => (await games())[0].a;
  const play = async (a, c) => { await A.goto(`${C}/m`); await A.fill('#na', a); await A.fill('#nb', c); await A.click('.main:visible'); await A.click('.side.home .tap'); await A.click('.done'); await A.click('.main:visible'); await A.waitForSelector('.res'); };
  const buttons = async (p) => { await p.goto(C); await p.waitForSelector('.res'); return p.locator('.res li').first().locator('.meta button').allInnerTexts(); };
  await play('Karud', 'Hundid'); same('the player may hide and delete', await buttons(A), ['Peida nimed', 'Kustuta mäng']); same('a stranger may report', await buttons(V), ['Teata']);
  const [g] = await games(); ok('the secret is not told', !('id' in g)); same('a stranger can neither delete nor hide', [await post('remove', { id: g.ref }), await post('hide', { id: g.ref })], [404, 404]);
  const report = async () => { await V.locator('.res .meta button').first().click(); await V.waitForTimeout(700); }; await report(); same('one report hides nothing', await first(), 'Karud'); await report(); same('nor does the same person twice', await first(), 'Karud');
  same('but it waits for us', await (await fetch(`${SITE}/api/waiting`)).json(), { waiting: 1 }); same('a second person reports', await post('report', { ref: g.ref }, '203.0.113.7'), 200); same('and the names are gone', await first(), null);
  await play('', ''); same('nothing to report without names', await buttons(V), []); same('the player may still delete', await buttons(A), ['Kustuta mäng']);
  await A.locator('.res .meta button').first().click(); await A.waitForTimeout(1200); same('deleted', (await games()).length, 1); ok('and counted off', /^1 mäng /.test(await A.innerText('.level .small')), await A.innerText('.level .small'));
});
