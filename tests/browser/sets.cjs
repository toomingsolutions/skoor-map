// Volleyball with shorter sets, and sets ended early.
const { SITE, run, big, rows, line, tap } = require('./kit.cjs');
run(async ({ open, ok, same }) => {
  const A = await open(), now = async () => [await big(A), await rows(A)];
  await A.goto(`${SITE}/v/5YTG/m`); await A.selectOption('#sp', 'tennis'); ok('tennis does not ask for points to a set', !(await A.locator('#to').isVisible())); await A.selectOption('#sp', 'volleyball'); same('volleyball does', await A.locator('#to option').allInnerTexts(), [25, 21, 15, 11].map((n) => `${n} punktini`)); await A.selectOption('#to', '15'); await A.click('.main:visible');
  ok('a set cannot end at 0:0', !(await A.locator('.endset').isVisible())); await tap(A, 'hhah'); await A.click('.endset'); same('ended at 3:1', await now(), [['0', '0'], ['3', '1']]); await A.click('[title*=tagasi]'); same('taken back', await now(), [['3', '1'], ['', '']]); await A.click('.endset');
  await tap(A, 'a'.repeat(15)); same('a set to 15', await now(), [['0', '0'], ['3 0', '1 15']]); await A.reload(); await A.waitForSelector('.tap'); same('kept over a reload', await rows(A), ['3 0', '1 15']); await tap(A, 'hha');
  await A.setViewportSize({ width: 844, height: 390 }); await A.waitForTimeout(300); const y = await A.evaluate(() => [...document.querySelectorAll('.tap strong')].map((n) => Math.round(n.getBoundingClientRect().top))); same('both numbers on one height on a turned phone', y[0], y[1]); await A.setViewportSize({ width: 390, height: 664 });
  await A.click('.endset'); await A.waitForSelector('text=Salvesta tulemus'); await A.click('.main:visible'); await A.waitForSelector('.res'); const saved = await line(A.locator('.res li').first()); ok('saved', /Sinised \| 2 : 1 \| Punased \| Võrkpall .*3:1 0:15 2:1/.test(saved), saved);
});
