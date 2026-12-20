# RiyadhParks: project handoff

Use [the RiyadhParks repository on branch `main`](https://github.com/moustafamagdi/RiyadhParks/tree/main) as the starting point for another Codex or ChatGPT Work conversation. Select the repository and `main`, then read this file and the root README. Start code changes from the current `origin/main`, not from an old feature branch, build artifact, or local prototype.

## Where to work

| Area | Source of truth and deployment |
| --- | --- |
| Visitor site and bilingual park detail pages | `site/`, `scripts/`, `locales/`; Cloudflare Pages builds `dist/` from `main`. |
| API and owner dashboard | `worker/` and `admin/`; deployed together to the existing `riyadhparks-community` Worker. The dashboard is behind Cloudflare Access. |
| Live park edits and member data | The existing production D1 database. Do not copy live records into GitHub. The static catalogue is `admin/parks-base.json`; approved overlays are separate from base data and from the latest Pages snapshot. |
| Android | `android/` and `android-tools/`; Play package `com.riyadhparks.app` is a Trusted Web Activity pointing at the live site. A website-only update does not require a Play build. |
| Validation | `tests/` and `.github/workflows/ci.yml`. GitHub validation does not deploy the Worker or apply D1 migrations. |

## Verified release baseline (20 December 2026)

- App source commit [`4cbc6e4`](https://github.com/moustafamagdi/RiyadhParks/commit/4cbc6e428fee5654fbcc34c4d71565e87fe4b4b6) passed [main CI](https://github.com/moustafamagdi/RiyadhParks/actions/runs/50536889055). Recent updates include reviewed outing location and late-GPS protection; Arabic/English park aliases and moderated name corrections; compact Explore with clear search and filter reset; map/details/favorites links; consistent facility facts and favorite labels; and six optional visit questions with a Riyadh-calendar-day limit and one-time rewards.
- The production Worker version tagged `rp-4cbc6e4` was verified at 100% traffic. `0010_expand_visit_questions.sql` is already applied on production, using the release migration ledger `riyadhparks_release_migrations`. All nine previously recorded visit answers survived. The public read endpoint returned six questions and a daily period, and the official site answered HTTP 200. No test submission was sent to production.
- Visitor submissions, member sign-in, and Google sign-in were enabled and preserved. Treat the production values as deliberate. The tracked `wrangler.example.toml` is a **new-environment template**; never deploy it over production or treat its disabled flags as the current live values.

## Local development

Use Node.js 24 and Chrome/Chromium. These commands only use local or fixture data:

```sh
npm ci
npm ci --prefix tests
npm run demo
# Set CHROME to your local Chrome/Chromium executable, then:
npm test
npm run worker:check
```

Visitor: `http://127.0.0.1:8787/`. Demo owner: `http://127.0.0.1:8787/local-owner`. The demo uses simulated identity and local data; don't send real visitor data to it.

## Production release safeguards

- Start with the exact tested commit. Confirm existing account, active Worker version, D1 binding, static asset settings, and intake/sign-in flags. Use the existing authenticated Cloudflare account; keep credentials, production Wrangler configuration, and private data out of Git.
- Inspect the live schema and migration ledgers before applying **only** genuinely pending SQL. The production database already exists: do not run the bootstrap schema or blindly replay all migrations. Take a D1 Time Travel bookmark before changing the schema. A Worker rollback does not roll back D1.
- Upload Worker and owner assets as a version; compare the new version's bindings and non-secret values against the live ones before activating it. Do not change custom routes, secrets, schedules, or enabled features as a side effect of a release. Verify the active version and public read paths after switching traffic. Verify Pages separately if the site changed.

## Git history

`main` is the canonical branch. Its content includes the recent feature and test fixes; matching historical snapshots were checked before their histories were reconnected. The old `riyadhparks-editor-only` standalone site is retained as historical reference, not as a second codebase to deploy. Old feature branches may still exist for reference; their presence does not mean their work is pending.
