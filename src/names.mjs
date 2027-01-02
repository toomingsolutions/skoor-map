import { cleanText } from "./suggest.mjs";
import en from "./i18n/en.mjs";
import et from "./i18n/et.mjs";
const PLAIN = new Set([et.blue, et.red, en.blue, en.red]);
// The names a side gets when nobody types one: nothing in them to report.
export const plainNames = (a, b) => PLAIN.has(a) && PLAIN.has(b);
// A nickname or a team's name as somebody typed it, or null: no links, addresses or phone numbers.
export function cleanName(v, max = 20) {
  const s = cleanText(v, max);
  return s && !/https?:|www\.|@|\d{5,}/i.test(s) ? s : null;
}
