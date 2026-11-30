/**
 * What counts as a phone: a narrow screen, or any touch screen narrower than the widest tablet
 * (a 13" iPad Pro on its side is 1376px). The same rule as the sm/md/lg variants in globals.css.
 */
export const PHONE_QUERY = "(max-width: 767px), (pointer: coarse) and (max-width: 1503px)";

export function isPhoneScreen() {
  return typeof window !== "undefined" && window.matchMedia(PHONE_QUERY).matches;
}
