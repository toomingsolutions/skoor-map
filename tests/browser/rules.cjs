// Tennis, volleyball and basketball by their own rules; an impossible score is refused.
const { SITE, run, big, rows, line, tap } = require('./kit.cjs'); const C = `${SITE}/v/5YTG`;
run(async ({ open, ok, same }) => {
  const A = await open(), V = await open(), last = async () => { await A.waitForSelector('.res'); return line(A.locator('.res li').first()); };
  const start = async (sport, fm) => { await A.goto(`${C}/m`); await A.selectOption('#sp', sport); if (fm != null) await A.selectOption('#fm', String(fm)); await A.fill('#na', 'Karud'); await A.fill('#nb', 'Hundid'); };
  await start('basketball'); await A.click('.main:visible'); await A.click('.side.home .values button >> nth=2'); await A.click('.side.away .values button >> nth=1'); same('basketball: three and two', await big(A), ['3', '2']); await A.click('.foot button >> nth=0');
  await start('tennis', 3); await A.check('#lv'); await A.click('.main:visible'); await tap(A, 'h'); same('tennis: 15', await big(A), ['15', '0']); await tap(A, 'hhaaa'); same('deuce', await big(A), ['40', '40']); await tap(A, 'h'); same('advantage', await big(A), ['Ad', '40']);
  await A.click('[title*=tagasi]'); same('taken back', await big(A), ['40', '40']); await tap(A, 'hh'); await tap(A, 'aaaa'); await tap(A, 'hh');
  await V.goto(C); await V.waitForFunction(() => /30 : 0/.test(document.querySelector('.livebox')?.innerText ?? ''), null, { timeout: 70000 }); const box = await line(V.locator('.livebox')); ok('a watcher sees the points and the games', /Tennis \| Karud \| 30 : 0 \| Hundid \| 1:1/.test(box), box);
  await A.reload(); await A.waitForSelector('.tap'); same('kept over a reload', [await big(A), await rows(A)], [['30', '0'], ['1', '1']]);
  await tap(A, 'hh'); for (let i = 0; i < 4; i += 1) await tap(A, 'hhhh'); same('one set', await rows(A), ['6 0', '1 0']); for (let i = 0; i < 6; i += 1) await tap(A, 'hhhh');
  await A.waitForSelector('text=Salvesta tulemus'); const end = await line(A.locator('.sheet')); ok('the match is over by itself', /2 : 0 \| 6:1 6:0/.test(end), end); await A.click('.main:visible'); const t = await last(); ok('saved', /Karud \| 2 : 0 \| Hundid \| Tennis .*6:1 6:0/.test(t), t);
  await start('volleyball', 3); await A.click('.main:visible'); await tap(A, `${'h'.repeat(25)}aaah`); same('volleyball: a set to 25, then 1:3', [await big(A), await rows(A)], [['1', '3'], ['25', '0']]); await A.click('.done'); await A.click('.main:visible'); const v = await last(); ok('saved before its end', /Karud \| 1 : 0 \| Hundid \| Võrkpall .*25:0 1:3/.test(v), v);
  await start('tennis', 0); await A.click('.main:visible'); await tap(A, 'hhh'); same('tennis, just counting', await big(A), ['3', '0']);
  const bad = await fetch(`${SITE}/api/court/5YTG/result`, { method: 'POST', headers: { 'content-type': 'application/json', origin: SITE }, body: JSON.stringify({ id: crypto.randomUUID(), sport: 'tennis', a: 'A', b: 'B', state: { ruleSet: 'tennis', rules: { bestOf: 3 }, sets: [[9, 0], [0, 0]], points: [0, 0], tiebreak: false, matchWinner: null } }) }); same('an impossible score is refused', [bad.status, await bad.json()], [400, { error: 'score' }]);
});
