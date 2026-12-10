import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { AgentForm } from "@/components/agent-form";
import { availability, newYorkNow } from "@/lib/availability";
import { nextSlot } from "@/lib/time";

export const metadata: Metadata = { title: "Set up a booking agent" };

const H2 = "mt-10 text-xl font-semibold";

export default function AgentPage() {
  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-semibold">Set up a booking agent</h1>
      <p className="mt-2 text-muted">
        Give an AI chatbot your details once. Then ask it for a room in plain words, typed or spoken, such as &ldquo;Is
        there a room for 3 at Lamont tomorrow from 2 to 4?&rdquo; It checks what&apos;s free here and books on LibCal
        for you once you say yes.
      </p>

      <h2 className={H2}>1. Your details</h2>
      <p className="mt-1 mb-4 text-sm text-muted">
        Study Rooms doesn&apos;t save or send what you type here: it only goes into the instructions you copy. They hold
        your name and email, so give them only to a chatbot you trust.
      </p>
      <Suspense fallback={<p className="text-muted">Loading libraries…</p>}>
        <Form />
      </Suspense>

      <h2 className={H2}>2. Give the instructions to your chatbot</h2>
      <dl className="mt-4 space-y-4">
        <div>
          <dt className="font-semibold">Claude</dt>
          <dd className="mt-1 text-muted">
            Create a project on claude.ai, paste the instructions into its project instructions, and chat in it by text
            or voice. To have Claude book for you, use Claude in Chrome, which can use your browser: paste them into its
            chat, or save them as a shortcut by typing &ldquo;/&rdquo;. Open in Claude starts a chat with them now.
          </dd>
        </div>
        <div>
          <dt className="font-semibold">ChatGPT</dt>
          <dd className="mt-1 text-muted">
            Create a project or a custom GPT and paste the instructions into its instructions. To have ChatGPT book for
            you, turn on agent mode (type /agent), which can use a browser.
          </dd>
        </div>
        <div>
          <dt className="font-semibold">Any other chatbot</dt>
          <dd className="mt-1 text-muted">
            Paste them into its custom instructions or system prompt, or send them as your first message. It needs to
            read web pages to check rooms, and to use a browser to book; without one, it gives you the room&apos;s LibCal
            link and the times to pick.
          </dd>
        </div>
      </dl>
    </div>
  );
}

async function Form() {
  await connection(); // the libraries are listed for this moment
  const now = newYorkNow(new Date());
  const list = await availability.listLibraries({ date: now.date, from: nextSlot(now.from), size: 1 }).catch((error) => {
    console.error(error);
    return null;
  });
  if (!list) return <p className="text-muted">Library information is unavailable right now.</p>;
  return <AgentForm libraries={list.libraries.map((library) => library.name)} />;
}
