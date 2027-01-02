# Running skoor.ee

`npm run deploy:skoor` (needs access to the Cloudflare account) tests, builds, migrates and deploys. Nothing deploys by itself.
The first database (`skoor-courts`, Western Europe) refused everything ("D1 DB is overloaded") for up to three minutes, until about :19:25 past the
hour, four hours in a row on 28 and 29 December 2026, though almost idle. An empty one in Eastern Europe, asked just as often, answered all along, so
the data moved to `skoor-courts-east` on 29 December. The old one stays as it was. When the database is away, pages show the last good answers. The deploy ends only once the site has answered well for a minute.
In the commands below `D1` stands for `npx wrangler d1 execute skoor-courts-east -c wrangler.skoor.jsonc --remote --command`.

## Suggestions from visitors

`.github/workflows/suggestions.yml` looks at the number waiting once a day and opens an issue. Suggestions are data from strangers: check
each against a map or the owner, and never copy a note into an issue or a commit.

    D1 "SELECT * FROM suggestions ORDER BY at LIMIT 50"

Put what is right into `data/edits.json` (format: `applyEdits` in `scripts/courts.mjs`; an added court takes the suggestion's id;
the build refuses one within 60 m of a similar court until `"separate": true` says that somebody checked), run
`node scripts/apply-edits.mjs && npm test`, open a pull request, deploy, then delete the handled rows by id.

## Reported games

The same daily issue counts these. Two reports from different addresses hide a game's names; one only puts it on this list:

    D1 "SELECT r.ref, r.court, r.a, r.b, r.label, r.masked, count(*) AS reports FROM reports p JOIN results r ON r.ref = p.ref GROUP BY r.ref"
    D1 "UPDATE results SET masked = 1 WHERE ref = '...'"     # hide the names
    D1 "UPDATE results SET masked = 2 WHERE ref = '...'"     # a prank: show them, and reports no longer hide them
    D1 "DELETE FROM reports WHERE ref = '...'"               # handled

Reports with `who = 'check'` come from an automatic check of new names, run once a day by the maintainer. It only puts a game on this list: it never hides one, and a
stranger's single report next to it does not either. Decide those the same way as any other.

A tournament is reported and hidden the same way, under the last part of its address (`skoor.ee/t/<ref>`); hidden, it is no longer on the court's page:

    D1 "SELECT c.ref, c.court, c.name, c.teams, c.masked, count(*) AS reports FROM reports p JOIN cups c ON c.ref = p.ref GROUP BY c.ref"
    D1 "UPDATE cups SET masked = 1 WHERE ref = '...'"        # or 2: checked by us, reports no longer hide it

## The sports register

`node scripts/register.mjs` downloads the register's open data and makes `public/register.json`: halls, missing outdoor courts and names.
It is not committed, but `npm run deploy:skoor` refuses to go without it. Commit `data/codes.json` when it reports new codes.
**To take the register's data off the site:** delete `public/register.json`, remove `--with-register` from `deploy:skoor`, deploy.

## By hand

    D1 "INSERT INTO court_stats (court, sign) VALUES ('5YTG', 1) ON CONFLICT (court) DO UPDATE SET sign = 1"       # a sign is up
    D1 "INSERT INTO court_stats (court, hidden) VALUES ('5YTG', 1) ON CONFLICT (court) DO UPDATE SET hidden = 1"   # off the map

## Refresh the courts

The two Overpass queries in [self-hosting.md](self-hosting.md) with `EE`, then `node scripts/courts.mjs pitches.json places.json`.
Keep `data/codes.json` as it is and commit the additions: the codes are on signs.
