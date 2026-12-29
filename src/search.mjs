// Finding a court by what a person types: its name, its place, a sport or the code on its sign, in any order and without the dots over the letters.
export const plain = (s) => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9а-я]+/g, " ").trim();

// `words(court)`: everything else it may be called, such as its sports in both languages.
export function makeIndex(courts, name, words) {
  return courts.map((c) => { const n = plain(name(c)), place = plain(c[5]); return { c, name: ` ${n}`, place: ` ${place}`, all: ` ${n} ${place} ${plain(words(c))} ${c[0].toLowerCase()}` }; });
}

// Every word typed must begin a word of the court, or stand inside one ("hall" in "spordihall") when it has three letters or more. Best first: the name, then the place; among equals the favourites, then the nearest to `from` ([lat, lon]).
export function find(index, typed, { from, favourite = () => false, limit = 30 } = {}) {
  const asked = plain(typed).split(" ").filter(Boolean);
  if (!asked.length) return [];
  const far = ([, lat, lon]) => (from ? Math.hypot(lat - from[0], (lon - from[1]) * 0.52) : 0); // a degree of longitude is about half as long here
  return index.filter((e) => asked.every((w) => e.all.includes(w.length > 2 ? w : ` ${w}`)))
    .map((e) => ({ c: e.c, rank: (e.all.endsWith(` ${asked.join(" ")}`) && asked.join("").length === 4 ? -10 : 0) + (favourite(e.c) ? -1 : 0) + asked.reduce((n, w) => n + (e.name.includes(` ${w}`) ? 0 : e.place.includes(` ${w}`) ? 2 : e.name.includes(w) ? 3 : 5), 0), far: far(e.c) }))
    .sort((a, b) => a.rank - b.rank || a.far - b.far).slice(0, limit).map((e) => e.c);
}
