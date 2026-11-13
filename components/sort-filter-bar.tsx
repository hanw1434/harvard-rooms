"use client";

import { MIN_FREE, SORT_FILTER_KEYS, SORTS, type Sort, type SortFilter, type SortFilterChoice } from "@/lib/sort-filter";
import { FIELD, LABEL, QueryForm, useQueryForm } from "./query-form";

const SORT_LABELS: Record<Sort, string> = {
  soonest: "Soonest free",
  name: "A–Z",
  capacity: "Most seats",
  longest: "Longest free stretch",
};

/**
 * How a library's rooms are sorted and filtered, kept in the page's query like the filter bar. Type and floor are
 * offered only when there is a choice. `when` is from freeWhen ("now", "at 2 PM").
 */
export function SortFilterBar({
  sort,
  free,
  minFree,
  type,
  floor,
  types,
  floors,
  when,
}: SortFilterChoice & Pick<SortFilter, "types" | "floors"> & { when: string }) {
  const { values, field } = useQueryForm(SORT_FILTER_KEYS, {
    sort,
    free: free ? "1" : "",
    minFree: minFree ? String(minFree) : "",
    type: type ?? "",
    floor: floor ?? "",
  });

  return (
    <QueryForm label="Sort and filter rooms" keys={SORT_FILTER_KEYS}>
      <label className={LABEL}>
        <span>Sort by</span>
        <select {...field("sort")} value={values.sort} className={FIELD}>
          {SORTS.map((value) => (
            <option key={value} value={value}>
              {SORT_LABELS[value]}
            </option>
          ))}
        </select>
      </label>
      {/* As tall as the selects, so it lines up with them. */}
      <label className="flex items-center gap-2 border border-transparent py-1.5 text-base">
        <input
          type="checkbox"
          {...field("free")}
          value="1"
          checked={values.free === "1"}
          className="size-4 accent-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        />
        Free {when}
      </label>
      <label className={LABEL}>
        <span>Free for at least</span>
        <select {...field("minFree")} value={values.minFree} className={FIELD}>
          <option value="">Any</option>
          {MIN_FREE.map((minutes) => (
            <option key={minutes} value={minutes}>
              {minutes < 60 ? `${minutes} min` : `${minutes / 60} h`}
            </option>
          ))}
        </select>
      </label>
      {types.length > 0 && (
        <label className={LABEL}>
          <span>Type</span>
          <select {...field("type")} value={values.type} className={FIELD}>
            <option value="">All types</option>
            {types.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
      )}
      {floors.length > 0 && (
        <label className={LABEL}>
          <span>Floor</span>
          <select {...field("floor")} value={values.floor} className={FIELD}>
            <option value="">All floors</option>
            {floors.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
      )}
    </QueryForm>
  );
}
