// The last good answer, for when the database does not answer (seen twice for three minutes after a migration, 2026-12-28).
const KEEP = 86_400;
export async function orLastGood(store, url, wait, work, adjust = (x) => x) {
  const key = new Request(new URL(`/last-good${new URL(url).pathname}`, url));
  try {
    const body = await work();
    wait(store.put(key, Response.json(body, { headers: { "cache-control": `public, max-age=${KEEP}` } })));
    return { body, stale: false };
  } catch (e) {
    const last = await store.match(key);
    if (!last) throw e;
    console.warn(JSON.stringify({ level: "warn", event: "served_last_good", path: new URL(url).pathname, message: String(e?.message) }));
    return { body: adjust(await last.json()), stale: true };
  }
}
