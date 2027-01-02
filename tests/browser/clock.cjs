// A game in quarters with a clock, watched from another phone; several unfinished games on one court; football counts up.
const { SITE, run, big, rows, line } = require('./kit.cjs'); const C = `${SITE}/v/5YTG`;
run(async ({ open, ok, same }) => {
  const A = await open(), V = await open(), clock = () => line(A.locator('.clock')), secs = (s) => { const [, m, x] = /(\d+):(\d\d)/.exec(s); return m * 60 + +x; };
  await A.goto(`${C}/m`); await A.selectOption('#sp', 'basketball'); ok('just counting comes first', !(await A.locator('#pn').isVisible())); await A.selectOption('#fm', 'p');
  same("basketball's own periods", [await A.inputValue('#pn'), await A.inputValue('#pm')], ['4', '10']);
  await A.fill('#pm', '1'); await A.fill('#na', 'Karud'); await A.fill('#lb', 'Väljak 1'); await A.check('#lv'); await A.click('.main:visible');
  ok('the clock waits at the full time', /1\. veerandaeg.*1:00/.test(await clock()), await clock());
  await A.click('.side.home .values button >> nth=2'); await A.click('.side.away .values button >> nth=1'); await A.click('.clock'); await A.waitForTimeout(3200);
  ok('it runs down', secs(await clock()) < 60 && secs(await clock()) > 50, await clock()); same('three and two points', await big(A), ['3', '2']);
  await V.goto(C); await V.waitForSelector('.livebox .liveclock', { timeout: 70000 }); const t1 = secs(await V.innerText('.liveclock')); await V.waitForTimeout(3000); const box = await line(V.locator('.livebox')), t2 = secs(await V.innerText('.liveclock'));
  ok('a watcher sees the court, the quarter and the score', /Väljak 1.*Korvpall.*1\. veerandaeg.*Karud \| 3 : 2 \| Punased/.test(box), box); ok("a watcher's clock goes on by itself", t2 < t1, `${t1} then ${t2}`);
  await A.click('.clock'); const p1 = await clock(); await A.waitForTimeout(1500); same('paused', await clock(), p1); await A.reload(); await A.waitForSelector('.clock'); same('kept over a reload', [await clock(), await big(A)], [p1, ['3', '2']]);
  await A.click('.endset'); ok('the second quarter', /2\. veerandaeg.*1:00/.test(await clock()), await clock()); same('with the first beside it', await rows(A), ['3 0', '2 0']);
  await A.click('[title*=tagasi]'); same('taken back', [await clock(), await rows(A)], [p1, ['', '']]); await A.click('.clock');
  await A.waitForFunction(() => /Aeg on/.test(document.querySelector('#toast.on')?.textContent ?? ''), null, { timeout: 70000 }); same('time is up, at nought', secs(await clock()), 0);
  await A.goto(`${C}/m`); await A.selectOption('#sp', 'volleyball'); await A.fill('#lb', 'Väljak 2'); await A.check('#lv'); await A.click('.main:visible'); await A.click('.side.home .tap'); await A.goto(C); await A.waitForSelector('.unfinished');
  const left = await A.locator('.unfinished button').allInnerTexts(); ok('two unfinished games, the newest first', left.length === 2 && /Väljak 2.*1:0/.test(left[0]) && /Väljak 1.*3:2/.test(left[1]), left);
  await A.click('.unfinished button >> nth=1'); await A.waitForSelector('.clock'); for (let i = 0; i < 4; i += 1) { if (await A.locator('.endset').isVisible()) await A.click('.endset'); await A.waitForTimeout(150); }
  await A.waitForSelector('text=Salvesta tulemus'); await A.click('.main:visible'); await A.waitForSelector('.res'); const saved = await line(A.locator('.res li').first());
  ok('saved with its quarters', /Karud \| 3 : 2 \| Punased \| Väljak 1 · Korvpall.*3:2 0:0 0:0 0:0/.test(saved), saved); same('one game is still unfinished', await A.locator('.unfinished button').count(), 1);
  await V.reload(); await V.waitForSelector('.res'); same('a stranger can report it', await V.locator('.res .meta button').allInnerTexts(), ['Teata']);
  await A.goto(`${C}/m`); await A.selectOption('#sp', 'soccer'); await A.selectOption('#fm', 'p'); await A.click('.main:visible'); ok('football begins at nought', /1\. poolaeg.*0:00/.test(await clock()), await clock()); await A.click('.clock'); await A.waitForTimeout(2200); ok('and counts up', secs(await clock()) >= 1, await clock());
});
