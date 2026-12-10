"use client";

import { useState, type MouseEvent } from "react";
import { AFFILIATION, agentInstructions, type AgentBooking } from "@/lib/agent";
import { MAX_SIZE } from "@/lib/filters";
import { FIELD, LABEL } from "./query-form";

const BUTTON =
  "rounded-md border border-border px-3 py-2 font-semibold hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/**
 * The person's details and booking, turned into instructions for an AI agent to book on LibCal: copied, downloaded or
 * opened in Claude. Nothing is stored: the details live in the form until the page closes. With a `room` it books that
 * room on `date`; else the person picks one of `libraries`, a date in `dates` and a group size, and the agent a room.
 */
export function AgentForm({
  room,
  libraries,
  date,
  dates,
  start = "",
  end = "",
  size = 1,
}: {
  room?: AgentBooking["room"];
  libraries?: { slug: string; name: string }[];
  date: string;
  dates?: { first: string; last: string };
  start?: string;
  end?: string;
  size?: number;
}) {
  const [status, setStatus] = useState("");
  const [librarySlug, setLibrarySlug] = useState(libraries?.[0]?.slug);
  const [standing, setStanding] = useState("");
  const libraryName = room?.library ?? libraries?.find(({ slug }) => slug === librarySlug)?.name;
  const asksAffiliation = AFFILIATION.libraries.includes(libraryName ?? "");
  const standingFields = AFFILIATION.statuses[standing] ?? [];

  /** The instructions from the form, or null when it's incomplete (the browser then says what's missing). */
  function instructions(event: MouseEvent<HTMLButtonElement>): string | null {
    const form = event.currentTarget.form!;
    const value = (name: string) => String(new FormData(form).get(name) ?? "").trim();
    const endField = form.elements.namedItem("end") as HTMLInputElement;
    endField.setCustomValidity(value("end") && value("end") <= value("start") ? "Choose an end after the start." : "");
    if (!form.reportValidity()) return null;
    const booking = { date: value("date") || date, start: value("start"), end: value("end"), size: Number(value("size") || size) };
    const library = libraries?.find(({ slug }) => slug === value("library"));
    const query = new URLSearchParams({ date: booking.date, from: booking.start, size: String(booking.size) });
    return agentInstructions({
      firstName: value("firstName"),
      lastName: value("lastName"),
      email: value("email"),
      ...booking,
      room,
      library: library && { name: library.name, url: `${location.origin}/library/${library.slug}?${query}` },
      affiliation: asksAffiliation
        ? Object.fromEntries(
            ["Status", ...standingFields, "School/Affiliation"].map((label) => [label, value(label)]),
          )
        : undefined,
    });
  }

  function copy(event: MouseEvent<HTMLButtonElement>) {
    const text = instructions(event);
    if (!text) return;
    navigator.clipboard.writeText(text).then(
      () => setStatus("Copied. Paste them into your agent."),
      () => setStatus("Couldn't copy them here; download them instead."),
    );
  }

  function download(event: MouseEvent<HTMLButtonElement>) {
    const text = instructions(event);
    if (!text) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
    link.download = "study-room-booking.md";
    link.click();
    URL.revokeObjectURL(link.href);
    setStatus("Downloaded study-room-booking.md.");
  }

  function openInClaude(event: MouseEvent<HTMLButtonElement>) {
    const text = instructions(event);
    if (!text) return;
    window.open(`https://claude.ai/new?q=${encodeURIComponent(text)}`, "_blank", "noopener");
    setStatus("Opened in Claude, in a new tab.");
  }

  return (
    <form noValidate onSubmit={(event) => event.preventDefault()} className="space-y-4">
      <p className="text-sm text-muted">
        Hand these to an AI agent that can use your browser, such as Claude in Chrome. It books on LibCal, leaving the
        HarvardKey sign-in and the final OK to you. Study Rooms doesn&apos;t save or send what you type here.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {libraries && (
          <label className={`${LABEL} sm:col-span-2`}>
            <span>Library</span>
            <select name="library" required value={librarySlug} onChange={(event) => setLibrarySlug(event.target.value)} className={FIELD}>
              {libraries.map(({ slug, name }) => (
                <option key={slug} value={slug}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        {dates && (
          <label className={LABEL}>
            <span>Date</span>
            <input type="date" name="date" required min={dates.first} max={dates.last} defaultValue={date} className={FIELD} />
          </label>
        )}
        {!room && (
          <label className={LABEL}>
            <span>Group size</span>
            <select name="size" defaultValue={size} className={FIELD}>
              {Array.from({ length: MAX_SIZE }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1 === MAX_SIZE ? `${MAX_SIZE}+` : i + 1}
                </option>
              ))}
            </select>
          </label>
        )}
        {/* min: quarter hours count from midnight, not from the last time typed. */}
        <label className={LABEL}>
          <span>From</span>
          <input type="time" name="start" required min="00:00" step={15 * 60} defaultValue={start} className={FIELD} />
        </label>
        <label className={LABEL}>
          <span>To</span>
          <input type="time" name="end" required min="00:00" step={15 * 60} defaultValue={end} className={FIELD} />
        </label>
        <label className={LABEL}>
          <span>First name</span>
          <input name="firstName" required autoComplete="given-name" className={FIELD} />
        </label>
        <label className={LABEL}>
          <span>Last name</span>
          <input name="lastName" required autoComplete="family-name" className={FIELD} />
        </label>
        <label className={`${LABEL} sm:col-span-2`}>
          <span>Email</span>
          <input type="email" name="email" required autoComplete="email" className={FIELD} />
        </label>
        {asksAffiliation && (
          <>
            <p className="text-sm text-muted sm:col-span-2">{libraryName}&apos;s booking form also asks for these.</p>
            <label className={LABEL}>
              <span>Status</span>
              <select name="Status" required value={standing} onChange={(event) => setStanding(event.target.value)} className={FIELD}>
                <option value="">Choose…</option>
                {Object.keys(AFFILIATION.statuses).map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
            {standingFields.map((label) => (
              <label key={label} className={LABEL}>
                <span>{label}</span>
                <input name={label} required className={FIELD} />
              </label>
            ))}
            <label className={`${LABEL} sm:col-span-2`}>
              <span>School/Affiliation</span>
              <select name="School/Affiliation" required defaultValue="" className={FIELD}>
                <option value="">Choose…</option>
                {AFFILIATION.schools.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={copy} className={BUTTON}>
          Copy instructions
        </button>
        <button type="button" onClick={download} className={BUTTON}>
          Download
        </button>
        <button type="button" onClick={openInClaude} className={BUTTON}>
          Open in Claude
          <span className="sr-only"> (new tab)</span>
        </button>
      </div>
      <p role="status" className="text-sm text-muted">
        {status}
      </p>
    </form>
  );
}
