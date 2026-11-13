"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, type ChangeEvent } from "react";
import { FILTERS, MAX_SIZE, type Filters } from "@/lib/filters";
import { slotOf } from "@/lib/time";

const FIELD =
  "rounded-md border border-border bg-background px-2 py-1.5 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent";

/**
 * Date, from-time and group size, kept in the page's query. It is a plain GET form, so it works without
 * JavaScript; with it, each change applies at once by replacing the URL, keeping the URL's other parameters.
 */
export function FilterBar({
  date,
  from,
  size,
  dates,
}: Pick<Filters, "date" | "from" | "size"> & { dates: { first: string; last: string } }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // The inputs show the page's filters, and what is being typed until it is valid and the page catches up.
  const page = { date, from: slotOf(from), size: String(size) };
  const [values, setValues] = useState(page);
  const [lastPage, setLastPage] = useState(page);
  if (FILTERS.some((key) => page[key] !== lastPage[key])) {
    setLastPage(page);
    setValues(page);
  }

  function change(event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) {
    const input = event.currentTarget;
    setValues((values) => ({ ...values, [input.name]: input.value }));
    if (!input.checkValidity()) return; // e.g. a year still being typed
    // The URL plus this change and any earlier one still on its way to the URL, so quick changes don't undo each other.
    const params = new URLSearchParams(searchParams);
    for (const key of FILTERS) {
      const field = input.form!.elements.namedItem(key) as HTMLInputElement | HTMLSelectElement;
      if (field === input || (field.value !== page[key] && field.checkValidity())) params.set(key, field.value);
    }
    router.replace(`${pathname}?${params}`, { scroll: false });
  }

  return (
    <form method="get" aria-label="Filters" className="flex flex-wrap items-end gap-x-4 gap-y-3">
      {[...searchParams]
        .filter(([key]) => !(FILTERS as readonly string[]).includes(key))
        .map(([key, value], i) => (
          <input key={i} type="hidden" name={key} value={value} />
        ))}
      <label className="flex flex-col gap-1 text-sm text-muted">
        <span>Date</span>
        <input
          type="date"
          name="date"
          required
          min={dates.first}
          max={dates.last}
          value={values.date}
          onChange={change}
          className={FIELD}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm text-muted">
        <span>From</span>
        <input type="time" name="from" required step={15 * 60} value={values.from} onChange={change} className={FIELD} />
      </label>
      <label className="flex flex-col gap-1 text-sm text-muted">
        <span>Group size</span>
        <select name="size" value={values.size} onChange={change} className={FIELD}>
          {Array.from({ length: MAX_SIZE }, (_, i) => (
            <option key={i}>{i + 1}</option>
          ))}
        </select>
      </label>
      {/* Changes apply as they are made; without JavaScript, this button applies them. */}
      <noscript>
        <button type="submit" className={`${FIELD} font-semibold text-accent`}>
          Apply
        </button>
      </noscript>
    </form>
  );
}
