"use client";

import { useState, type MouseEvent } from "react";
import { AFFILIATION, agentInstructions } from "@/lib/agent";
import { Icon } from "./icon";
import { FIELD, LABEL } from "./query-form";

const FILE = "study-rooms-agent.md";

/**
 * The person's details and favourite `libraries`, turned into system instructions for a chatbot that finds and books
 * rooms for them: copied, downloaded or opened in Claude. Nothing is stored: the details live in the form until the
 * page closes.
 */
export function AgentForm({ libraries }: { libraries: string[] }) {
  const [status, setStatus] = useState("");
  const [standing, setStanding] = useState("");
  const standingFields = AFFILIATION.statuses[standing] ?? [];

  /** The instructions from the form, or null when it's incomplete (the browser then says what's missing). */
  function instructions(event: MouseEvent<HTMLButtonElement>): string | null {
    const form = event.currentTarget.form!;
    if (!form.reportValidity()) return null;
    const data = new FormData(form);
    const value = (name: string) => String(data.get(name) ?? "").trim();
    return agentInstructions(
      {
        firstName: value("firstName"),
        lastName: value("lastName"),
        email: value("email"),
        affiliation: standing
          ? Object.fromEntries(["Status", ...standingFields, "School/Affiliation"].map((label) => [label, value(label)]))
          : {},
        libraries: data.getAll("library").map(String),
      },
      location.origin,
    );
  }

  async function copy(event: MouseEvent<HTMLButtonElement>) {
    const text = instructions(event);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Copied. Paste them into your chatbot.");
    } catch {
      setStatus("Clipboard unavailable. Use Download to save the instructions.");
    }
  }

  function download(event: MouseEvent<HTMLButtonElement>) {
    const text = instructions(event);
    if (!text) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
    link.download = FILE;
    link.click();
    URL.revokeObjectURL(link.href);
    setStatus(`Downloaded ${FILE}.`);
  }

  function openInClaude(event: MouseEvent<HTMLButtonElement>) {
    const text = instructions(event);
    if (!text) return;
    window.open(`https://claude.ai/new?q=${encodeURIComponent(text)}`, "_blank", "noopener");
    setStatus("Opened in Claude, in a new tab.");
  }

  return (
    <form noValidate onChange={() => setStatus("")} onSubmit={(event) => event.preventDefault()} className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2">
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
      </div>

      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="font-semibold">Status and school</legend>
        <p className="-mt-1 text-sm text-muted sm:col-span-2">
          Cabot Science Library&apos;s booking form asks for these, and they tell the agent which rooms only one school&apos;s
          students may book. Leave them out and it asks when it needs them.
        </p>
        <label className={LABEL}>
          <span>Status</span>
          <select name="Status" value={standing} onChange={(event) => setStanding(event.target.value)} className={FIELD}>
            <option value="">None given</option>
            {Object.keys(AFFILIATION.statuses).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        {standing && (
          <>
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
      </fieldset>

      <fieldset>
        <legend className="font-semibold">Favourite libraries</legend>
        <p className="mt-1 text-sm text-muted">Where the agent looks first when you don&apos;t name a library.</p>
        <div className="mt-2 grid gap-x-4 sm:grid-cols-2">
          {libraries.map((name) => (
            <label key={name} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg py-1.5 hover:text-accent">
              <input className="size-4 shrink-0" type="checkbox" name="library" value={name} />
              {name}
            </label>
          ))}
        </div>
      </fieldset>

      <p className="mb-3 text-sm text-muted">Open in Claude sends these details to Claude in the new tab’s URL.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={copy} className="action primary">
          Copy instructions
        </button>
        <button type="button" onClick={download} className="action">
          Download
        </button>
        <button type="button" onClick={openInClaude} className="action">
          Open in Claude <Icon name="external" />
          <span className="sr-only"> (new tab)</span>
        </button>
      </div>
      <p role="status" className="text-sm text-muted">
        {status}
      </p>
    </form>
  );
}
