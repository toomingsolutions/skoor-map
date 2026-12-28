# Your own copy

It runs on Cloudflare Workers with a D1 database. You need a Cloudflare account; check its current free limits yourself.

1. Edit `src/site.mjs`: name, address, operator, contact, a link to your source code, and the area. Replace `public/icon.svg`, and the title
   and description in `public/index.html`. Read the texts under `about` in `src/i18n/`: they say what is stored and must be true for your site.
2. Courts for another area: run these on [Overpass](https://overpass-turbo.eu) (here for Latvia, `LV`) and save both answers as JSON.

       [out:json][timeout:120];area["ISO3166-1"="LV"][admin_level=2]->.a;nwr["leisure"="pitch"](area.a);out tags center;
       [out:json][timeout:120];area["ISO3166-1"="LV"][admin_level=2]->.a;node["place"]["name"](area.a);out;

   Lower `minCourts` in `src/site.mjs` if your area is small. Then start with fresh codes:

       echo '{}' > data/codes.json && echo '{ "add": [], "change": {} }' > data/edits.json
       node scripts/courts.mjs pitches.json places.json

3. `npx wrangler login`, then `npx wrangler d1 create court-map`, and put the id it prints into `wrangler.jsonc`.
4. `npm run deploy`. Add your own domain in Cloudflare or as a `routes` entry **before you print signs**.

The map picture comes from [OpenFreeMap](https://openfreemap.org). Keep the credit to OpenStreetMap on the map.
Ask a court's owner before putting up a sign.
