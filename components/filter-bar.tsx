"use client";

import { FILTERS, MAX_SIZE, type Filters } from "@/lib/filters";
import { slotOf } from "@/lib/time";
import { FIELD, LABEL, QueryForm, useQueryForm } from "./query-form";

/** Date, from-time and group size, kept in the page's query. The from-time is blank until one is chosen (`earliest`). */
export function FilterBar({
  date,
  from,
  earliest,
  size,
  dates,
}: Pick<Filters, "date" | "from" | "earliest" | "size"> & { dates: { first: string; last: string } }) {
  const { values, field } = useQueryForm(FILTERS, { date, from: earliest ? "" : slotOf(from), size: String(size) });

  return (
    <QueryForm label="Filters" keys={FILTERS}>
      <label className={LABEL}>
        <span>Date</span>
        <input
          type="date"
          {...field("date")}
          required
          min={dates.first}
          max={dates.last}
          value={values.date}
          className={FIELD}
        />
      </label>
      <label className={LABEL}>
        <span>From</span>
        <input type="time" {...field("from")} step={15 * 60} value={values.from} className={FIELD} />
      </label>
      <label className={LABEL}>
        <span>Group size</span>
        <select {...field("size")} value={values.size} className={FIELD}>
          {Array.from({ length: MAX_SIZE }, (_, i) => (
            <option key={i} value={i + 1}>
              {i + 1 === MAX_SIZE ? `${MAX_SIZE}+` : i + 1}
            </option>
          ))}
        </select>
      </label>
    </QueryForm>
  );
}
