// The optional seventh value of a court: 1 a hall, 2 a school's (no live games there).
export const HALL = 1, SCHOOL = 2;
const SCHOOLS = /kool|gümnaasium|lütseum|kolledž|lasteaed|õppekoh/i, ADULTS = /ülikool|kõrgkool/i;
export const isSchool = (text) => SCHOOLS.test(text.replace(new RegExp(ADULTS, "gi"), ""));
export const flagsOf = (c) => (c[6] ?? 0) | (isSchool(c[4]) ? SCHOOL : 0);
// Lays the sports register's names, halls and missing courts over the OpenStreetMap list. Kept as a file of its own: delete it and all of it is gone.
export function withRegister(courts, register) {
  if (!register) return courts;
  return [...courts.map((c) => {
    const [name, flags] = register.change[c[0]] ?? [];
    return name || flags ? [c[0], c[1], c[2], c[3], c[4] || name || "", c[5], (c[6] ?? 0) | (flags ?? 0)] : c;
  }), ...register.add];
}
