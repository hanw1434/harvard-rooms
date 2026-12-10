## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Development

Next.js 16 (App Router) + TypeScript + Tailwind 4, npm, Node 26. This Next.js version may differ from what you know: read the guide in `node_modules/next/dist/docs/` before writing Next.js code (see `AGENTS.md`).

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on http://localhost:3000 |
| `npm run build` / `npm run start` | Production build / serve it |
| `npm run typecheck` | Generate route types, then `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm test` | Unit tests (Vitest, `**/*.test.ts(x)`); one file: `npx vitest run lib/theme.test.ts` |
| `npm run e2e` | Browser tests (Playwright, Chromium, `e2e/*.spec.ts`); builds and serves the app on port `E2E_PORT` (default 3100), never reusing a server already there. In a worktree, set a unique port so parallel agents don't collide: `E2E_PORT=3150 npm run e2e`. First run: `npx playwright install chromium` |

CI (`.github/workflows/ci.yml`) runs typecheck, lint, unit and browser tests on every PR and push to `main`.

- Site-wide settings (app name, subtitle; later cache times etc.) live in `lib/site-config.ts`.
- Data source: the `DATA_SOURCE` env var is `fake` or `live`, defaulting to `live` when `NODE_ENV` is `production` (`npm run build`/`start`) and `fake` otherwise (`npm run dev`, Vitest). Live takes rooms and availability from Harvard Library's LibCal site (`libcalSites` in site config; `lib/availability/libcal.ts`: public pages only, GET with no login and no borrowed headers such as a Referer) and library places (coordinates, addresses, hours) from Harvard Library's public feed, for each LibCal location the feed lists by name, and for each other feed library with group or independent study rooms in the feed's spaces (Lamont, Gutman, HKS, Ernst Mayr). Those rooms, booked some other way, come from the feed alone (`feedRooms` in `library-feed.ts`, served by `withFeedDetails` for any library that isn't a LibCal location with rooms): no slots and no LibCal availability requests, so they show while LibCal is down (once LibCal's locations have been read); each has an `access` (walk-in, book on its feed `booking_link`, or ask staff), is never free now, and its "what you need to know" is its description. Each LibCal room also takes the photo, amenities, noise level and floor of the feed space it matches in the same library, by room number or name (`withFeedDetails` in `library-feed.ts`); unmatched rooms keep LibCal's details. Both are cached on the server with `"use cache: remote"` in `lib/availability/index.ts`: the feed and LibCal's locations, rooms and booking window for a day, each library's availability on a date for a minute (`availabilityCacheLife` in site config). Playwright's web server sets `DATA_SOURCE=fake`: tests and CI never call the live feed or LibCal. Try live locally with `DATA_SOURCE=live npm run dev`.
- Safeguard (`lib/availability/safeguard.ts`, wired in `index.ts`): every outbound request gives up after `requestTimeout`. After a request for a LibCal location fails (error status, refusal or timeout), that location (for the list of locations, the site) is left alone for `libcalBackoff` (5 min), then asked by one request, while the site's other locations are asked as usual; a page the parser can't read (`FormatError`) holds back only that page. Meanwhile each library shows its last good availability marked `stale` with its real fetch time (kept per server instance), or says its rooms couldn't be loaded. Pages show one notice under "Updated …" (`noticeText` in `components/updated.tsx`). After `alerts.failuresBeforeAlert` failed refreshes of a location in a row, or at once for a `FormatError`, `lib/alerts.ts` opens a `needs-triage` GitHub issue titled by problem kind, unless an open issue has that title. Its token is the `ALERT_GITHUB_TOKEN` env var (a fine-grained token with only Issues read/write on this repo); without one it only logs. Tests use fakes; nothing calls GitHub.
- Eligibility: the service hides rooms only faculty or staff may book, or that can't be booked online, and tags rooms limited to one school's affiliates or students ("Divinity affiliates", "HGSE students"), from the wording in each room's category name (the feed's room type) and description. The wording patterns all live in `lib/availability/eligibility.ts`. LibCal's rooms list cuts descriptions short ("..."); for those rooms `libcal.ts` reads the full one from the room's `/space/<id>` page, cached for a day with the room list. If that page fails, the cut-off text is used (and logged) and that list is kept only for minutes (`libcalRoomListRetryCacheLife`).
- Booking agent (`/agent`, linked from the header): a form (`components/agent-form.tsx`) takes the person's name, email, the status and school Cabot's LibCal form asks for (`AFFILIATION`), and favourite libraries, and `agentInstructions` (`lib/agent.ts`) turns them into system instructions for a chatbot (Claude, ChatGPT or another), copied, downloaded or opened in Claude. Nothing is stored or sent: the details live in the form. The chatbot finds rooms in the agents' feed, `GET /api/rooms` (`app/api/rooms/route.ts`: every library's rooms on `?date=`, default today, rest of the day only, with `dates` linking each bookable date, since some chatbots may only fetch links they were given), and books on LibCal in the person's browser once they say yes, as `docs/libcal-booking-form.md` describes: when LibCal's form changes, update both. The instructions stay under 8,000 characters, a custom GPT's limit (tested).
- Fixtures are saved real responses in `lib/availability/fixtures/`; re-record them (a few requests, at least 10 s apart, generic User-Agent, never logged in) when a format changes. URLs are listed in `library-feed.test.ts` and `libcal.test.ts`.
- Colour tokens are defined once in `app/globals.css` (`background`, `foreground`, `muted`, `accent`, `border`; light set in `@theme`, dark set under `[data-theme="dark"]`). Use them as `bg-background`, `text-accent`, etc.
- The resolved theme is `data-theme="light" | "dark"` on `<html>`, set before first paint by `themeScript` in `lib/theme.ts` (stored choice, else the device setting). Tailwind's `dark:` variant follows it.
