"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, type ChangeEvent } from "react";

export const FIELD =
  "rounded-md border border-border bg-background px-2 py-1.5 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent";
export const LABEL = "flex min-w-0 flex-col gap-1 text-sm text-muted";

type Field = HTMLInputElement | HTMLSelectElement;

/** A field's value in the query: a checkbox's value when checked, else "". */
const valueOf = (field: Field) => (field instanceof HTMLInputElement && field.type === "checkbox" && !field.checked ? "" : field.value);

/**
 * Fields kept in the page's query under `keys`, in a QueryForm: each change applies at once by replacing the URL,
 * keeping the URL's other parameters. `page` is the page's value for each key ("" for none). Returns the values to
 * show, and `field(key)`, the props that tie a field to its key.
 */
export function useQueryForm<K extends string>(keys: readonly K[], page: Record<K, string>) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // The fields show the page's values, and what is being typed until it is valid and the page catches up.
  const [values, setValues] = useState(page);
  const [lastPage, setLastPage] = useState(page);
  if (keys.some((key) => page[key] !== lastPage[key])) {
    setLastPage(page);
    setValues(page);
  }

  /** Shows `value` for `key` and applies it ("" removes it from the query). */
  function set(key: K, value: string) {
    setValues((values) => ({ ...values, [key]: value }));
    // The URL plus this change and any earlier one still on its way to the URL, in any query form on the page, so
    // quick changes don't undo each other. A field differing from its page value (data-page) is one on its way.
    const params = new URLSearchParams(searchParams);
    for (const field of document.querySelectorAll<Field>("[data-page]")) {
      if (field.name === key || valueOf(field) === field.dataset.page || !field.checkValidity()) continue;
      if (valueOf(field)) params.set(field.name, valueOf(field));
      else params.delete(field.name);
    }
    if (value) params.set(key, value);
    else params.delete(key);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  function change(event: ChangeEvent<Field>) {
    const input = event.currentTarget;
    if (input.checkValidity()) set(input.name as K, valueOf(input));
    else setValues((values) => ({ ...values, [input.name]: valueOf(input) })); // e.g. a year still being typed
  }

  return { values, set, field: (key: K) => ({ name: key, "data-page": page[key], onChange: change }) };
}

/**
 * A plain GET form for fields kept in the page's query under `keys`, so it works without JavaScript: it carries the
 * URL's other parameters, and an Apply button shows when JavaScript is off.
 */
export function QueryForm({ label, keys, children }: { label: string; keys: readonly string[]; children: React.ReactNode }) {
  const others = [...useSearchParams()].filter(([key]) => !keys.includes(key));

  return (
    <form method="get" aria-label={label} className="flex flex-wrap items-end gap-x-4 gap-y-3">
      {others.map(([key, value], i) => (
        <input key={i} type="hidden" name={key} value={value} />
      ))}
      {children}
      {/* Changes apply as they are made; without JavaScript, this button applies them. */}
      <noscript>
        <button type="submit" className={`${FIELD} font-semibold text-accent`}>
          Apply
        </button>
      </noscript>
    </form>
  );
}
