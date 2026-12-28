// After a deploy: the site must answer from the database for a minute. Waits up to six minutes for that, and fails loudly otherwise.
import { SITE } from "../src/site.mjs";
const until = Date.now() + 360_000;
let good = 0, bad = 0;
while (good < 12 && Date.now() < until) {
  const r = await fetch(`https://${SITE.host}/api/waiting?t=${Date.now()}`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (r?.ok) good++; else { good = 0; bad++; console.log(`not healthy: ${r ? r.status : "no answer"}`); }
  await new Promise((ok) => setTimeout(ok, 5000));
}
if (good < 12) { console.error(`${SITE.host} IS NOT HEALTHY after the deploy`); process.exit(1); }
console.log(`${SITE.host} is healthy${bad ? `, after ${bad} failed checks` : ""}`);
