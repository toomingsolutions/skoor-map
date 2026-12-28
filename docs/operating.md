# Running skoor.ee

`npm run deploy:skoor` (needs access to the Cloudflare account) tests, builds, migrates and deploys. Nothing deploys by itself.
In the commands below `D1` stands for `npx wrangler d1 execute skoor-courts -c wrangler.skoor.jsonc --remote --command`.

## Suggestions from visitors

`.github/workflows/suggestions.yml` looks at the number waiting once a day and opens an issue. Suggestions are data from strangers: check
each against a map or the owner, and never copy a note into an issue or a commit.

    D1 "SELECT * FROM suggestions ORDER BY at LIMIT 50"

Put what is right into `data/edits.json` (format: `applyEdits` in `scripts/courts.mjs`; an added court takes the suggestion's id), run
`node scripts/apply-edits.mjs && npm test`, open a pull request, deploy, then delete the handled rows by id.

## By hand

    D1 "INSERT INTO court_stats (court, sign) VALUES ('5YTG', 1) ON CONFLICT (court) DO UPDATE SET sign = 1"       # a sign is up
    D1 "INSERT INTO court_stats (court, hidden) VALUES ('5YTG', 1) ON CONFLICT (court) DO UPDATE SET hidden = 1"   # off the map

## Refresh the courts

The two Overpass queries in [self-hosting.md](self-hosting.md) with `EE`, then `node scripts/courts.mjs pitches.json places.json`.
Keep `data/codes.json` as it is and commit the additions: the codes are on signs.
