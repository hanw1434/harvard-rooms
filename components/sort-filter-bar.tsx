"use client";

import { useState } from "react";
import { Icon } from "./icon";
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
  const [expanded, setExpanded] = useState(false);
  const { values, field, pending } = useQueryForm(SORT_FILTER_KEYS, {
    sort,
    free: free ? "1" : "",
    minFree: minFree ? String(minFree) : "",
    type: type ?? "",
    floor: floor ?? "",
  });

  const count = [values.free, values.minFree, values.type, values.floor].filter(Boolean).length;
  return (
    <QueryForm
      label="Sort and filter rooms"
      keys={SORT_FILTER_KEYS}
      pending={pending}
      className="flex flex-wrap items-end gap-3"
    >
      <label className={`${LABEL} flex-1 md:flex-auto md:max-w-60`}>
        <span>Sort by</span>
        <select {...field("sort")} value={values.sort} className={FIELD}>
          {SORTS.map((value) => (
            <option key={value} value={value}>
              {SORT_LABELS[value]}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="action order-1 text-sm md:hidden"
        aria-expanded={expanded}
        aria-controls="room-filters"
        onClick={() => setExpanded(!expanded)}
      >
        <Icon name="filters" /> Filters{count > 0 && ` (${count})`}
      </button>
      <div
        id="room-filters"
        className={`order-2 w-full grid-cols-2 items-end gap-3 md:contents ${expanded ? "grid" : "hidden"}`}
      >
        <label className="col-span-full flex min-h-11 cursor-pointer items-center gap-2 text-base">
          <input
            type="checkbox"
            {...field("free")}
            value="1"
            checked={values.free === "1"}
            className="size-4 accent-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          />
          Free {when}
        </label>
        <label className={`${LABEL} md:max-w-60 md:flex-auto`}>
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
          <label className={`${LABEL} md:max-w-60 md:flex-auto`}>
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
          <label className={`${LABEL} md:max-w-60 md:flex-auto`}>
            <span>Floor</span>
            <select {...field("floor")} value={values.floor} className={FIELD}>
              <option value="">All floors</option>
              {floors.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {pending && (
        <span className="order-last self-center text-sm text-muted" aria-live="polite">
          Updating…
        </span>
      )}
    </QueryForm>
  );
}
