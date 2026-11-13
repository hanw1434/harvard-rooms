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
| `npm run e2e` | Browser tests (Playwright, Chromium, `e2e/*.spec.ts`); builds and serves the app on port 3100. First run: `npx playwright install chromium` |

CI (`.github/workflows/ci.yml`) runs typecheck, lint, unit and browser tests on every PR and push to `main`.

- Site-wide settings (app name, subtitle; later cache times etc.) live in `lib/site-config.ts`.
- Colour tokens are defined once in `app/globals.css` (`background`, `foreground`, `muted`, `accent`, `border`; light set in `@theme`, dark set under `[data-theme="dark"]`). Use them as `bg-background`, `text-accent`, etc.
- The resolved theme is `data-theme="light" | "dark"` on `<html>`, set before first paint by `themeScript` in `lib/theme.ts` (stored choice, else the device setting). Tailwind's `dark:` variant follows it.
