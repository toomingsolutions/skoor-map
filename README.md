# Skoor: a map of sports courts

[skoor.ee](https://skoor.ee) shows Estonia's sports courts on a map. Every court has a permanent page that a QR sign on the court can point to:
scan, play, keep score on your phone, and help the court reach its next level. Free, no account, no ads.

*Eesti spordiväljakute kaart: leia väljak, skaneeri, mängi ja pane skoor kirja. Kaasa saab lüüa ka ilma programmeerimata, vaata [CONTRIBUTING.md](CONTRIBUTING.md).*

## Run it

Needs [Node](https://nodejs.org) 22 or newer. No account anywhere.

    npm ci
    npm run dev      # http://localhost:8840
    npm test

You can also [host your own copy](docs/self-hosting.md), for your town or country.

## What is where

| | |
|---|---|
| `src/app.mjs`, `public/` | The page: map, court pages, keeping score, QR signs |
| `src/worker.mjs` | The API, a Cloudflare Worker with a D1 (SQLite) database |
| `src/hub.mjs` | Live scores: one Durable Object that tells everybody who watches |
| `src/rules.mjs` | Scoring by the sport's own rules, from [sport-scoring](https://github.com/toomingsolutions/sport-scoring) |
| `src/cup.mjs` | Tournaments: the schedule and the table |
| `src/i18n/` | Every text, one file per language |
| `src/site.mjs` | Name, address, contact and area of the site |
| `public/courts.json`, `data/` | The courts, their permanent codes, and accepted corrections |
| `docs/operating.md` | Running skoor.ee: suggestions, refreshing the courts |

## Rules the code keeps

- **A court's code is printed on signs: it is never changed or reused.** `data/codes.json` remembers them all.
- **No court twice, no two courts with one name.** `src/courts.mjs` merges doubles (both codes go on working) and tells shared names apart; the build
  stops if anything is left.
- **Little is stored:** the court, sport, score, time and the names people typed. Others see only the date; results are deleted after 90 days.
- **A game is live only if its players switch it on,** game by game, off by default: a live game shows where people, perhaps children, are right now.
  A tournament is public from the start, its games too, and the form says so. At schools there are neither.
- **No title for a winner:** courts are shared by several sports and split into smaller ones. The court gets a level instead.
- **Nothing a visitor suggests reaches the map unread.**

## Licence

Code: [AGPL-3.0](LICENSE). You may use, change and host it; if you run a changed version for others, offer them its source.
Court data (`public/courts.json`): © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL](https://opendatacommons.org/licenses/odbl/).
Numbers on the map: Noto Sans Bold (`public/font`), © The Noto Project Authors, [OFL 1.1](https://openfontlicense.org/).
skoor.ee also shows open data of the [Estonian Sports Register](https://www.spordiregister.ee/opendata/) (CC BY 4.0, changed). It is not in this
repository: `node scripts/register.mjs` makes it from the source.
The Skoor name and logo (`public/icon.svg`) are not part of the licence: use your own for your copy.
