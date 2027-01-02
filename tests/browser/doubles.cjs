// A court that was listed twice opens by its old code too, and nobody adds it a third time without being asked.
const { SITE, run } = require('./kit.cjs');
run(async ({ open, ok, same }) => {
  const p = await open(); let said = ''; p.removeAllListeners('dialog'); p.on('dialog', (d) => { said = d.message(); d.dismiss(); });
  await p.goto(`${SITE}/v/MGW8`); await p.waitForSelector('#panel h1'); same('the old code opens the court', new URL(p.url()).pathname, '/v/MQ3X'); const name = await p.innerText('#panel h1');
  await p.waitForSelector('html[data-map=ready]'); await p.waitForTimeout(2500); await p.click('text=✕'); await p.click('text=+ Lisa väljak'); await p.click('.pick:text-is("Jalgpall")'); await p.waitForTimeout(500); await p.click('#panel .main'); await p.waitForTimeout(500);
  ok('adding one there asks first', said.includes(name), said);
});
