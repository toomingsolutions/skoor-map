import en from "./i18n/en.mjs";
import et from "./i18n/et.mjs";
const PLAIN = new Set([et.blue, et.red, en.blue, en.red]);
// The names a side gets when nobody types one: nothing in them to report.
export const plainNames = (a, b) => PLAIN.has(a) && PLAIN.has(b);
