"use client";

import { FILTERS, MAX_SIZE, type Filters } from "@/lib/filters";
import { addDays, slotOf } from "@/lib/time";
import { FIELD, LABEL, QueryForm, useQueryForm } from "./query-form";

/** Date, from-time and group size, kept in the page's query. The from-time is blank until one is chosen (`earliest`). */
export function FilterBar({
  date,
  from,
  earliest,
  size,
  dates,
}: Pick<Filters, "date" | "from" | "earliest" | "size"> & { dates: { first: string; last: string } }) {
  const { values, field, set } = useQueryForm(FILTERS, { date, from: earliest ? "" : slotOf(from), size: String(size) });
  // From the date shown, which a quick earlier click may have moved ahead of the page's. Kept within the dates that can
  // be chosen, as one typed outside them isn't applied: the page would show another day's rooms.
  const dayButton = (days: -1 | 1) => (
    <button
      type="button"
      aria-label={days < 0 ? "Previous day" : "Next day"}
      disabled={!values.date || (days < 0 ? values.date <= dates.first : values.date >= dates.last)}
      onClick={() => {
        const day = addDays(values.date, days);
        set("date", day < dates.first ? dates.first : day > dates.last ? dates.last : day);
      }}
      className={`${FIELD} text-muted hover:text-accent disabled:opacity-40 disabled:hover:text-muted`}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d={days < 0 ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} />
      </svg>
    </button>
  );

  return (
    <QueryForm label="Filters" keys={FILTERS}>
      {/* The arrows sit outside the label, which would otherwise name the first of them instead of the date. */}
      <div className="flex items-end gap-1">
        {dayButton(-1)}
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
        {dayButton(1)}
      </div>
      <label className={LABEL}>
        <span>From</span>
        {/* min sets where the quarter hours count from; without it, from the last time typed (1:10 PM). */}
        <input type="time" {...field("from")} min="00:00" step={15 * 60} value={values.from} className={FIELD} />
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
