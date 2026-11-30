/** Lower-case and without accents, so « Frederic » finds « Frédéric ». */
export function foldText(value: string | number | null | undefined) {
  return String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("fr");
}

/** Whether any of the values holds every word typed, in any order. An empty search matches all. */
export function matchesSearch(search: string | undefined, ...values: (string | number | null | undefined)[]) {
  const words = foldText(search).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = values.map(foldText).join(" ");
  return words.every((word) => haystack.includes(word));
}
