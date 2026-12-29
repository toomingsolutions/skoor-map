// Everything that is about one site rather than the app. Running your own copy? Start here (docs/self-hosting.md).
export const SITE = {
  name: "Skoor",
  // The address printed on QR signs. Signs stay up for years: choose it once.
  host: "skoor.ee",
  // The language of the signs; a line in English is added under it.
  signLanguage: "et",
  operator: "Tooming Solutions OÜ",
  contact: "info@skoor.ee",
  // Where people find the source of the version you run (the AGPL asks for it).
  source: "https://github.com/toomingsolutions/skoor-map",
  // Whether a score kept here goes into the video filmed with EasySportStream. On once both of its apps can take a match from the link.
  filmScore: false,
  // The area the map shows and takes suggestions from.
  area: { west: 21.3, south: 57.4, east: 28.4, north: 59.95 },
  // scripts/courts.mjs refuses to write fewer courts than this: a guard against a half-empty answer.
  minCourts: 2000,
};
