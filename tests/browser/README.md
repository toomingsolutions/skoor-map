# Tests in a real browser

By hand for now, against a local copy: `npm run dev` with an empty database (`rm -rf .wrangler/state`), then
`CHROME=/path/to/chrome-headless-shell node tests/browser/layout.cjs`. Needs `playwright-core`. They print what they see; read it.

`layout` looks for things lying on top of each other in five kinds of game at five screen sizes. `clock`, `rules` and `sets` play games, `live` times
the live scores, `film` films with a made-up camera through the real EasySportStream (`CODE=` the test code; it uses up one of the day's free videos), `filming-layout` looks for overlaps on the camera picture, `offers` checks what is offered at every moment of a video, `pay` buys a whole match in LHV's sandbox (while payments are real it stops at the bank's page), `film-qr` the same with a second phone that scans the code, `fast` goes from the front page to a live video at a hall (`FILM=1` really films and uses one of the free matches of the day), `top` opens the table of the most played courts, `lost` takes the graphics away once and for ever, `streets` takes the map service away and gives it back, `signs` prints the signs and reads their codes back, `search` finds a court and stars it, `doubles` opens a merged court by its old code, `reports` checks who may hide or delete a game.
