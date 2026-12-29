"use client";

import { FILTERS, MAX_SIZE, type Filters } from "@/lib/filters";
import { addDays, slotOf } from "@/lib/time";
import { Icon } from "./icon";
import { FIELD, LABEL, QueryForm, useQueryForm } from "./query-form";

/** Date, from-time and group size, kept in the page's query. The from-time is blank until one is chosen (`earliest`). */
export function FilterBar({
  date,
  from,
  earliest,
  size,
  dates,
}: Pick<Filters, "date" | "from" | "earliest" | "size"> & { dates: { first: string; last: string } }) {
  const { values, field, set, pending } = useQueryForm(FILTERS, {
    date,
    from: earliest ? "" : slotOf(from),
    size: String(size),
  });
  const relativeDay = values.date === dates.first ? "Today" : values.date === addDays(dates.first, 1) ? "Tomorrow" : "";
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
      className={`${FIELD} flex w-11 items-center justify-center px-0 text-muted hover:text-accent disabled:opacity-50 disabled:hover:text-muted`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={days < 0 ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} />
      </svg>
    </button>
  );

  return (
    <QueryForm label="Filters" keys={FILTERS} pending={pending} className="search-fields">
      {/* The arrows sit outside the label, which would otherwise name the first of them instead of the date. */}
      <div className="col-span-2 flex items-end gap-1 sm:col-span-1">
        {dayButton(-1)}
        <label className={`${LABEL} flex-1`}>
          <span className="flex justify-between">
            Date
            <span className="font-normal text-muted" aria-hidden="true">
              {relativeDay}
            </span>
          </span>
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
        <span className="flex items-center gap-1.5">
          From
          {!values.from && (
            <span aria-hidden="true" className="font-normal text-muted">
              (earliest)
            </span>
          )}
        </span>
        {/* min sets where the quarter hours count from; without it, from the last time typed (1:10 PM). */}
        <input
          type="time"
          {...field("from")}
          min="00:00"
          step={15 * 60}
          value={values.from}
          className={FIELD}
          aria-describedby="time-hint"
        />
        <span id="time-hint" className="sr-only">
          Boston time. Leave blank for the earliest opening. Use 15-minute intervals.
        </span>
      </label>
      <label className={LABEL}>
        <span>Group size</span>
        <span className="relative">
          <Icon name="people" className="pointer-events-none absolute top-3 left-3 size-5 text-muted" />
          <select {...field("size")} value={values.size} className={`${FIELD} w-full pl-10`}>
            {Array.from({ length: MAX_SIZE }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1 === MAX_SIZE ? `${MAX_SIZE}+` : i + 1}
              </option>
            ))}
          </select>
        </span>
      </label>
      <div className="col-span-full flex min-h-5 flex-wrap items-center gap-x-3 text-sm text-muted">
        <span className="inline-flex items-center gap-1.5">
          <Icon name="time" />
          Boston time
        </span>
        {values.date !== dates.first && (
          <button
            type="button"
            className="min-h-6 font-semibold text-accent hover:underline"
            onClick={() => set("date", dates.first)}
          >
            Back to today
          </button>
        )}
        {values.from && (
          <button type="button" className="min-h-6 font-semibold text-accent hover:underline" onClick={() => set("from", "")}>
            Use earliest time
          </button>
        )}
        {pending && <span aria-live="polite">Updating…</span>}
        <span className="time-error hidden font-semibold text-accent">Choose a time on the quarter hour.</span>
        <span className="date-error hidden font-semibold text-accent">Choose a day in the booking window.</span>
      </div>
    </QueryForm>
  );
}
