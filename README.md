# Budget — plan, track, profit

A personal budgeting app inspired by a Numbers spreadsheet workflow. Plan your month upfront, then watch a real-time **forecast vs actual** running balance to know if you're on track.

Built with **React 19 + TypeScript + Vite + Tailwind + TanStack Query + Zustand + Recharts + Framer Motion**, backed by **Supabase** (auth + Postgres with RLS). Free to host on GitHub Pages.

## Features

- **Dashboard** — KPI cards (current balance, on-track / behind, projected end-of-month, profit), forecast vs actual area chart, pending recurring entries, next 7 days
- **Ledger** — month view that mirrors a spreadsheet: day · running balance · entries · income · spending. Inline edit, confirm planned → actual, generate recurring instances
- **Recurring rules** — monthly / weekly / yearly / custom-N-days; pause / resume
- **Categories** — colored, typed (income / expense)
- **Settings** — currency, theme, per-month opening balance, seed sample data
- **Command palette** (⌘K) and **quick-add** (N) for keyboard-first flow
- **Mobile-friendly** with bottom nav + FAB; dark mode by default

## Stack

- Vite + React 19 + TS, Tailwind 3 with CSS-variable theming
- TanStack Query (server state) · Zustand (client state)
- Recharts · Framer Motion · cmdk · Radix primitives · lucide-react
- Supabase JS v2 (email magic-link or password auth)
- HashRouter for GitHub Pages SPA compatibility

## Getting started

```bash
cp .env.example .env.local      # already populated locally
npm install --legacy-peer-deps
npm run dev
```

Sign in via magic link or password, then visit **Settings → Seed sample data** to import the April 2026 ledger from your Numbers sheet.

## Deploying to GitHub Pages

1. Push to a GitHub repository.
2. **Settings → Pages → Source = GitHub Actions**.
3. **Settings → Secrets and variables → Actions**, add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Push to `main` — `.github/workflows/deploy.yml` does the rest.

The Vite `base` path is set to `/<repo-name>/` by the workflow. A `404.html` fallback is generated so HashRouter behaves on Pages.

## Database

Schema lives in the Supabase migration `init_budgeting_schema`. Tables:

- `categories` — id, name, color, kind, sort_order
- `recurring_rules` — frequency, day_of_month / day_of_week / month_of_year / interval_days, amount …
- `transactions` — occurred_on, amount (signed), description, planned, confirmed_at, recurring_rule_id
- `monthly_openings` — month, opening_balance (anchors the running balance)
- `settings` — currency, locale, theme

All tables have **Row Level Security** with `user_id = auth.uid()`. A trigger creates a `settings` row on signup.

## Second app: «Мой ебальник» (`/moj-ebalnik/`)

A separate skin-care tracker that shares this repo, the Supabase project and the deploy, but is its own product: its own HTML, look, PWA manifest, icons and service worker.

| | Budget | Skin app |
|---|---|---|
| URL | `/<repo>/` | `/<repo>/moj-ebalnik/` |
| Code | `src/` (minus `src/skin`) | `src/skin/`, HTML in `moj-ebalnik/` |
| Vite / Tailwind | `vite.config.ts`, `tailwind.config.js` | `vite.skin.config.ts`, `tailwind.skin.config.js` |
| Tables | everything else | `skin_*` (`supabase/migrations/20261129_skin_*.sql`, apply in name order) |

- `npm run dev:skin` — dev server on http://localhost:5174
- `npm run build` builds both: budget into `dist/`, then the skin app into `dist/moj-ebalnik/`.
- The name, URL folder and colours live in `src/skin/brand.ts` (plus `<title>` in `moj-ebalnik/index.html`).
- The budget service worker skips `/moj-ebalnik/` (`navigateFallbackDenylist` in `vite.config.ts`), so each app answers its own navigations.
- Everything the user tracks is configurable (tab «Уход»): routines with their own schedule and per-step schedules (`every N days`, weekdays), and trackers of five kinds — yes/no, number, scale 1–5, choice, «last time». They are rows in `skin_trackers` (`kind` + jsonb `config`, parsed in `src/skin/lib/trackers.ts`); each day's value is one row in `skin_tracker_events`. Ready-made templates live in `src/skin/lib/templates.ts`.
- `skin_day_logs.morning_done / evening_done / irritation` and `skin_routine_steps` are v1 leftovers, no longer used.
- Sign-in is the same Supabase account. For magic links to land back in the skin app, add `https://<user>.github.io/<repo>/moj-ebalnik/` to Supabase → Auth → URL Configuration → Redirect URLs.

## Keyboard shortcuts

- `⌘K` / `Ctrl+K` — command palette
- `N` — quick-add transaction
- `⌘⏎` inside the add dialog — save

## What this gives you over Numbers

- **Forecast vs actual** on one chart — drift visible at a glance
- **Confirm-on-spend** — entries start planned, tick them off when they actually happen
- **Recurring rules** auto-fill the month
- **Multi-month** — opening balance carries over via `monthly_openings`
- **Search & jump** via the command palette
