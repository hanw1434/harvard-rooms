import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { availability, newYorkNow } from "@/lib/availability";

// Placeholder until the room blocks (#4): shows the library's name.
export default function LibraryPage({ params }: PageProps<"/library/[slug]">) {
  return (
    <Suspense>
      <Library params={params} />
    </Suspense>
  );
}

async function Library({ params }: Pick<PageProps<"/library/[slug]">, "params">) {
  const { slug } = await params;
  await connection();
  const { libraries } = await availability.listLibraries({ ...newYorkNow(new Date()), size: 1 });
  const library = libraries.find((l) => l.slug === slug) ?? notFound();

  return (
    <>
      <Link href="/" className="text-sm text-muted hover:text-accent">
        ← All libraries
      </Link>
      <h1 className="mt-2 text-3xl font-semibold">{library.name}</h1>
      <p className="mt-2 text-muted">{library.hours}</p>
    </>
  );
}
