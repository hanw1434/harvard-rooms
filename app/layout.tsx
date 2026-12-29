import type { Metadata } from "next";
import { Source_Sans_3, Source_Serif_4 } from "next/font/google";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { ThemeToggle } from "@/components/theme-toggle";
import { siteConfig } from "@/lib/site-config";
import { themeScript } from "@/lib/theme";
import "./globals.css";

const serif = Source_Serif_4({ subsets: ["latin"], variable: "--font-source-serif" });
const sans = Source_Sans_3({ subsets: ["latin"], variable: "--font-source-sans" });

export const metadata: Metadata = {
  title: { default: siteConfig.name, template: `%s · ${siteConfig.name}` },
  description: siteConfig.subtitle,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // data-theme is set by themeScript before React hydrates.
    <html lang="en" className={`${serif.variable} ${sans.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="flex min-h-dvh flex-col bg-background font-sans text-foreground antialiased">
        <header className="border-b border-border bg-surface">
          <div className="shell flex items-center justify-between gap-2 py-3 sm:py-4">
            <Link href="/" className="flex items-center gap-2.5 rounded-lg">
              <span className="hidden size-9 shrink-0 min-[345px]:grid place-items-center rounded-xl bg-accent text-surface sm:size-11">
                <Icon name="library" className="size-6 sm:size-7" />
              </span>
              <span>
                <span className="block font-serif text-lg leading-tight whitespace-nowrap font-semibold tracking-tight sm:text-2xl">
                  {siteConfig.name}
                </span>
                <span className="hidden text-sm text-muted sm:block">{siteConfig.subtitle}</span>
              </span>
            </Link>
            <div className="flex items-center gap-1 sm:gap-4">
              <Link
                href="/agent"
                className="flex min-h-11 items-center gap-2 rounded-lg px-1 text-sm font-semibold hover:text-accent sm:px-3 sm:text-base"
              >
                <Icon name="spark" className="hidden size-5 text-accent min-[360px]:block" />
                Booking agent
              </Link>
              <ThemeToggle />
            </div>
          </div>
        </header>
        <main className="shell flex-1 py-5 sm:py-8">{children}</main>
        <footer className="border-t border-border">
          <div className="shell flex flex-wrap justify-between gap-x-4 gap-y-2 py-6 text-sm text-muted">
            <p>Not affiliated with Harvard</p>
            <p>
              Made by{" "}
              <a
                href="https://hanw1434.github.io/"
                className="rounded-sm underline underline-offset-4 hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                Han Wu
              </a>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
