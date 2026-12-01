/**
 * Column filters on a list, shaped by the column's kind: a number is a range, a date a range of
 * days, a reference or a choice a set of values, text a "contains".
 */
export type ColumnFilterType = "number" | "date" | "select" | "text";

export interface ColumnFilterValue {
  min?: string;
  max?: string;
  from?: string;
  to?: string;
  values?: string[];
  text?: string;
}

export type TableFilters = Record<string, ColumnFilterValue>;

export function isActive(value: ColumnFilterValue | undefined): boolean {
  if (!value) return false;
  return Boolean(
    value.min?.trim() || value.max?.trim() || value.from || value.to || value.values?.length || value.text?.trim(),
  );
}

/** Drops the empty ones, so a cleared field does not linger as a filter. */
export function cleanFilters(filters: TableFilters): TableFilters {
  return Object.fromEntries(Object.entries(filters).filter(([, value]) => isActive(value)));
}

/** As the API reads them: f.{colonne}, f.{colonne}.min / .max, f.{colonne}.du / .au. */
export function filtersToQuery(filters: TableFilters): Record<string, string> {
  const query: Record<string, string> = {};
  for (const [key, value] of Object.entries(cleanFilters(filters))) {
    if (value.min?.trim()) query[`f.${key}.min`] = value.min.trim().replace(",", ".");
    if (value.max?.trim()) query[`f.${key}.max`] = value.max.trim().replace(",", ".");
    if (value.from) query[`f.${key}.du`] = value.from;
    if (value.to) query[`f.${key}.au`] = value.to;
    if (value.values?.length) query[`f.${key}`] = value.values.join(",");
    if (value.text?.trim()) query[`f.${key}`] = value.text.trim();
  }
  return query;
}

/**
 * Whether a row passes the filters, for a list held whole in the browser rather than filtered by
 * the API. The value of each column is read through `value`.
 */
export function matchesColumnFilters(
  filters: TableFilters,
  value: (key: string) => string | number | null | undefined,
): boolean {
  for (const [key, filter] of Object.entries(cleanFilters(filters))) {
    const raw = value(key);
    if (filter.text?.trim()) {
      const wanted = filter.text.trim().toLocaleLowerCase("fr-CA");
      if (!String(raw ?? "").toLocaleLowerCase("fr-CA").includes(wanted)) return false;
    }
    if (filter.values?.length && !filter.values.includes(String(raw ?? ""))) return false;
    const number = typeof raw === "number" ? raw : Number(raw);
    if (filter.min?.trim() && !(number >= Number(filter.min.replace(",", ".")))) return false;
    if (filter.max?.trim() && !(number <= Number(filter.max.replace(",", ".")))) return false;
    if (filter.from && !(String(raw ?? "") >= filter.from)) return false;
    if (filter.to && !(String(raw ?? "") <= filter.to)) return false;
  }
  return true;
}
