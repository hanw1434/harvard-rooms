import type { Metadata } from "next";
import Link from "next/link";
import { Loading, Unavailable } from "@/components/loading";
import { connection } from "next/server";
import { Suspense } from "react";
import { AgentForm } from "@/components/agent-form";
import { availability, newYorkNow } from "@/lib/availability";
import { nextSlot } from "@/lib/time";

export const metadata: Metadata = { title: "Set up a booking agent" };

export default function AgentPage() {
  return (
    <>
      <Link href="/" className="inline-block py-1 text-sm font-semibold text-accent hover:underline">
        ← All libraries
      </Link>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Set up a booking agent</h1>
      <p className="mt-2 mb-6 max-w-2xl text-muted">
        Create instructions for a chatbot to check availability and book on LibCal after you confirm.
      </p>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="paper p-5 sm:p-7">
          <h2 className="text-2xl font-semibold">1. Your details</h2>
          <p className="mt-2 mb-5 text-sm text-muted">
            Your details stay in this form until you export them. The instructions include your name and email. Share them
            only with a chatbot you trust.
          </p>
          <Suspense fallback={<Loading what="libraries" />}>
            <Form />
          </Suspense>
        </section>
        <section className="rounded-2xl bg-tint p-5 sm:p-7">
          <h2 className="text-2xl font-semibold">2. Set up your chatbot</h2>
          <p className="mt-2 text-muted">Copy the instructions or download them as a file.</p>
          <dl className="mt-5 space-y-5">
            <div>
              <dt className="font-semibold">Claude</dt>
              <dd className="mt-1 text-muted">
                Paste the instructions into a project or use Open in Claude to start a new chat. For booking, paste them into
                Claude in Chrome.
              </dd>
            </div>
            <div>
              <dt className="font-semibold">ChatGPT</dt>
              <dd className="mt-1 text-muted">
                Paste the instructions into a project or custom GPT. Use agent mode for booking.
              </dd>
            </div>
            <div>
              <dt className="font-semibold">Other chatbots</dt>
              <dd className="mt-1 text-muted">
                Send the instructions as your first message. A chatbot with web access can check rooms. Without browser
                control, it can give you a link and the times to select yourself.
              </dd>
            </div>
          </dl>
          <h2 className="mt-6 border-t border-foreground/15 pt-5 text-xl font-semibold">3. Ask for a room</h2>
          <blockquote className="mt-2 font-serif text-lg text-accent">
            “Is there a room for three at Lamont tomorrow from 2 to 4 PM?”
          </blockquote>
        </section>
      </div>
    </>
  );
}

async function Form() {
  await connection(); // the libraries are listed for this moment
  const now = newYorkNow(new Date());
  const list = await availability.listLibraries({ date: now.date, from: nextSlot(now.from), size: 1 }).catch((error) => {
    console.error(error);
    return null;
  });
  if (!list) return <Unavailable />;
  return <AgentForm libraries={list.libraries.map((library) => library.name)} />;
}
