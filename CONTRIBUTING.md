# Contributing / Kaasalöömine

**Eesti keeles on igati teretulnud.** Issues and pull requests are welcome in Estonian or English.

## Without code

- **A court is wrong or missing:** use "Paranda andmeid" or "+ Lisa väljak" on [skoor.ee](https://skoor.ee).
- **A text sounds wrong:** edit [`src/i18n/et.mjs`](src/i18n/et.mjs) or [`en.mjs`](src/i18n/en.mjs) with GitHub's pencil button. Change only what is between the quotes.
- **An idea or a bug:** open an issue. For a bug, say which phone and browser.

## With code

1. For anything bigger than a small fix, open an issue first, so that nobody builds something that will not be merged.
2. `npm ci && npm run dev`, change, `npm test`. The [browser tests](tests/browser/README.md) run by themselves on the pull request.
3. Open a pull request saying what changes for the person using the page.

Please keep the rules in the [README](README.md#rules-the-code-keeps), and keep it small: no framework, no accounts, no tracking.
Every text exists in both languages (a test checks it). A maintainer merges and puts it live.

By contributing you agree that your work is published under this repository's licence (AGPL-3.0).

Do not put personal data, or names from real matches, in issues or pull requests.
