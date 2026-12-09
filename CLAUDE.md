# OK Corral Website — Handoff Doc

**Last updated:** December 9, 2026
**Owner:** Brady Olsen (25% co-owner, SIX SHOT LLC)
**Live site:** https://www.okcorralsaloon.com
**Repo:** https://github.com/Vitruvion/ok-corral-site
**Project root:** `C:\Projects\ok-corral-site`

> There is deliberately no "latest deployed commit" line. It was wrong for
> months, and a wrong line is worse than no line — `git log -1` is always
> right. `main` auto-deploys to Vercel, so HEAD on `main` *is* production.

---

## RULE: NO OVERNIGHT STAYS -- INSURANCE

**Per our insurance provider, the website must never state or imply that
overnight stays, RV / van / camper parking, or camping are allowed.** Not in
copy, nav, metadata, JSON-LD, alt text, emails, legal pages or anywhere else.
Do not add such content back, in any wording, and never link to an
overnight-stay or RV-parking platform. A whole section of this kind was
removed in November 2026 for exactly this reason. If a request would add one,
stop and ask Brady first.

Ordinary visitor parking ("Free parking out back" in Visit and the order
emails) is fine. Anything about staying, sleeping or spending the night is not.

---

## WORKFLOW: AUTO-PUSH AFTER EVERY COMMIT

After making any commit, immediately run `git push origin main` without asking for confirmation. Brady prefers continuous deployment over per-commit review. **This applies to cloud sessions exactly as it does on Brady's PC** -- see **WORKFLOW: CLOUD SESSIONS**.

**Exceptions:**

1. **Not on `main`.** If the commit is to a branch other than `main` (e.g., a feature branch for review), do NOT auto-push — wait for instruction. (A cloud session's clone starts on a `claude/...` branch. That is the harness, not a request for review: commit to `main` and push `main`.)
2. **Controversial or destructive.** If the commit deletes large amounts of code, rewrites git history, or would require a force push, STOP and ask before pushing.
3. **Failed verification.** If the commit fails verification (visual check, test, build), roll it back locally rather than pushing broken code.
4. **A migration that needs Brady.** If the code depends on a migration that has not been applied -- because it is non-additive, or because the session cannot apply it -- push to a branch instead and stop. `main` must never be ahead of the database. See **Migrations**.

For normal feature work, bug fixes, content updates, brand assets, and data changes: commit + push in one motion. After pushing, remind Brady of any manual deploy steps (e.g., running `supabase/seed.sql` in the Supabase SQL Editor, refreshing an Instagram token, re-running `npm run export-poster`).

---

## WORKFLOW: NEVER MUTATE PRODUCTION DATA WHILE TESTING

There is one Supabase database and it is production. Nothing done to *verify*
work may change data Brady created. These three rules exist because each was
broken, with a real consequence:

### 1. No side-effectful probes. Ask instead.

Never call a function to find out whether it exists, and never infer whether a
migration has been applied. Without `SUPABASE_DB_URL`, Brady applies migrations
by hand the moment he is given them, and his database state is not observable
from here -- ask. With a working `SUPABASE_DB_URL`, read the schema directly with
a read-only query (`information_schema`, `pg_proc`, `pg_indexes`) -- that is
observation, not inference. See **Migrations**.

- **What went wrong:** probing for migration 0015 by invoking
  `set_featured_event(null)` and reading the error. That function's entire
  purpose is to clear the featured flag. Detecting applied state is not worth a
  write.
- **Instead:** ask, or say the applied state can't be determined. If a probe is
  genuinely unavoidable it must be provably inert — e.g. re-featuring the row
  that is already featured, which is a no-op by construction.

### 2. Scope every test selector to rows the test created.

Never `.first()` on a list that also contains real rows, in Playwright or in a
query.

- **What went wrong:** `page.locator('button', { hasText: /^Restore$/ }).first()`
  clicked Brady's "The ducks" instead of the scratch row, because it sorted
  ahead of the 2099-dated test data. It silently un-hid an event he had
  deliberately hidden.
- **Instead:** filter to the row by name or id first, then act inside it:
  `page.locator('section').filter({ hasText: 'ZZ Test' }).locator('button', ...)`.
- **Better still:** use PGlite or the in-memory PostgREST fake unless the test
  specifically needs production. Most don't.

### 3. Verify cleanup with an independent read, and paste its output.

A `console.log` inside the script that performed the mutation is **not**
verification. It can run before the write commits, report what the code
intended rather than what landed, or sit downstream of an error that was never
checked.

- **What went wrong:** twice reported "featured restored to Dustin Dale
  Gaspard" when a scratch row still held the flag. Brady found it by querying
  directly and fixed it by hand, both times. In Brady's words: *"I restored it"
  is not evidence.*
- **Instead:** check the `error` field on every mutation, then run a SEPARATE
  query afterwards and paste its result — zero rows for anything created, and
  any flag that was moved (`featured`, `active`) shown back where it started.
- If the read disagrees with what was expected, say so plainly rather than
  describing the intent.

---

## WORKFLOW: CLOUD SESSIONS

A session started at claude.ai/code -- including from the phone -- runs in a
fresh Ubuntu VM holding a clone of this repo. `CLAUDE_CODE_REMOTE=true` means
you are in one. Three things differ from Brady's PC.

### 1. Push `main`, same as on the PC

Cloud sessions commit to `main` and push `main`, under the same auto-push rule
and the same exceptions as a local session. The harness checks the clone out on
a `claude/...` branch; move the work onto `main` and push that. `main`
auto-deploys to production, so the build and the verification happen **before**
the push, not after.

The one cloud-specific exception: code that depends on a migration the session
did not apply (non-additive, or no working `SUPABASE_DB_URL`) goes to a branch
and waits -- see **Migrations**. Vercel builds a preview of each pushed branch,
using its own copy of the env vars, so that branch still gets a preview URL.

You can `next start` inside the VM and drive it with Playwright for your own
measurements -- only nobody else can open that localhost. (If previews sit
behind Vercel's login, Brady can open them and the session can't.)

### 2. One-time environment setup -- Brady's, at claude.ai/code

These live in the cloud environment's settings (environment selector, then the
settings icon on its row), not in the repo. A session cannot change them and
must not assume they are done. If one is missing, say which and stop.

- **Network access -> Custom**, with *Also include default list* ticked, plus:
  - `*.supabase.co` -- **required.** `npm run build` prerenders pages from
    Supabase and fails without it: *drinks unavailable: Supabase is not
    configured*. The default list does not include it.
  - `cdn.playwright.dev` and `playwright.download.prss.microsoft.com` --
    Playwright's browser downloads.
  - `*.vercel.app` -- to open preview deploys from the session.
  - `*.pooler.supabase.com` -- for `SUPABASE_DB_URL` below.
- **Environment variables** -- these two, copied from `.env.local`:
  `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. That is
  enough for `npm run build` to pass (verified October 18, 2026).
  Every command the session runs can read these, so leave Stripe, Resend, Apple
  and `TICKET_SIGNING_SECRET` out unless a task needs one -- and never a live
  Stripe key. The full list is under **Env vars**.
  - **`SUPABASE_SERVICE_ROLE_KEY` is intentionally not in the cloud
    environment.** It is full write access to the production database, and
    cloud sessions do not need it to build or verify public pages. Do not ask
    for it to be added. Without it, `getServiceSupabase()` returns `null`, so in
    a VM build the homepage Instagram strip shows its fallback CTA and admin
    routes cannot read or write. That is expected, not a bug. Vercel previews
    use Vercel's own env vars and are unaffected.
  - **`SUPABASE_DB_URL`** -- optional. The Supabase **session-pooler** connection
    string (Supabase dashboard -> Connect -> Session pooler, port 5432). With it
    set and reachable, the session applies additive migrations itself under the
    rules in **Migrations**. It needs `*.pooler.supabase.com` in the allowed
    domains.
    **It is stronger than the service-role key: it is the database owner.** It
    can drop tables, rewrite RLS and read every row. The production-data rules
    apply to it with full force -- no test data in production, no probes with
    side effects, and verification runs on PGlite or the in-memory fake, never
    on production. Against production it is used for exactly two things:
    read-only schema queries, and applying a committed migration file.
    Open read-only connections with
    `PGOPTIONS='-c default_transaction_read_only=on' psql "$SUPABASE_DB_URL"`.
    (October 18, 2026: the variable was set, but a connection to
    `aws-1-us-west-2.pooler.supabase.com:5432` timed out from the VM, so the
    session fell back to handing migrations over. Check that the domain is
    allowed before assuming the variable works.)
- **Setup script -- empty on purpose.** Setup scripts run from `/home/user`,
  not the repo directory, so `npm install` there fails with ENOENT. If a task
  needs Playwright's browser, install it from inside the session as well.

At the start of each session, run `npm install` yourself, inside the repo.

### 3. What still happens outside the session

Brady does these in a browser. A session can only hand them over:

- **Migrations, when the session can't apply them** -- no working
  `SUPABASE_DB_URL`, or anything non-additive. Pasted into the Supabase SQL
  Editor. See **Migrations**.
- **Vercel environment variables** -- the Vercel dashboard.
- **The cloud environment settings** in section 2.
- **Print-quality poster exports.** `npm run export-poster` reads originals from
  `../ok-corral-original-assets/`, which exists only on Brady's PC. In the VM it
  warns and falls back to the web-sized photo -- don't commit those exports.

The production-data rules apply unchanged: a cloud session has no service-role
key, but the anon key still reaches the same production database, and
`SUPABASE_DB_URL`, when set, reaches all of it. See
**WORKFLOW: NEVER MUTATE PRODUCTION DATA WHILE TESTING**.

---

## Routes

**Public**

| Route | What it is |
|---|---|
| `/` | The site. Hero, events, drinks, gallery, Instagram strip. ISR, `revalidate = 60`. |
| `/card` | Corral Rewards — Apple Wallet pass landing + enrollment. **Parked:** unlinked and noindexed until Square Loyalty lands (§3). |
| `/tickets/success` | Where Stripe returns a ticket buyer. Shows no codes; those go by email. |
| `/menu-board` | The TV behind the bar. Fixed 3-column board -- Cocktail of the Month, Shots & Bombs + QR, Cigars (§12) -- self-refreshing every 5 min. Rotates through Shows and Every Week screens when those are posted and switched on (§12). No chrome, no login. |
| `/poster/dustin-gaspard` + `/instagram` | Print and 4:5 social poster for one show. |
| `/privacy` + `/terms` | Privacy Policy and Terms of Service (§16). Not age-gated -- Stripe's reviewers must be able to read them. |

**Admin** — all behind the `corral_admin` cookie via `src/middleware.ts`. One
shared passcode, 30-day cookie, no per-user accounts. Every route re-checks the
cookie itself rather than trusting middleware.

| Route | What it is |
|---|---|
| `/admin/login` | The only ungated admin route. |
| `/admin` | Dashboard: next show, the four editors, and the TV board's screen switches (§15). |
| `/admin/menu` | Drinks editor. Phone-first, per-row saves. TV board status + "Preview TV board" + the screen switches at the top (§15). |
| `/admin/menu/preview` | The TV board from live data, uncached, no 5-minute reload and no rotation -- the same `BoardScreen` as `/menu-board`; the editor steps through its screens (§12, §15). |
| `/admin/events` | Events editor: create/edit/delete shows, ticket sales, poster upload, and the weekly specials ("Every week"). |
| `/admin/tickets` | Sales + will-call sheet. Revenue split by payment method, never summed. |
| `/admin/door` | The door scanner. Installable PWA, works offline. |

**API** — `/api/checkout` (merch + gift cards), `/api/tickets/checkout`,
`/api/tickets/availability`, `/api/stripe/webhook` (merch AND tickets, branched
on `metadata.kind`), `/api/order-summary`, `/api/card/pass`,
`/api/booking-notify`, `/api/cron/refresh-instagram-token`, and under
`/api/admin/`: `drinks`, `cocktail`, `tv-rotation`, `events`, `events/sales`, `events/poster`, `recurring`,
`door/manifest`, `door/scan`, `door/sale`, `login`, `logout`.

---

## Source of truth — read before editing seed.sql

**Drinks and events are authoritative in Supabase.** They are edited at
`/admin/menu` and `/admin/events`, so re-running `supabase/seed.sql` used to
silently throw away every price, date and description the owners had entered.

**So are recurring events** (the weekly specials), edited at `/admin/events`.

All three blocks are wrapped in `if not exists (select 1 from <table>)`, so on
any seeded database they are a **no-op**. They exist only to bootstrap a
completely empty database. To deliberately reset, empty the table first.

Anything else in seed.sql (merch, settings) is still authoritative in the file.
The exceptions are the `cocktail_of_month` and `tv_rotation` rows in
`site_settings` (§12): written only by `/admin/menu` and `/admin`, and
seed.sql must never insert them -- seed.sql upserts only its own keys
(`hours`, `contact`), so it leaves those rows alone.

**Eventbrite is retired.** Nothing reads `events.eventbrite_url` and nothing
renders from it. The column and its values are kept as a record of past shows —
do not drop it, and do not add a UI that writes to it. A show either sells
tickets directly (`tickets_on_sale` + `ticket_price`) or shows the
"Free Admission" badge. There is deliberately no third path.

---

## Migrations

Two paths, chosen by one question: **is `SUPABASE_DB_URL` set, and does a
read-only connection with it succeed?**

**No -- Brady applies them.** He pastes the file into the Supabase SQL Editor,
immediately, the moment he is handed it. **Never infer whether one has been
applied — ask.** Give him the file path, push the code that depends on it to a
branch (not `main`), and wait.

**Yes -- the session applies them itself**, under these rules and no others:

- **Only committed migration files.** Apply only a file that exists in
  `supabase/migrations/` and is committed in this change. Never run ad-hoc SQL
  against production -- not a quick fix, not a one-line UPDATE.
- **Additive only, automatically:** `CREATE TABLE`, `ADD COLUMN`,
  `CREATE INDEX`, new functions, new policies, and seeding rows into an
  **empty** table.
- **Anything else, STOP and do not run it:** `DROP`, `DELETE`, `TRUNCATE`,
  `ALTER COLUMN ... TYPE`, `RENAME`, any `UPDATE` of existing rows, any data
  backfill. Push the code to a branch, give Brady the file path, and wait.
- **Read the schema first** with a read-only query to see whether it is
  already applied. Reading the schema directly replaces "never infer applied
  state" -- that rule still holds whenever `SUPABASE_DB_URL` is not set.
- **Idempotent** (`IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION`, a new policy
  wrapped in `if not exists (select 1 from pg_policies where ...)`), so a
  re-run is a no-op. Not `DROP POLICY IF EXISTS` + `CREATE POLICY`: that is a
  DROP, and DROP is on the stop list.
- **Database first.** Apply the migration BEFORE pushing code that depends on
  it, so the live site is never ahead of the database.
- **Verify with a separate read-only query** after applying, and paste its
  result.

`0001_init` · `0002_events_eventbrite_url` · `0003_orders_and_gift_cards` ·
`0004_events_featured_and_related` · `0005_events_youtube_url` ·
`0006_events_signup_url` · `0007_merch_orders_fulfillment` ·
`0008_recurring_events_poster` · `0009_drinks_editor` · `0010_drinks_cigars` ·
`0011_cigars_price_order` · `0012_ticketing` · `0013_tickets_seq` ·
`0014_door_sales` · `0015_events_editor` · `0016_booking_reason` ·
`0017_admin_delete_event` (the permanent-delete function, §15)

Run every new migration through `python scripts/ascii-seed.py <file>` before
handing it over — the Supabase SQL editor has mojibake'd UTF-8 in the past, so
migration and seed files are kept pure 7-bit ASCII.

---

## Images — originals, resizing, and the backup folder

**`../ok-corral-original-assets/`** — a sibling of the repo root, outside the
repo and outside git. It holds:

- `assets/` — a byte-for-byte copy of `public/assets/` taken *before* the
  September 2026 resize: 37 files, 270 MB, including the 5 gallery photos since
  deleted as unused. The rest of `/public` (icons, `manifest.json`,
  `poster-exports/`) was never resized, so the repo copy is the original.
- `screenshots/` — the 47 verification screenshots once committed at the repo root.

**Nothing backs this folder up.** Today git history still holds the same files
(`git show ce2a8f6:public/assets/gallery/patio-cigars.jpg > patio-cigars.jpg`),
so it is the convenient copy, not yet the only one. If history is ever rewritten
to shrink `.git`, it becomes the **only** copy of every full-resolution photo —
back it up before doing that.

**`scripts/resize-assets.mjs`** — shrinks photos to the size they are displayed
at, **in place**: same path, same name, same extension, so every URL in code and
every image path in Supabase stays valid. It never converts formats.

- Long-edge targets: gallery **2400px**, hero (`storefront.jpg`) **2560px**,
  posters and art **1600px**. Never upscales.
- JPEG: mozjpeg, quality 82. PNG: lossless, compression level 9. EXIF
  orientation is applied to the pixels, ICC profiles are converted to sRGB, then
  all metadata is stripped.
- Works from an explicit list (`TARGETS`), not a folder scan. The two PNG event
  posters are deliberately held back (`HELD`).
- Safe to re-run: a file already within its target is skipped, never
  recompressed. `--from ../ok-corral-original-assets` re-derives every file from
  its original; `--dry-run` measures without writing.
- **Adding a large image to `/public`:** copy the original into the backup folder
  at the same path, add it to `TARGETS`, then run the script. `/public` ships in
  every Vercel deployment — it was 274 MB of camera originals, and is 20 MB now.

Root-level PNGs are gitignored (`/*.png`, repo root only), so screenshots cannot
be committed again.

**Known broken image paths, not caused by the resize:** the 5 `merch` rows (also in `data.ts` and `seed.sql`) point at `sticker-{coaster,hucklebeer,sign}.png` and `tee-{black,white}-back.png`, which do not exist and will show as broken images the day `SHOW_MERCH` is flipped to `true`; the inactive `cigar-night-2026-06-01` event row points at the deleted `cigar-night.png`.

---

## Stack

- **Frontend:** Next.js 14.2.x App Router, TypeScript, CSS Modules
- **Database:** Supabase (project ref `oqfjlsmsthcuamkncpfb`)
- **Hosting:** Vercel (auto-deploy from `main` branch)
- **Payments:** Stripe (test mode — gift cards + merch checkout wired; live mode pending bank account)
- **Email:** Resend (transactional + booking notifications)
- **Wallet:** `passkit-generator` (lazy-loaded) signing real Apple Wallet `.pkpass` files
- **Brand fonts (poster routes only):** Rye, IM Fell English, IM Fell English SC, Special Elite via `next/font/google`. Page-scoped — not loaded on home/card/wallet
- **Headless browser export:** Playwright (devDep) + tsx for `npm run export-poster`
- **Dev environment:** Windows PC, VS Code, PowerShell 5.1 (note: no `-SkipHttpErrorCheck` flag available)
- **Dev server:** ports 3000-3010 often occupied by leftover dev processes; pick a high port like `PORT=3050 npm run dev` if `next dev`'s auto-bumping fails

---

## Apple Developer

- Team ID: `552ZY96UV6`
- Pass Type ID: `pass.com.okcorralsaloon.rewards`
- OpenSSL installed at `C:\Program Files\OpenSSL-Win64\bin\` (manually added to user PATH)
- Cert working folder: `C:\Projects\ok-corral-site\wallet-certs\` (gitignored)

## Meta / Instagram

- Meta App: "OK Corral Website", App ID `2021132278482045`
- App is **Unpublished / Development mode** (works fine for our read-only use case)
- App Secret: stored in user's password manager (first 4 `01ed`, last 4 `52ba`)
- Instagram account: `@okcorralsaloon`, IG Business Account ID: `17841403015684418`
- FB Page: `https://www.facebook.com/profile.php?id=61575694323377` (Brady is Admin)
- TikTok: `@okcorralsaloon`
- IG account is registered as Instagram Tester on the Meta app

---

## Active features and their wiring

### 1. Site polish (deployed)

- Tagline: "NorCal's favorite western bar."
- Established year: 1954 (Hero.tsx and `BRAND.since` in `src/lib/data.ts`)
- Hero: parallax storefront photo + dust particles + animated wordmark + NEXT UP badge + tagline + What's On button
- Marquee: weekly items come from `recurring_events` (active, Monday-first -- the same array as "Every Week", passed down from `ClientShell`), followed by the fixed `MARQUEE_ITEMS` in `data.ts` (the hours line). rAF-driven scroll (50 px/s), drag-to-pan with smooth resume, mobile 16px font + 40px gap below 760px. The loop length is measured (first item to first item of the next copy) and the track renders as many copies as it takes to cover the screen, so a short list never shows an empty stretch. **`@keyframes marqueeScroll` MUST live inside `Marquee.module.css`** (don't move back to globals — CSS Modules can't resolve external keyframe references; same trap re-hit on card.module.css, see Card section)
- Gallery (16 items): photos render in a 12-col masonry grid with per-item `cols`/`rows` spans from `GALLERY` in `src/lib/data.ts`. No captions (removed); each tile keeps its hover zoom glyph and click-to-lightbox behavior.
- Social links (Topbar, MobileMenu, Footer): IG + Facebook + TikTok wired via `SocialIcons` component
- **`NAV_LINKS` in `data.ts` is the only list of nav items.** The top bar, the mobile drawer, the footer's Explore column and the dot rail (`ProgressRail`) all render it -- never type a copy. Order = page order: Events, Bar, (Merch), Gallery, Bookings, Visit. An item's optional `drawerNote` is a second line under its label in the drawer only (none uses it today); it sits in the row's bottom padding, so the row keeps the same height and centred arrow as the rest. Drawer labels keep >= 16px before their arrow and wrap rather than touch
- **Nav-jump clearance** is `scroll-margin-top` on `.section[id]` in `globals.css`: `max(0, --topbar-h + --nav-gap - --section-pad)`. `Topbar.tsx` keeps `--topbar-h` equal to the bar's real bottom edge (ResizeObserver), `--nav-gap` is 20px, `--section-pad` is the section's own top padding (120px, 72px at <=760). Phones: label ~20px below the bar (the 72px padding alone left it 6px under). Desktop: the padding already clears it, so the margin is 0 and labels sit ~50px below. Never hard-code a bar height or a per-section offset; a new nav target only needs `className="section"` and an id
- **Direct `#hash` links** (a shared `/#visit`) are scrolled by the browser before any script runs, so `--topbar-h` also has a stylesheet default on `:root` per Topbar breakpoint -- the bar's page-top heights, measured: 70px (>1100), 66px (801-1100), 78px (<=800). Re-measure them if the bar's breakpoints or padding change. Smooth scrolling is **not** in the stylesheet: `html.smooth-scroll` is added by `src/components/ScrollSetup.tsx` (root layout) once the page has landed -- a smooth first-load hash jump flew towards a position the web fonts then moved, and stopped 80-150px short. On a hash load ScrollSetup also re-scrolls **once** to the target when `document.fonts.status` is `loaded` (not `fonts.ready`: in WebKit that only settles at window load), unless the visitor has already wheeled/swiped/pressed a key. Measured: label 19.6-21.5px under the bar on phones, ~50px desktop, both engines, nothing moving when images arrive
- Top bar widths (measured November 2026): hamburger at <= 800px (below that the full nav runs into the logo); 801-1100 nav only (hours badge and socials hidden); 1101-1220 the `@okcorralsaloon` text pill swaps for an Instagram icon button styled as Facebook/TikTok; above 1220 everything. Narrowest point is 29.5px free each side at 1101. With the text pill the bar breaks up to 1150 and has 12px a side only from 1175 -- 1220 keeps iPad Air (1180) and iPad Pro 11" (1194) landscape comfortable. Adding a nav item means re-measuring this whole range, not just 1280/1440
- Section labels ("◆ 01 · What's On") are numbered by a CSS counter, not typed: wrap the label text in `<span className="section-num">` and the number is its render position (`.section-num::before` in `globals.css`, reset on `body`). A section hidden by `SHOW_MERCH` / `SHOW_GIFT_CARDS` is never rendered, so it never counts and never leaves a gap. Never type a number into a label. Today: 01 What's On · 02 The Pour · (General Store) · The Room · Groups · Come Find Us -- 05 or 06 total depending on merch
- JSON-LD (`layout.tsx`) `sameAs` is built from `BRAND.instagramUrl` / `facebookUrl` / `tiktokUrl` -- the same constants the footer links -- so a profile URL is changed in exactly one place
- AgeGate: bare `position: fixed; inset: 0; display: grid; place-items: center` after 4 centering iterations — don't refactor this layout
- Mobile menu drawer (`MobileMenu.tsx`): `100dvh` tall (iOS `100vh` includes the strip behind Safari's toolbar, which is where the FOLLOW buttons used to vanish); the header with the X stays put and only `.scroll` below it scrolls, with `overscroll-behavior: contain`. The page behind is pinned with `body { position: fixed; top: -scrollY }` -- `overflow: hidden` does not stop iOS scrolling -- and put back exactly on close. A nav link releases that lock **synchronously in its click handler**, so the browser's own anchor jump runs on an unlocked page; keep it that way or nav links stop landing. Bottom padding is `40px + env(safe-area-inset-bottom)`, but the site has no `viewport-fit=cover`, so on an iPhone the env() part is 0 today.
- Map: dark filter `filter: brightness(0.7) contrast(1.1) saturate(0.8)` on the iframe (Google embed doesn't accept style params)

### 2. Favicon + PWA manifest (deployed)

Hand-drawn OK monogram on solid black, generated from page 9 of `brand/OK_Corral_Logos_for_dark.pdf` via Sharp+pdfjs-dist pipeline (commit `51c9184`). Stroke imperfections preserved at every size — intentional brand voice.

**Files in `/public/`:**
- `favicon.ico` — multi-res ICO (16/32/48), browser tab
- `icon.png` — 512×512, Next.js App Router default
- `apple-icon.png` — 180×180, iOS home screen
- `icon-192.png` + `icon-512.png` — PWA/Android install
- `manifest.json` — name "The OK Corral", short_name "OK Corral", theme/background `#0b0908`

**Wiring:** `src/app/layout.tsx` declares `icons:` + `manifest:` in the Next.js `Metadata` export so the right `<link>` tags get auto-emitted.

### 3. Apple Wallet — Corral Rewards (deployed, Phase 1 + 4A polish)

Working `/card` page generates signed `.pkpass` files. Brady's iPhone test confirmed end-to-end pass install + display.

**PARKED (November 2026) until the Square Loyalty work (Phase 2) lands.**
Points aren't tracked and passes never update, so `/card` is deliberately
**unlinked** (nothing on the site points to it) and **noindexed**
(`robots: { index: false, follow: false }` in `src/app/card/page.tsx`). The
route still works -- passes already in Wallets and saved links must keep
resolving, so do not delete or redirect it. Its copy says only what
happens today: a Wallet pass with your name, Newcomer, 0 points and a share
QR, which doesn't change after it's added. **When Square Loyalty lands:**
restore the links and indexing, rewrite the copy for what then works, and
update `/privacy` in the same change (§16), and rewrite the pass's back
fields in `pass-builder.ts` -- "How It Works" (now: name + share QR, points
not tracked, the pass won't change) and the "Next: <tier> -- N points away"
line. Passes already in Wallets keep the text they were made with (no push
updates until Phase 3). Still listed and not deliverable while parked: the
tier rewards in `tiers.ts` (birthday shot, koozie, hat, tee).

**5-tier ladder:** Newcomer (0) → Regular (500) → Local (1500) → Familiar Face (3500) → One of Ours (7500)

**`/card` page sections (in order):**
1. **Hero** — parallax storefront + dust particles, copied verbatim from Hero.tsx z-layering
2. **Pass mockup** — interactive 5-tier preview chips with escalating-materials treatment per tier (paper → bronze → antique brass → burnished bronze → molten gold; "One of Ours" gets a breathing-glow animation). Click chip to swap tier, click card to flip front↔back.
3. **Ranks ladder** with `fade-up` reveal animation
4. **How It Works** — three-step copy: Sign Up / Add to Wallet / "Points: Not Yet" (says plainly that points aren't tracked and the pass stays as it is -- see PARKED above)
5. **Form** — framed enrollment card
6. **Sticky mobile CTA** — hides on form-in-view via IntersectionObserver

**QR purpose pivot (commit `13dda90`):** QR on the pass is a SHARE LINK, not a point-attribution code. Encodes `https://okcorralsaloon.com/card?ref=<serial>`. Points will be tracked by phone number via Square Loyalty in Phase 2 -- not yet (see PARKED above). Never write "pay with this card" anywhere: Wallet storeCards can't process payments, and that copy once sent customers to tap their phone at the register.

**Per-tier wallet pass colors** (`tiers.ts` `pass.*` blocks):
- Newcomer: bg `rgb(38, 30, 22)` (warm charcoal), fg `rgb(220, 205, 180)`, label `rgb(168, 148, 120)`
- Regular: bg `rgb(54, 38, 22)`, label `rgb(188, 156, 110)`
- Local: bg `rgb(64, 42, 22)`, label `rgb(208, 168, 108)`
- Familiar Face: bg `rgb(74, 44, 22)`, label `rgb(218, 174, 102)`
- One of Ours: bg `rgb(84, 38, 18)` (deep mahogany), label `rgb(232, 178, 96)` (ember gold)

Each tier is visibly distinct on the lock screen. **The `web.*` blocks are SEPARATE** — `web` drives the on-page mockup, `pass` drives the actual `.pkpass`. Don't conflate them.

**Pass back fields** (in order): share (QR explanation) → tier perk → next tier perk → all_tiers ladder → how_it_works → phone on file → address → questions → more_info URL.

**`logoText: "OK CORRAL"`** (not "THE OK CORRAL" — the longer string truncates on narrow lock-screen renders; logo image carries the brand identity).

**Pass mockup gotchas (preserve when editing):**
- **`filter` on a `preserve-3d` element flattens its 3D context.** This was the root cause of the mobile mirror-flip bug — the old `.card { filter: drop-shadow(...) }` killed `backface-visibility: hidden` on iOS Safari, making the front face show through mirrored when the card flipped. Removed in commit `89dc740`. Box-shadow on `.face` carries the visual lift instead.
- **`.face` needs an explicit non-zero `translateZ()` for backface to be hidden reliably.** `rotateY(0)` and `translateZ(0)` both simplify to a 2D identity matrix and iOS Safari then treats the element as not in 3D space. Use `translateZ(1px)` (or any non-zero value).
- **CSS Modules keyframes trap (re-hit on card.module.css):** `@keyframes fade-up` was defined globally but referenced inside the CSS module — the loader hashed the reference but not the keyframes block, so the animation never advanced and the ladder rungs stayed at opacity 0. Fix: local `@keyframes fade-up` block inside `card.module.css`. **Same lesson as the Marquee fix.**
- **QR share modal must be portaled to `document.body`** (`createPortal`) — `.heroPass` and `.scene` have transformed/animated ancestors that would become the containing block for a `position: fixed` modal otherwise.
- **`?debug=1` overlay (`src/components/CardDebugOverlay.tsx`):** renders a fixed top-overlay panel polling DOM state every 500ms. Used during the mobile-flip diagnostic. Gated by `?debug=1`, invisible in normal use, ships in prod harmlessly.

**Critical wallet-cert / signer knowledge (preserve when editing):**
- `pass-signer.ts` lazy-loads `passkit-generator` via `await import()` to fix Vercel build-trace ENOENT
- `passkit-generator` wipes `storeCard.*Fields` from `pass.json`; must populate via `pass.headerFields.push()` API plus `(pass as unknown as {type: string}).type = 'storeCard'` setter
- `authenticationToken` must be ≥16 chars: `(serialNumber + '-okcorral-rewards').slice(0, 64)`
- Apple Wallet key encryption MUST be PKCS#1 traditional format with DES-EDE3-CBC (NOT AES-256, NOT PKCS#8) — `node-forge` parser limitation. Command: `openssl rsa -in signerKey.pem -des3 -traditional -out signerKey.encrypted.pem -passout "pass:$passphrase"`
- Route handler returns `new Uint8Array(result.buffer)` — passing the Node `Buffer` directly trips NextResponse typing
- Route returns 503 with `{error, missing, help}` JSON when cert env vars are absent
- **CartProvider gotcha:** `Topbar` consumes `useCart()`, so any new route using `Topbar` must wrap its tree in `CartProvider`. `CardClient.tsx` is split into outer `CardClient` (wrapper) + inner `CardClientInner` (content).

**Files:**
- `src/lib/rewards/tiers.ts` — 5-tier source of truth, `pass` (Wallet schema rgb strings) + `web` (mockup hex + glow) color schemes
- `src/lib/rewards/pass-builder.ts` — emits pass.json overrides; storeCard style; logoText "OK CORRAL"; barcode is share URL
- `src/lib/rewards/pass-signer.ts` — lazy `await import('passkit-generator')`, env-var cert loading
- `src/app/api/card/pass/route.ts` (must keep `export const dynamic = 'force-dynamic'` + `runtime = 'nodejs'`)
- `src/app/card/page.tsx` + `CardClient.tsx` + `card.module.css`
- `src/components/PassMockup.tsx` + `PassMockup.module.css` — visual stand-in for `.pkpass`, themed via inline CSS custom properties from `TIERS.web.*`, includes share-QR modal
- `src/components/CardDebugOverlay.tsx` — diagnostic overlay gated by `?debug=1`
- Wallet pass images: `public/assets/wallet/icon.png/@2x/@3x/logo.png/@2x/@3x` (OK monogram)

### 4. Instagram live feed (deployed, self-refreshing)

Real posts from `@okcorralsaloon` render on the homepage in InstagramStrip. Token stored in Supabase `service_tokens` table, refreshed every ~20 days by a Vercel cron.

**Token storage:** Supabase table `service_tokens` (id text PK, access_token text, expires_at timestamptz, refreshed_at timestamptz, metadata jsonb). RLS enabled, NO public policies. Only service-role key can read/write.

**Current token state:** `id: 'instagram'`, `expires_at: 2026-07-16`, self-refreshing.

**Files:**
- `src/lib/supabase.ts` — `getSupabase()` (anon) + `getServiceSupabase()` (service-role)
- `src/lib/instagram.ts` — reads token from Supabase first, falls back to env (mostly for local dev)
- `src/lib/queries.ts` — `fetchAll()` calls `fetchInstagramPosts(6)` in parallel
- `src/components/InstagramStrip.tsx` — renders grid or `<FallbackCta />` if posts null
- `src/app/api/cron/refresh-instagram-token/route.ts` — Bearer auth via CRON_SECRET, hits `graph.instagram.com/refresh_access_token`
- `vercel.json` — cron schedule `0 12 1,21 * *` (1st + 21st of each month)

**Manual refresh:** Vercel Dashboard → Cron Jobs → "Run" next to `refresh-instagram-token`.

**If everything breaks:** Generate fresh long-lived token at Meta App → Instagram API → "API setup with Instagram login" → Generate token. Then `UPDATE service_tokens SET access_token=..., expires_at=now()+interval '60 days', refreshed_at=now() WHERE id='instagram';`

### 5. Events (deployed)

- `parseEventDate()` in `Events.tsx` parses ISO dates as **local time** to avoid the UTC-midnight TZ shift bug
- Featured event auto-expands via lazy `useState` initializer
- `linkify()` splits description text on `related_links.name` to auto-wrap inline `<a>` tags
- YouTube embed in expanded right column. Uses `padding-bottom: 45%` aspect trick (NOT `aspect-ratio` — iframe intrinsic 300×150 size breaks it)
- "Add to Calendar" → `downloadIcs(ev)` from `src/lib/ics.ts` (RFC 5545: CRLF, VTIMEZONE for America/Los_Angeles, line folding past 75 chars)
- "Share" → `shareOrCopy()` from `src/lib/share.ts`
- "Get Tickets" when `tickets_on_sale` is true, "Free Admission" badge otherwise. Eventbrite is gone — see **Source of truth** above
- **A show's ticket page is `/?show=<slug>`** (`showTicketUrl()` in `lib/tv-board.ts`; the TV's "Scan for tickets" QR). A mount-only effect in `Events.tsx` opens that row and scrolls it under the bar once fonts are loaded -- or, when the poster would push Get Tickets below the screen (phones), the ticket block itself. Nothing in the server HTML changes; an unknown or ended slug leaves the page alone
- Every event and weekly-special save revalidates `/` **and `/menu-board`** (the TV's Shows / Every Week screens)
- Past shows drop off the homepage by **venue calendar day** (America/Los_Angeles), not by UTC and not by the browser's clock. `filterUpcomingEvents` / `isEventUpcoming` / `venueTodayParts` in `src/lib/events.ts` are the only correct comparison — import them, never re-derive one
- All "Doors" references removed from public copy, but `doors` is still a real field: the ticket confirmation email and the door manifest both read it
- Only one event may be `featured` at a time, enforced by a partial unique index. Featuring is a **swap**, done atomically by `set_featured_event(uuid)` — not a toggle, and not two UPDATEs
- **Posters are sized on the server, before the page is sent.** `fetchAll()` runs every event and weekly special through `withPosterSizes()` (`src/lib/poster-size.ts`), which reads the image header -- a 64KB ranged request to Storage, or a file read for `/assets/...` -- with `image-size`, memoised per server instance (Storage URLs are immutable). Every poster renders through `src/components/PosterImage.tsx`: with a size, `width`/`height` go on the `<img>` and the box is computed from the ratio, capped by `--poster-max-w` / `--poster-max-h` set on an ancestor -- exact before load, never cropped, never letterboxed. Without one (lookup failed), a fixed-ratio frame with the image absolutely positioned inside, so it still cannot overflow or overlap. Used by the expanded event, the weekly flyer thumbnail, the lightbox and the admin preview -- do not size a poster any other way. No DB column: sizes are not stored.
- **Action buttons in the expanded event:** a ticketed show is one column -- the purchase group (`TicketPurchase`: stepper + Get Tickets, with its price and Terms lines directly under it) as the primary action, then Add to Calendar + Share together on the same left edge. On a phone Get Tickets takes its own full-width line under the stepper ("Get Tickets · $15 →" doesn't fit beside it, and a nowrap row widened the whole panel past the screen) and Calendar/Share share the row. A free show keeps its single row (badge, Calendar, Share), unchanged
- **No heading over nothing:** "◆ About the night" renders only when the description has text. The other blocks in the panel (related links, video, tags) have no headings and already render only with content. **No poster, no placeholder:** a show without a poster gets no grey box -- and with no related-artist cards either, no left column at all (`.expandSingle`, one column capped at 720px). The weekly flyer, the lightbox and the admin list already render only when there is a poster; the admin upload field always shows. (`PosterImage`'s grey fallback is different: it is for a poster that exists but fails to load)
- **The expanded panel is mounted on open and unmounted on close, with no height ever set on it.** Nothing measures it. Keep it that way: a panel locked to a measured height is how posters end up overflowing onto the text below.
- History of the poster box, so nobody walks back into it: `fde2ac8` natural sizing (no reserved box → anchor jumps landed short); `2af4ac8` a fixed 3:4 grid frame (the poster's `max-height: 100%` is ignored inside a grid item whose container is sized by `aspect-ratio`, so tall posters spilled out of the frame over the text below whenever `80vh` clamped it, and in WebKit a poster that arrived after the open row narrowed its column was laid out at the stale wider width). Both are replaced by the server-side size.

### 6. Event posters + export pipeline (deployed)

A show can get a standalone poster route: `/poster/<slug>` renders a 1080x1800
print broadside, `/poster/<slug>/instagram` the same content reflowed to
1080x1350 for a 4:5 post. `PosterScaler.tsx` / `InstagramPosterScaler.tsx`
letterbox the fixed-pixel design into the viewport and re-fit on
`visualViewport.resize` (see the iOS `100vh` note under Notes / gotchas).
`/poster/dustin-gaspard` is the one built so far and the template to copy.

**`npm run export-poster`** turns those routes into print-ready artifacts.
`scripts/export-poster.ts` spawns its own Next dev server on port 4099, waits
for fonts and images, pins the poster to native 1:1 (overriding the scaler's
transform), and writes two PNGs — a 2160x3600 print master and the 1080x1350
IG image — to `public/poster-exports/<slug>/`, alongside a README explaining
what to do with each. No PDF; the print shops take the PNG.

- The slug is hardcoded in constants at the top of the script (`OUT_DIR`,
  `PRINT_ROUTE`, `IG_ROUTE`). A second poster means editing those three.
- Deps are devDependencies: `playwright` + `tsx`. Chromium is a one-time
  `npx playwright install chromium`.
- **Windows:** `spawn('npx', ...)` needs `shell: true` for the `.cmd` shim to
  resolve. Already wired in the script.
- **It exports from the full-resolution original, not the site's copy.** The
  `/public` photo is web-sized (1067px wide) and the 2x print needs ~1160px, so
  the script intercepts the page's request inside Playwright and answers with the
  original from `../ok-corral-original-assets/` — the site's own loading is
  untouched. The list is `ORIGINAL_SOURCES`. If the backup folder is missing it
  **warns loudly** and falls back to the resized copy, which will upscale; if the
  swap never fires, it **refuses to write** rather than produce an upscaled print.
- Set `POSTER_OUT_DIR` to write somewhere other than the committed
  `public/poster-exports/` — use it for test runs.

### 7. Brand assets (committed)

Master brand files in `/brand/`:

- `brand/OK_Corral_Logos_for_dark.pdf` — 19-page vector PDF of OK Corral logos for dark backgrounds. White artwork on solid black. **Page 9** is the hand-drawn OK monogram used as the source for the favicon set and the red variants below.
- `brand/ok-monogram-red-transparent.png` — 1024×1024 RGBA, strokes recolored to `#902C1A` (barn red, matches the flyer ink), background transparent. Anti-aliased edges preserved as continuous alpha gradient.
- `brand/ok-monogram-red-on-cream-rounded.png` — same monogram on a `#E9D9BB` cream rounded square (radius ~12% of canvas), corners outside the rounded shape are transparent. Drop-in QR center logo when the QR pattern is busy.
- `brand/README.md` — enumerates all three variants with "use when" notes + regeneration instructions.

**Brand red is `#902C1A`** (oxblood, matches the printed flyer). The poster CSS uses `#8e2a18` for some legacy "tobacco red" elements — both are very close visually; treat them as effectively the same hue.

### 8. Drinks (deployed)

- Hucklebeer featured beer card (replaced old Scorpion Shot)
- **Tabs follow the data:** one tab per category with at least one active
  drink, an empty one gets none. `DRINK_TABS` sets the order of the known
  categories (Saloon Cocktails / Shots & Bombs / Featured Beer / Cigars); a
  category created at `/admin/menu` follows them, in the order it first appears
  by `sort_order` (`getDrinks()` reads by `sort_order`, then category). The
  order is `orderDrinkCategories()` in `src/lib/drink-categories.ts`. Every card
  shows the short line AND the description, Shots & Bombs included -- intended.
- **A new category is website only.** It gets a homepage tab but stays off the
  TV until it is given a column (§12).
- **Supabase is the only source.** The old `data.ts` fallback is gone — `fetchDrinks()` throws rather than quietly serving stale hardcoded prices to the bar
- Edited at `/admin/menu`; a subset is excluded from the TV board (see §12)
- Mobile fix: Hucklebeer meta grid `white-space: normal; word-break: break-word; line-height: 1.15` at ≤760px

### 9. Stripe + Resend (deployed, test mode)

- `/api/checkout` — Stripe Checkout Sessions with discriminated union `kind: 'gift_card' | 'merch'`. No explicit `apiVersion` on the client.
- `/api/booking-notify` — Resend transactional email; no-ops gracefully when `RESEND_API_KEY` missing
- `StripeReturnHandler.tsx` — reads `?stripe=success&kind=...&session_id=...` on mount, shows confirmation modal, clears cart for merch, strips params via `history.replaceState`
- **Cart-clearing race fix in `src/lib/cart.tsx`:** `clear()` sets `clearedRef.current = true` + sync `localStorage.removeItem` + `setLines([])` + `setOpen(false)`. Hydration and persist effects honor `clearedRef`. `addItem` resets the ref.

### 10. Mojibake defense (multi-layer)

- **Layer 1 — source:** `scripts/ascii-seed.py` produces pure 7-bit ASCII `supabase/seed.sql` (idempotent).
- **Layer 2 — runtime:** `unmojibake()` in `src/lib/queries.ts` self-heals UTF-8-as-Latin-1 round-trips via `TextDecoder` round-trip detection. Applied to all string fields read from Supabase.
- **Layer 3 — write hygiene:** All seed/data file edits use BOM-less UTF-8.

### 11. Other status

- Square POS already connected to IG account
- Drinks, events, weekly specials and merch live in Supabase; drinks, events and weekly specials are edited in-app (§15)
- GoDaddy DNS pointing to Vercel
- `SHOW_MERCH = false` and `SHOW_GIFT_CARDS = false` — flip a single bool to launch each section
- **Mobile pass flip + ladder rungs:** both formerly broken on iOS; fixed in commits `89dc740` (filter removed) + `7e490d9` (local fade-up keyframes). Don't reintroduce filter on `.card`.

### 12. Menu board — the TV behind the bar (deployed)

`/menu-board` renders drinks as a fixed 3-column board for a wall-mounted TV
(an 85" panel behind the bar, driven by a Raspberry Pi 5 running Chromium).
No nav, no age gate, no login. ISR `revalidate = 300` plus a client refresh, so
a price edited at `/admin/menu` reaches the screen without anyone touching it.

- **Rotation: Shows and Every Week screens (December 2026).** Only when
  something is posted. With no upcoming show and no active weekly special
  the board is the menu, exactly as before: `BoardRotation` is not rendered,
  no fades, no timers, the reload works as it always did.
  - Order: both posted -> Menu -> Shows -> Menu -> Every Week -> repeat; one
    posted -> Menu -> that screen -> repeat. **All timings are
    `BOARD_TIMINGS` in `src/lib/tv-board.ts`** -- menu 45s, shows 20s,
    weekly 20s, fade out 0.5s, fade in 0.5s, reload every 5 min,
    `prepareLeadMs` 3s, `imageWaitMs` 8s. Change them there and nowhere else.
  - A switch fades the current screen to black, then the next one in.
    **Opacity is the only thing that animates** (`data-screen-state`
    off / out / in on each `.board`; durations set inline from
    `BOARD_TIMINGS`) -- the Pi drives a 4K panel. 3s before a hold ends the
    next screen is prepared while invisible: re-rendered for the current time,
    posters loaded and `decode()`d, type fitted. So the fade starts on time
    and nothing pops in or resizes on screen.
  - **The 5-minute reload never cuts a screen off.** `RefreshLoop` asks
    `window.__boardDeferReload()` first; while rotating, the rotation reloads
    at the next fade-to-black instead, and the page always starts on the
    menu. A backstop reloads anyway after one full cycle if the rotation
    ever failed to. With nothing posted the tick reloads directly.
  - **Screen switches (December 2026).** Each rotating screen can be
    switched off at `/admin` (and `/admin/menu`, §15). Stored in
    `site_settings` under key **`tv_rotation`**, value
    `{ "shows": true, "weekly": true }` -- no migration, the same table and
    service-role upsert as `cocktail_of_month`. **No row means both on**
    (and a missing or non-boolean field reads as on), so the board behaves
    exactly as before until someone flips one. Off: that screen never
    appears, whatever is posted. On: it still needs something posted. Rules
    and parsing in `lib/tv-rotation.ts`; the public read is
    `getTvRotation()` in `lib/queries.ts`. **Applied in one place:**
    `getBoardRotation()` gives a switched-off screen no data at all, so the
    board, the admin preview, its screen buttons and the status all follow,
    and **both off is the nothing-posted path exactly** (no `BoardRotation`,
    no fades, the reload on its own tick). A save revalidates `/menu-board`;
    the TV picks it up on its next 5-minute reload, which while rotating
    still waits for the next fade to black.
  - Data: `getBoardRotation()` (`menu-board/board-data.ts`) uses the
    website's own `fetchEvents()` and `fetchRecurring()`, so the TV and the
    site cannot disagree. Nothing new to enter in the admin. The screens are
    rendered **after mount** (they depend on the TV's clock and the page is
    cached for 5 minutes) as siblings of the menu's `<main>`, so the menu's
    HTML, fit and guard are untouched.
  - **Shows screen:** `selectTvShows()` (`lib/tv-board.ts`) -- active shows
    whose venue day (America/Los_Angeles) has not ended, soonest first, at
    most `TV_MAX_SHOWS` (3). The client re-selects with its own clock, so a
    show drops at midnight PT and TONIGHT / TOMORROW update without a reload.
    Header "Upcoming Shows" in the wordmark's size. One show: big poster left,
    details right. Two or three: side by side, posters at equal height. The
    poster box comes from the stored pixel size (`withPosterSizes`), never
    from the image -- `object-fit: contain`, never cropped or stretched.
    **Posters are served at the size drawn:** a `/_next/image` srcset, and the
    `<img>` is rendered only once its frame is measured, with
    `sizes="<frame width>px"` (measured: 640w at 1080p, 1080-1200w at 4K).
    TONIGHT (filled ember) / TOMORROW (outlined). Tickets on sale online ->
    a QR to the show's ticket page (`/?show=<slug>`, §5), "Scan for tickets";
    sold out (read live from `/api/tickets/availability`, refreshed during
    each menu hold) -> "SOLD OUT" instead; no online tickets -> no QR. Like
    the menu's QR, these are not scaled by `--fit` (28vh one show, 20vh
    several).
  - **Every Week screen:** one row per active weekly special -- day, name,
    time, short description -- in the website's order turned to start from
    today (`weeklyFromToday()`). Today's row: ember text, tinted band, ember
    rule, TONIGHT tag.
  - **Same type scale and floors as the menu** (nothing under 30px at 1080p,
    names / dates / days / times >= 47px), and the **same shrink-to-fit**: the
    fit script also publishes `window.__boardFitNow(el)`, which fits any
    element laid out like the board; each screen is fitted with it before it
    is shown, and `OverflowGuard` measures it (`board-screen-fitted`) and
    names the screen in its warning. Measured: 1, 2 or 3 shows and the seed's
    weekly specials all at fit 1 at 1080p and 4K; a very long show name or
    seven long weekly rows shrink with nothing clipped.
  - Verified (December 2026, local stand-in, Chromium 1920x1080 + 3840x2160,
    mocked clock): switch log exact to the ms for both / shows only / weekly
    only; fades through black, monotonic, posters decoded before the first
    visible frame; the reload fired 5s into a Shows screen waited 15s for the
    fade, then came back on the menu; nothing posted = menu pixel-identical
    to production and never a fade in 4m50s.
    Switches (December 2026, same setup, shows + weekly posted): missing
    key and both on = Menu -> Shows -> Menu -> Every Week; Every Week off =
    Menu <-> Shows only; Shows off = Menu <-> Every Week only (holds 45s /
    20s, fades 0.5s + 0.5s, to the ms); both off = menu only for 3m20s, no
    fades, the reload on its tick, HTML and pixels (1080p, 4K) identical to
    production's nothing-posted menu.

- **Type sizes, in 1920x1080 px (December 2026, for reading across the room):**
  detail text (taglines, the cocktail description) **34**; drink names and
  prices **47**; category headers, the cocktail's name and price **52**; labels
  ("Cocktail of the Month", the QR lead and URL) **30**; wordmark **80** ("The"
  30), down from 154 -- its height went to the menu. **Floors: nothing on the
  board below 30px, detail text >= 30, names and prices >= 44.** One type scale
  for all three columns. Taglines and the cocktail description wrap; they are
  never clamped (a clamp cut the detail text). Columns `0.93fr 1.05fr 1.22fr`
  with a feature (`1.08fr 1fr 1.12fr` for the fallback). The QR panel sits on
  the floor of column 2 and its code is a fixed 28vh (302px at 1080p) -- never
  scaled. With the normal menu every column ends within 0-18px of the floor.
- **Shrink-to-fit (`menu-board/board-fit.ts`).** Every type size and vertical
  spacing is a multiple of `--u` = 1vw x `--fit` -- never plain vw, or it
  cannot shrink. `--fit` is 1 (the designed sizes, also the ceiling: it never
  grows). If the menu would overflow, an inline script -- the board's first
  child, so it runs during parsing -- hides the board (`data-fit="pending"`),
  waits for the web fonts, binary-searches the largest `--fit` at which every
  column ends on the floor, applies it board-wide in one step, and only then
  shows the board: no flash, no jump, on first load and on the 5-minute
  reload (measured: shown once, already at its final scale, ~0.5-0.7s after
  navigation in Chromium). Fails open: fonts that never load -> fits after
  2.5s and refits once if they arrive; an error -> designed sizes. Minimum
  `--fit` 0.4. `OverflowGuard` waits for the script's `board-fitted` event and
  must stay silent whenever the fit works. `/admin/menu` reports the fit
  it settles on, and why, to the owners (§15). Measured: normal menu 1; Saloon
  Cocktails fallback 0.88; 4 extra long Shots & Bombs + 4 extra long Cigars
  0.52 (Shots & Bombs plus the fixed QR code is the column that binds).

- **The board shows only what `COLUMN_MAP` places** (`board-columns.ts`):
  Shots & Bombs in column 2, Cigars in column 3, and the Cocktail of the Month
  (or its Saloon Cocktails fallback) in column 1. **Any other category -- including
  one created later at `/admin/menu` -- is left off the TV automatically** and
  still shows on the website. There is no fallback column any more: until
  November 2026 an unmapped category went to the "lightest" column, which was
  Shots & Bombs plus the QR panel, and one drink in a new "Seasonal" category
  pushed it 81px off the bottom at 1080p (162px at 4K).
  **To put a new category on the TV, give it a column in `COLUMN_MAP`
  deliberately**, then re-measure the board at 1920x1080 and 3840x2160 with
  the overflow guard silent -- the columns are close to full.
- `BOARD_EXCLUDED_CATEGORIES` keeps a category that HAS a place in `COLUMN_MAP`
  off the board: Featured Beer, and Saloon Cocktails (replaced by the Cocktail
  of the Month below). `isBoardExcluded()` -- excluded, or not mapped at all --
  is what `/admin/menu` imports to label a category **website only** and to
  leave the TV out of its hints; do not re-declare it. The homepage still lists
  every drink.
- **Column 1 is the Cocktail of the Month** (November 2026): one Saloon
  Cocktail with its artwork, name, description and price, centred. Column 2 is
  Shots & Bombs + the QR panel, column 3 Cigars.
  - **Data, no migration:** one `site_settings` row, key `cocktail_of_month`,
    value `{ "drink_id": "<drinks.id>", "art_url": "<url>" | null }`. The drink
    is an ordinary `drinks` row -- its name, price and description are edited
    like any other. Written only by `/api/admin/cocktail` (service role);
    read publicly by `getCocktailOfMonth()` in `lib/queries.ts`. Rules and the
    default live in `lib/cocktail-of-month.ts`.
  - **Default, with nothing saved:** "Damn Good Old Fashioned" by name, with the
    bundled art `public/assets/menu-board/old-fashioned-black.webp` (1254x1254).
    The `.png` beside it is the original lossless master; the `.webp` the board
    loads is made from it with **near-lossless** WebP (level 60, every pixel
    within 2 levels, 869KB). Not lossy: lossy WebP halves colour resolution and
    smeared the thin glass rim lines (up to 78 levels off at q95). Regenerate
    it from the PNG the same way: sharp `webp({ nearLossless: true, quality: 60,
    effort: 6 })`. The default lives in code and is
    never written to the database. Its fallback description is used only if the
    drink's own is empty.
  - **Fallback:** if the pick is hidden, deleted or no longer in Saloon
    Cocktails, the board lists every Saloon Cocktail in column 1
    (`buildColumns(..., { restore })`), so the column is never empty. Ten
    cocktails at the designed sizes do not fit, so the fallback runs at
    `--fit` 0.88.
  - **Artwork must be on a pure black background.** The board draws it with
    `mix-blend-mode: lighten`, which turns the black into the board's own
    `--ink` so no square shows around it -- art on any other background WILL
    show a box. Never add a filter, crop or recolouring to it. The image is
    absolutely positioned inside a flexed box (a percentage height on an image
    in a flexed box is not honoured by both engines -- it rendered at natural
    size and overflowed); the art takes whatever height the text leaves, but
    never less than 300px (x `--fit`): a long description shrinks the board
    before it squeezes the picture away. Measured: 431px square at 1080p.
  - **The name never ends on a lone word.** On the board only,
    `boardFeatureName()` joins the last two words of a 3+ word name with a
    non-breaking space, and the heading has `text-wrap: balance`: "Damn Good
    Old Fashioned" sets as DAMN GOOD / OLD FASHIONED. One- and two-word names
    are untouched, and a name that fits stays on one line. The stored name,
    the homepage and `/admin/menu` never see the change.
  - Art belongs to its drink: changing the pick without uploading new art drops
    the old art (and its Storage object); the bundled art shows only beside the
    drink it depicts. With no art the text is shown on its own.
- The board cannot scroll, so extra drinks silently fall off the bottom. An
  overflow guard measures each column against the content floor after mount and
  `console.warn`s; in dev it also draws a visible marker. It never throws — a
  guard that breaks the board is worse than the overflow it detects.

### 13. Ticketing (deployed — Stripe test mode)

Tickets are sold on our own site. Replaces Eventbrite entirely.

**Buy → pay → issue.** `/api/tickets/checkout` creates a Stripe Checkout Session
against a pending `ticket_orders` row; `/api/stripe/webhook` (branching on
`metadata.kind`) marks it paid and issues the `tickets`; Resend sends the codes.
`/tickets/success` deliberately shows no codes — email is the delivery channel,
and the success URL is guessable.

- **Issuance is safe under concurrent webhook delivery, and the guarantee is in
  the schema, not in JS.** Stripe retries and can deliver the same event twice
  in parallel; a count-then-insert cannot be made safe by checking first.
  `tickets` has `UNIQUE (order_id, seq)` and issuance is `ON CONFLICT DO
  NOTHING`, so a second delivery inserts nothing. Claiming an order is a single
  conditional UPDATE (`where status = 'pending'`), so exactly one delivery wins.
  Keep both properties if you touch `src/lib/tickets/complete.ts`.
- **Pay-later is an account-wide Stripe Dashboard setting, not code.**
  Ticket and merch sessions are configured the same way: card-only, Link on
  (one-click checkout for returning buyers), required Terms checkbox. The
  only pay-later either can show is "Klarna on Link", and that follows the
  **Klarna setting in the Stripe Dashboard -- currently OFF** (Brady,
  November 2026). There is no per-session switch for it (Stripe can't
  exclude Link per session; hiding Link to kill it cost one-click checkout,
  tried in 58c2833 and reverted). When merch launches and Klarna goes back
  ON, it will also appear on ticket checkout via Link -- a known, accepted
  trade-off.
- **`src/lib/tickets/occupancy.ts` is THE count.** Sold = non-void `tickets`
  rows + `sum(quantity)` of paid door orders. Six call sites read it. Do not
  count tickets anywhere else.
- Ticket codes are signed with `TICKET_SIGNING_SECRET`. **Server-only — it must
  never appear in a `NEXT_PUBLIC_` var or reach a browser.**
- `/admin/tickets` is the sales + will-call sheet. Online, door-card and
  door-cash revenue are shown **separately and never summed** — card money
  arrives via Stripe and door money via the bar's own till, so a combined figure
  would be one nobody can reconcile.

### 14. Door scanner + door sales (deployed)

`/admin/door` is one phone, one person, at the door. Installable to the home
screen and **works with no signal** — the venue's connectivity is unreliable and
a scanner that needs the network is a scanner that fails at 8pm.

- Downloads a manifest of the night's tickets up front, then validates scans
  locally against it. Four outcomes: valid, already used, wrong event, unknown.
- The service worker is scoped to `/admin/door` **only** — it must never cache
  the public site. Scope is a URL-prefix string compare, so the default scope
  `/admin/door/` would exclude the page itself; the route sends
  `Service-Worker-Allowed: /admin/door` to widen it. If you change the SW,
  re-verify offline behaviour **on the installed PWA on a device**, not in a
  harness. The iOS install tags live on this route, not in the root layout.
- **Door sales are a tally, not a payment.** Cash, or Square rung at the bar, is
  recorded so the headcount is right. This code processes no money — no Stripe
  Terminal, no Square API. Do not add one. A door sale issues no ticket, no QR
  and no email, so nothing in the UI should call a door row's quantity "tickets".
- Sales queue in IndexedDB when offline and sync later. The scan screen shows the
  queued count and does not scroll (`dvh`, fixed bottom dock for LOOK UP / SELL).

### 15. Admin editors (deployed)

`/admin/menu` (drinks) and `/admin/events` (shows). Both are phone-first — the
owners edit from behind the bar — with per-row saves rather than one big form.

- Auth is the existing `corral_admin` cookie and middleware: one shared passcode,
  no per-user accounts. Every admin route re-checks the cookie itself.
- **Creating a show is three fields** (name, date, time); everything else hides
  behind "More details". Adding a show on a phone should take three taps and a save.
- Poster upload resizes **in the browser** before upload (quality ladder, then
  edge ladder, until under 500KB). The endpoint re-checks the cookie, sniffs
  magic bytes rather than trusting the client's content-type, and caps size
  server-side. Bucket: `event-posters`, public read. The server half -- sniff,
  cap, put a NEW object, point the row at it, then remove the old one (or the
  new one, if pointing failed) -- is `lib/admin/poster-upload.ts`, shared by
  `/api/admin/events/poster` and `/api/admin/cocktail`.
- **Cocktail of the Month card** at the top of `/admin/menu`
  (`CocktailCard.tsx`): current pick with thumbnail, a picker of live Saloon
  Cocktails, an artwork upload (same resize; stored under `cocktails/` in
  `event-posters`), "Artwork should be on a black background." One Save sends
  pick and art together -- nothing uploads before it -- and revalidates `/` and
  `/menu-board`. Save stays disabled until something changes, so the default is
  never written by re-saving it. The featured row in the drinks list is tagged
  "on the board", since its category reads "website only". See §12.
- **TV board screen switches** (`app/admin/TvScreens.tsx`, December 2026):
  "Upcoming Shows screen" and "Every Week screen", the `tv_rotation`
  setting (§12). **One component, two places:** a "TV board" card on the
  `/admin` dashboard (below the four links, with its own "Preview TV
  board" button opening the same preview as `/admin/menu`) and on
  `/admin/menu` right under the TV status. Each switch is a whole-row
  button (64px tall) and saves on its own -- the pair is always sent
  together -- then says "Saved. The TV updates within 5 minutes." Under
  each, a state line from real data: "On · 2 shows posted" (more than 3:
  ", the next 3 on the TV"), "On · 3 weekly specials posted", "On ·
  nothing posted, so it won't appear", or "Off". Counts use the board's
  own queries (`getTvPosted()`).
  - **Endpoint:** `GET`/`POST /api/admin/tv-rotation`, body exactly
    `{"shows": bool, "weekly": bool}` (anything else 400). `isAdmin()` in
    the route and middleware's role policy: signed out, door role or a
    forged cookie get 401 and nothing is written. The row itself is
    publicly readable like every `site_settings` row (the TV needs it, and
    it says nothing the TV does not show).
  - **Kept in step:** `useTvScreens()` (`app/admin/use-tv-screens.ts`)
    re-reads the endpoint on mount and whenever the tab is shown again, so
    the dashboard, `/admin/menu` and `/admin/events` agree whatever Next's
    client router cache kept. A save calls `announceMenuSaved()`, so the TV
    status on `/admin/menu` re-measures.
  - **Everything follows the switches:** the TV status and the preview's
    screen buttons only include screens that are on (they come from the
    board's data); the **"On TV" pill** on `/admin/events` only appears
    while the Shows screen is on.
- **TV board status + "Preview TV board"** (`TvBoard.tsx`, December 2026), at
  the top of `/admin/menu`. The board shrinks itself silently when the menu
  won't fit (§12), so the editor says so: on load and after every save it
  loads `/admin/menu/preview` into a hidden, off-screen **1920x1080**
  same-origin iframe, reads the scale the board settled on, and removes the
  iframe. Three levels (December 2026):
  - **Fit 1** -> a quiet pill, "TV board: full size".
  - **Below 1 but every text still at or above the §12 floors** -> a quiet
    pill only, "TV board: 97% · Menu" (scale and the most-shrunk screen).
    No amber box: a few percent is invisible from across the bar, and a
    warning for it had the owners about to remove drinks for nothing.
  - **Below the floors on any screen** -> the amber pill and notice, "TV
    board is crowded: text on the Menu screen is shrunk to NN% to fit. Hide
    or remove an item to make it bigger." -- and when column 1 is the
    Saloon Cocktails fallback, a "Why:" line naming the Cocktail of the
    Month and whether it is hidden, moved out of Saloon Cocktails, or gone.
    That reason comes from a JSON `<script id="board-info">` the preview
    writes beside the board (`board-status.ts`); it renders nothing.
  - **The cutoff is computed, never typed as a percent.**
    `BOARD_TYPE_FLOORS` / `BOARD_READABLE_FIT` / `isReadableFit()` in
    `lib/tv-board.ts`: the floors (detail text 30px, names and prices 44px
    at 1080p) over the smallest designed size in each group (34px:
    `.itemDesc`, `.featureDesc`, `.showTime` with 2-3 shows, `.weekDesc`;
    47px: `.itemName`, `.itemPrice`, `.showDate`/`.showPrice` with 2-3
    shows, `.weekName`, `.weekTime`). Today max(30/34, 44/47) = **0.936**:
    fits are floored to 0.01, so 94% is quiet and 93% is amber; the names
    and prices bind first. **If a designed size in
    `menu-board.module.css` changes, change `BOARD_TYPE_FLOORS` with it.**
    Labels ("Cocktail of the Month", the QR lead and URL, "The") are
    designed AT the 30px floor, so any shrink takes them under it (29px at
    97%); they are not part of the cutoff -- the rule Brady set (December
    2026) names detail text and names/prices only.
  - **The number is the TV's, not a first guess.** The board fits once
    without the web fonts if they take over 2.5s, then refits when they
    arrive (§12). So the check waits for `document.fonts.status ===
    'loaded'` and for every `<img>` on every screen to load and `decode()`
    (capped at `BOARD_TIMINGS.imageWaitMs`), waits two frames, then re-runs
    the board's own `window.__boardFitNow` on the menu and on each rotating
    screen and reports that (`settleBoard()` in `TvBoard.tsx`). Until
    December 2026 it read the first fit: with fonts held 4.5s, a short line
    that wraps only in the web font read "full size" while the TV settled
    at 99%.
  - **The 97% of December 2026 was real.** Production's Iceberg (Shots &
    Bombs) short line was edited from "Vodka · triple sec · Red Bull" to
    "Vodka · Triple Sec · Lime · Coconut Red Bull", which wraps to a
    second line; column 2 (Shots & Bombs + the fixed QR panel) ran 20px
    past the floor at fit 1, so the board settles at 0.97. abb7336 gives
    0.97 on the same data: the data moved, not the code.
  - **"After every save" is an event:** `MenuEditor` and `CocktailCard` call
    `announceMenuSaved()` after each successful write (save, show/hide,
    move, add, Cocktail of the Month). A new write path in the editor must
    call it too, or the status goes stale until the page is reloaded.
  - **"Preview TV board"** opens the same route at 1920x1080 in an iframe
    scaled to fit the screen: the whole 16:9 board, no scrolling (page
    scroll is locked while it is open; Escape or Close). On a portrait
    phone it suggests turning sideways. When the TV is rotating (§12), the
    bar has a button per screen it rotates through right now -- Menu, Shows,
    Every Week, only those that exist -- which steps the preview to it
    (`window.__boardScreens.show`). The preview itself never rotates.
  - **Every rotating screen is measured.** The preview's `board-info` says
    whether the TV rotates; the check then waits for
    `<html data-board-screens="ready">`, reads every screen's fit
    (`__boardScreens.fits()`, refitted as above) and reports the smallest,
    naming it; below the floors: "TV board
    is crowded: text on the Shows screen is shrunk to NN% to fit. A shorter
    show name makes it bigger." (Every Week: a shorter name or description;
    Menu: hide or remove an item.) Other shrunk screens follow as "Also
    shrunk: ...", and the Cocktail of the Month "Why:" line shows only when
    the menu itself is shrunk. With nothing posted the wording is unchanged.
  - **`/admin/menu/preview` is the TV's own screen, not a copy.** Both it
    and `/menu-board` render `menu-board/BoardScreen.tsx` (markup, fit
    script, overflow guard); the preview is `force-dynamic` and passes
    `refresh={false}`, so it never runs the 5-minute reload. Change the
    board's layout in `BoardScreen` / `MenuBoardView`, never in the
    preview. Admin only: middleware refuses the door role and signed-out
    requests, and the page calls `requireAdminPage` too. Opened directly in
    a window that is not 16:9 it lays out to that window (vw units), so the
    editor's scaled iframe is the faithful view.
  - Verified (December 2026, local stand-in): preview identical to
    `/menu-board` pixel for pixel at 1920x1080 in Chromium at fit 1, 0.88
    (fallback) and 0.52 (4 extra long Shots & Bombs + 4 Cigars), and the
    status showed the same percent. Chromium sometimes rasterises the sans
    text with slightly different antialiasing -- `/menu-board` against
    itself too (1 load in 12 under parallel load) -- so a pixel comparison
    needs a retry, not a fix.
    Threshold (December 2026, Chromium 1920x1080, each with fonts on time
    and held 4.5s): status scale equal to the board's in every case --
    seed 1 (full size), production's Iceberg 0.97 (quiet "97% · Menu"),
    fallback 0.88 (amber, with "Why:"), stress 0.52 (amber), seven long
    weekly rows 0.73 (amber, "Every Week"), two shows 1. Measured designed
    sizes on every screen at fit 1 match `BOARD_TYPE_FLOORS`.
    Switches (December 2026, Chromium, 390x844 phone): dashboard and
    `/admin/menu` show the same state after a save on either (tab shown
    again, reload, and the back link); state lines right for posted,
    nothing posted, 5 shows and off; status, preview buttons and "On TV"
    pills follow them -- 7 long weekly rows read amber "Every Week" until
    that screen was switched off, then "full size". The website: `/`
    pixel-identical (1440, 390) and every element's computed style
    identical; its HTML differs only in one more stylesheet `<link>`,
    because Next's CSS chunking already puts the admin editors' modules
    (`.menu`, `.events`, `.tickets`) in a stylesheet the homepage loads, and
    the switches' 21 rules joined it (unused there, ~2.4KB).
- **Short line and description, labelled by where they show.** Each drink row
  in `/admin/menu` labels its two text boxes "Short line" (`tagline`) and
  "Description", with a line under each saying where that text appears for the
  row's category. The rules are `drinkTextHints()` in `src/lib/drink-display.ts`,
  derived from the homepage tabs, `isBoardExcluded()` (TV list) and the
  Cocktail of the Month -- update it if any of those displays
  changes. As of November 2026 the description shows on the homepage drink card
  for every category (each one with an active drink has a tab), under the Cocktail of
  the Month on the TV, and in TV list rows only when the short line is empty;
  nothing else (no structured data or email) reads either field. The
  description box is hidden only for a category where it shows nowhere -- none
  today. Hidden never clears it: the stored text is sent back unchanged on save.
- Changes with money or attendance consequences — moving a date, changing price,
  cutting capacity below tickets sold, stopping sales — return **409 until
  explicitly confirmed**, decided server-side so the client cannot skip it.
- **Deleting a show (November 2026, migration 0017).** Two separate actions:
  - **Hide from site** -- off the site, unfeatured and off sale (checkout
    reads `tickets_on_sale`, not `active`), row and poster kept, restorable.
  - **Delete permanently** -- the show, all its orders and tickets, and its
    poster in Storage. Decided and done by the `admin_delete_event(uuid,
    text, boolean)` database function in **one transaction**, so a delete
    can never stop half way; the API (`DELETE /api/admin/events`, actions
    `hide` / `check` / `delete`) never trusts what the editor's buttons
    showed. The rules, by *real* orders -- paid or refunded and **not** a
    Stripe test-mode purchase (`stripe_session_id` starting `cs_test_`;
    door sales and comps are real):
    1. **`cs_test_` orders never block deletion** -- no real money moved.
       They are deleted with the show, tickets and all.
    2. No real orders (none, abandoned checkouts, test orders only) ->
       plain confirm, then deleted.
    3. Real orders and the show is today or later (venue time) -> **hide
       only**; the server refuses a forced delete. Those buyers scan in at
       the door.
    4. Real orders and the show has passed -> deleted only after the show's
       name is typed back (trimmed, any case); the dialog states the real
       tickets/orders and that payment records stay in Stripe.
  - Hidden shows get **Delete permanently** under the same rules. The
    editor first asks the database for a dry run (`check`) so the numbers
    it shows are exact. The function is callable by the service role only
    (`revoke ... from anon, authenticated`).
  - Weekly specials are unaffected: always a hard delete.
- Featuring a past show is allowed but does nothing visible; the UI says so
  rather than blocking it.
- **"On TV" pill** (December 2026): each upcoming show the TV's Shows screen
  is showing gets an "On TV" pill (the editor's outlined `.tag`) beside its
  date. It is computed after mount with the same `selectTvShows()` the board
  uses, so the pill and the TV cannot disagree; a 4th upcoming show has none.

**Weekly specials** ("Every week" on `/admin/events`, the homepage "Every Week"
strip) live in `recurring_events`, **not** in `events`, through
`/api/admin/recurring` and `src/lib/admin/recurring-repo.ts`. They have a day of
the week instead of a date, and no tickets, no featuring and no "past" -- so
none of the ticketing, occupancy or door code reads that table. Do not merge
the two.

- The create form's first choice is **One-time show** (default) / **Every
  week**. Weekly needs name, day and start time; the rest is under "More details".
- `recurring_events.time` is the display string, built by the API from real
  inputs in one grammar ("7 PM", "7:30 PM", "6–11 PM", "6 PM til late",
  "All Day"). `src/lib/recurring.ts` formats and parses it, and owns the order
  (day Monday-first, then start time, then `sort_order`). The homepage and the
  editor both sort with it -- never order weekly specials anywhere else.
- No `data.ts` fallback: an empty table shows no "Every Week" strip at all.
- Posters use the same `PosterField` and `/api/admin/events/poster` route with
  `kind: 'recurring'`; objects go under `weekly/<id>/` in `event-posters`.
- Delete is always a hard delete (row + Storage object): nothing can point at
  a weekly special. Hiding is the separate "Hide from site".
- Every write revalidates `/`, the only page that renders them -- the "Every
  Week" strip **and the marquee**, which both take the same array from
  `fetchRecurring()`.
- Weekly specials have no "Add to Calendar", and there is no full-calendar
  page (the dead "View Full Calendar" button was removed).

### 16. Privacy Policy + Terms of Service (deployed)

`/privacy` and `/terms`, framed by `src/components/LegalPage.tsx` (wordmark
home link, one ~70-character column, small footer). Linked from the footer's
bottom row, and "By purchasing you agree to our Terms" sits under the ticket
button (`TicketPurchase.tsx`) and the cart's checkout button
(`CartDrawer.tsx`), opening in a new tab. On Stripe's own page the required
consent checkbox (below) links the Terms and Privacy Policy -- there is
deliberately no extra `custom_text` line repeating it with a raw URL.

- **The privacy policy describes what the code does -- keep it that way.**
  Adding or removing a form, field, embed, cookie, email or vendor means
  editing `/privacy` in the same change. Its header comment lists the files
  it was written from. As written (November 2026): booking form, Bulletin
  sign-up, ticket checkout, `/card` (stores nothing), merch and gift cards
  (described as not yet sold), Vercel, Supabase, Stripe, Resend, Google
  Workspace, Apple; Google Fonts, Maps, YouTube and Instagram load in the
  visitor's browser; no analytics or tracking at all.
- **Effective dates** live in `src/lib/legal.ts`. Change one only when that
  page's substance changes.
- **Policies are the owners'.** Refund, return and entry rules came from
  Brady -- don't add or soften one. Gift-card terms are deliberately absent
  while `SHOW_GIFT_CARDS` is false: write them before flipping it.
- **Stripe's required "I agree to the Terms" checkbox is on** for ticket and
  merch checkout (`consent_collection.terms_of_service: 'required'`). Its link
  comes from the Terms URL Brady set in the Stripe Dashboard's public details
  (November 2026). Remove that URL and Stripe rejects every checkout session.
- **Retention:** the policy says "as long as we need it" plus deletion on
  request. Nothing deletes data automatically -- don't promise time limits,
  and don't add a cleanup job without Brady.
- **Mailing list.** Nothing sends to the Bulletin list (`newsletter`) or to
  ticket buyers who opted in, so the footer promises no frequency. If a
  mailing service is ever added, `/privacy` must name it, and every email
  needs an unsubscribe link.
- **Before `SHOW_MERCH` or `SHOW_GIFT_CARDS` is turned on**: turn Klarna
  back ON in the Stripe Dashboard if merch should offer pay-later (it will
  then show on tickets too, via Link -- §13), and finish the Terms: what happens to a pickup order after its 30-day hold, exchanges,
  and the whole gift-card section -- including California's rules on gift
  card expiry (most may not expire). Damaged or incorrect merch is already
  covered (replaced or refunded at our cost).
- **`/card` says what happens today:** name and phone go on the pass, made on
  the spot and saved to the phone; nothing is stored. When the Square
  Loyalty work (Phase 2) lands, update `/privacy` and the `/card` wording in
  the same change.
- The legal entity is `BRAND.legalName` (SIX SHOT LLC); `BRAND.siteUrl` is
  the canonical origin for absolute links.

---

## Env vars

### `.env.local` (Brady's machine)

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (length 219, starts `eyJh`)
- `STRIPE_SECRET_KEY` (test mode)
- `STRIPE_WEBHOOK_SECRET` (test mode)
- `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_TO_EMAIL`
- `INSTAGRAM_USER_ID` = `17841403015684418`
- `CRON_SECRET`
- `NEXT_PUBLIC_SITE_URL` — used to build absolute URLs in emails and Stripe redirects
- `ADMIN_PASSCODE` + `ADMIN_COOKIE_SECRET` — the shared admin login and the cookie signing key
- `TICKET_SIGNING_SECRET` — signs ticket codes. **Server-only. Never prefix it `NEXT_PUBLIC_`, never send it to a browser.** Rotating it invalidates every issued ticket
- Apple Wallet vars: `APPLE_TEAM_ID`, `APPLE_PASS_TYPE_ID`, `APPLE_PASS_CERT_PEM_B64`, `APPLE_PASS_KEY_PEM_B64`, `APPLE_PASS_KEY_PASSPHRASE`, `APPLE_WWDR_PEM_B64`
- **NOT** `INSTAGRAM_ACCESS_TOKEN` (removed — comes from Supabase now)

### Vercel (Production + Preview)

Same set as `.env.local` (minus dev-only vars). `SUPABASE_SERVICE_ROLE_KEY` flagged Sensitive.

---

## Key file paths

```
C:\Projects\ok-corral-site\
├── .env.local                        # gitignored
├── vercel.json                       # cron schedule
├── wallet-certs\                     # gitignored, Apple cert working dir
├── brand\                            # master brand assets (PDF + red monogram variants + README)
├── scripts\
│   ├── ascii-seed.py                 # idempotent seed.sql ASCII-ifier
│   ├── export-poster.ts              # Playwright PNG export pipeline
│   └── resize-assets.mjs             # in-place photo resizer (see Images)
├── supabase\
│   ├── seed.sql                      # pure 7-bit ASCII
│   └── migrations\                  # 0001..0017, listed under Migrations above
├── public\
│   ├── favicon.ico + icon.png + apple-icon.png + icon-192.png + icon-512.png
│   ├── manifest.json
│   ├── poster-exports\dustin-gaspard\  # 2x print PNG + IG PNG + README
│   └── assets\
│       ├── wallet\                   # OK monogram for .pkpass (icon + logo, 1x/2x/3x)
│       ├── posters\                  # dustin-gaspard.jpg + dustin-gaspard-qr.svg
│       ├── menu-board\               # old-fashioned-black.png (lossless master) + .webp (near-lossless, what the board loads): default Cocktail of the Month art, on pure black
│       └── gallery\                  # site photos + event poster thumbs
└── src\
    ├── middleware.ts                 # gates /admin/* on the corral_admin cookie
    ├── app\
    │   ├── layout.tsx                # Metadata: icons + manifest wiring
    │   ├── page.tsx                  # home → fetchAll() → ClientShell
    │   ├── menu-board\               # the TV board (BoardScreen.tsx, shared with /admin/menu/preview) + its overflow guard; column 1 = Cocktail of the Month; BoardRotation.tsx + board-data.ts = the Shows / Every Week screens
    │   ├── tickets\success\          # Stripe return page (shows no codes)
    │   ├── privacy\ + terms\          # legal pages (§16), framed by components/LegalPage.tsx
    │   ├── admin\
    │   │   ├── page.tsx              # dashboard: summary, the four links, "TV board" switches (TvScreens.tsx + use-tv-screens.ts, also on /admin/menu)
    │   │   ├── login\
    │   │   ├── menu\                 # drinks editor + Cocktail of the Month card (CocktailCard.tsx) + TV board status/preview (TvBoard.tsx, preview\)
    │   │   ├── events\               # events editor + poster upload
    │   │   ├── tickets\              # sales + will-call sheet
    │   │   └── door\                 # scanner PWA: page + DoorClient + DoorPwa
    │   │       ├── manifest.webmanifest\route.ts
    │   │       └── sw.js\route.ts    # Service-Worker-Allowed: /admin/door
    │   ├── card\                     # Corral Rewards landing + .pkpass API
    │   │   ├── page.tsx
    │   │   ├── CardClient.tsx        # CartProvider wrapper + inner content
    │   │   └── card.module.css       # Phase 4A landing; local @keyframes fade-up
    │   ├── poster\dustin-gaspard\
    │   │   ├── page.tsx + PosterScaler.tsx + poster.module.css  (1080×1800 print)
    │   │   └── instagram\
    │   │       └── page.tsx + InstagramPosterScaler.tsx + poster-instagram.module.css  (1080×1350)
    │   └── api\
    │       ├── card\pass\route.ts    # wallet pass generator (force-dynamic, nodejs runtime)
    │       ├── checkout\route.ts     # Stripe Checkout Sessions (merch + gift cards)
    │       ├── stripe\webhook\       # merch AND tickets, branched on metadata.kind
    │       ├── tickets\              # checkout + availability
    │       ├── admin\                # drinks, cocktail, tv-rotation, events(+sales,poster), door(manifest,scan,sale), login, logout
    │       ├── booking-notify\route.ts
    │       └── cron\refresh-instagram-token\route.ts
    ├── components\
    │   ├── Hero.tsx + Hero.module.css
    │   ├── Marquee.tsx + Marquee.module.css   # @keyframes local
    │   ├── InstagramStrip.tsx
    │   ├── Events.tsx                # parseEventDate, linkify, YouTube embed
    │   ├── PassMockup.tsx + PassMockup.module.css  # tier-themed, share QR modal via createPortal
    │   ├── CardDebugOverlay.tsx      # ?debug=1 diagnostic overlay
    │   ├── SocialIcons.tsx
    │   ├── StripeReturnHandler.tsx
    │   ├── ImageOrPlaceholder.tsx
    │   ├── PosterImage.tsx           # every event/weekly poster: box from its known pixel size
    │   ├── LegalPage.tsx             # frame for /privacy and /terms
    │   ├── ScrollSetup.tsx           # root layout: first-load #hash landing, then turns smooth scrolling on
    │   └── ClientShell.tsx
    └── lib\
        ├── data.ts                   # BRAND (incl. THE phone number -- every page, email, JSON-LD and the Wallet pass read it), feature flags. NO drinks/events/recurring arrays — those live in Supabase
        ├── events.ts                 # venue-day rules: filterUpcomingEvents, isEventUpcoming
        ├── recurring.ts              # weekly specials: days, time format/parse, THE order
        ├── tv-board.ts               # TV rotation: BOARD_TIMINGS, selectTvShows (which shows are on the TV), weekly order from today, ticket-page URL, readability cutoff
        ├── tv-rotation.ts            # the TV's screen switches: site_settings key tv_rotation, missing = both on (§12, §15)
        ├── legal.ts                  # effective dates for /privacy + /terms, Stripe checkout terms line
        ├── poster-size.ts            # server-side poster header read (image-size), memoised
        ├── cocktail-of-month.ts      # the board's feature: setting key, default, rules (§12)
        ├── drink-display.ts          # where a drink's short line / description show, per category (§15)
        ├── drink-categories.ts       # THE homepage drink tab order (§8); the TV uses COLUMN_MAP (§12)
        ├── tickets\                  # codes, complete (issuance), occupancy (THE count), door, manifest, scan, emails
        ├── admin\                    # drinks-repo, events-repo, recurring-repo, cocktail-repo, poster-upload, session/guard, image-resize, rate-limit
        ├── supabase.ts               # getSupabase() + getServiceSupabase()
        ├── queries.ts                # fetchAll() + unmojibake()
        ├── instagram.ts              # token reader + media fetcher
        ├── cart.tsx                  # CartProvider with clearedRef
        ├── ics.ts                    # RFC 5545 .ics generator
        ├── share.ts                  # shareOrCopy()
        └── rewards\                  # tiers, builder, signer for Apple Wallet
```

---

## Outstanding / next session candidates

### 🪧 Printable QR code artwork for in-bar enrollment
Saloon-aesthetic table tents, coasters, door decals featuring the enrollment QR code. The red-on-cream-rounded monogram in `/brand/` could anchor these.

### 💳 Phase 2 Corral Rewards: Square Loyalty wiring
All generated passes hardcode `points: 0`. Phase 2 wires Square Loyalty API → `buildPass()` so passes show real customer point balance. Requires Square API setup + webhooks.

### 📡 Phase 3 Corral Rewards: pass push updates
`webServiceURL` is placeholder. Phase 3 implements Apple's push API so passes update when points change without re-downloading.

### 🍻 Stripe live mode — now the blocker for selling tickets
Still test mode, which means **no real ticket can be sold yet**. Activate when the bank account is ready, then re-verify the webhook against the live endpoint secret before announcing a show. Once live: flip `SHOW_MERCH = true` after product photos (merch-launch checklist: Terms gaps and the Klarna switch in §16), `SHOW_GIFT_CARDS = true` to relaunch gift cards.

### 🖼️ Apple Wallet strip image
`pass-signer.ts` is wired to pick up `strip.png` + `@2x` + `@3x` from `public/assets/wallet/` if they exist. Currently no strip — would meaningfully upgrade the pass visual but needs designer attention (a bad strip looks cheap, a good one is the highest-leverage pass upgrade Wallet allows).

### 🐎 Vestaboard hero experiment (declined, archived)
Vestaboard-style animated marquee hero with flip cards. Branch `hero-vestaboard` deleted. Concept worked technically but felt more "boardwalk attraction" than "moody saloon."

---

## Brady's working preferences

- Slow-and-safe pacing on multi-step builds (one step at a time, verify each)
- Wants gap-free terminal commands with full strings (no placeholders to fill in)
- Strongly prefers seeing/testing builds locally before production deploy
- Comfortable trashing experiments cleanly via branch deletion
- Uses Claude Code as primary implementation tool, Claude chat for architecture and diagnostics
- For visual / layout work: render in a browser and verify before claiming done. Math + measurements alone aren't enough — iOS rendering quirks have bitten multiple times.
- For UI changes that span desktop + mobile, verify both viewports explicitly.
- Other active projects: prediction market trading bot (EU EC2, Polymarket repricing), "Wrapped" iOS app (HealthKit), "It's 5 O'Clock Somewhere" social drinking app (Expo + Supabase), AutoLink automotive parts platform (Next.js 15)

---

## Notes / gotchas

- **A Next route module may only export handlers and a fixed config set.** Exporting a plain const or helper from `route.ts` fails the build with a confusing type error. Hit three times — put shared values in a `lib/` module instead.
- **CSS Modules resolve a missing class to `undefined`.** Deleting a rule that JSX still references does NOT fail the build; the element just loses its styling silently. After removing CSS, grep for every class the file used to define.
- **PowerShell quirks:** No `-SkipHttpErrorCheck` flag (5.1 limitation). Long sessions sometimes suppress earlier `Write-Output` lines and only echo the last one — use `Out-File` + `notepad` for reliable multi-line output. `System.Net.Http` assembly drops out of session after time/restarts; reload with `Add-Type -AssemblyName System.Net.Http`.
- **Git line endings:** Windows shows `LF will be replaced by CRLF` warnings on commit — harmless.
- **Next.js ISR cache:** Hard refresh (Ctrl+Shift+R) + DevTools "Disable cache" needed to bust caching during dev. `Remove-Item -Recurse -Force .next` for full purge.
- **Instagram tokens:** Use Instagram Login flow (not Facebook Login). The Facebook Login path had unexplained "system error" 400s. Instagram Login generates long-lived tokens directly from dashboard.
- **Supabase service-role key:** Bypasses all RLS. Never expose to client code. Only used in server-side routes and the cron handler.
- **TZ bug to avoid:** `new Date('2026-06-25')` parses as UTC midnight, `getDate()` returns local day = 24 in PST. Use `parseEventDate()` helper.
- **iframe aspect ratio:** Don't use CSS `aspect-ratio` on a wrapper containing an iframe — iframe's 300×150 intrinsic size breaks it. Use the `padding-bottom: 56.25%` (or `45%`) trick with `position: absolute; inset: 0` on the iframe.
- **CartProvider scope:** `Topbar` consumes `useCart()`. Any route mounting `Topbar` must be wrapped in `CartProvider`.
- **AgeGate centering is locked:** After 4 iterations the only layout that worked across desktop Chrome + iOS Safari is bare `position: fixed; inset: 0; display: grid; place-items: center` with a single `.inner` wrapper. Don't refactor.
- **CSS Modules + `@keyframes`:** A `@keyframes` block in `globals.css` cannot be referenced by name from inside a CSS module — the module loader hashes the animation-name reference but not the global keyframes block, so the animation never runs. Solution: declare `@keyframes` LOCALLY inside the same module file. Re-hit twice — once on Marquee, once on the ranks ladder fade-up.
- **`filter` flattens preserve-3d:** Per CSS spec, applying any `filter` to a `transform-style: preserve-3d` element flattens its 3D rendering context. Children render in 2D; `backface-visibility: hidden` becomes a no-op. This was the iOS mirrored-flip bug. Don't put a `filter` on `.card` (or any 3D-context root).
- **Browser-fixed elements inside transformed ancestors:** A `position: fixed` descendant of a transformed element is positioned relative to the transformed ancestor, NOT the viewport. To make a true viewport-fixed modal, render it via `createPortal(jsx, document.body)`.
- **iOS Safari `100vh` vs `innerHeight`:** On iOS Safari, `100vh` is the full viewport (with address bar hidden) while `window.innerHeight` is the visible area (with bar showing). Use `100svh` for the conservative value, and measure `stage.clientHeight` alongside `innerHeight` in scaling code. Re-fit on `visualViewport.resize` so the layout adapts when the bar collapses.
- **Windows file-handle locks after Sharp/Node:** When using a temp `tmp/` directory for image-generation scripts, Node sometimes holds the directory open briefly after the script exits. `rm -rf tmp` may fail with EBUSY; a 2-3 second sleep and retry clears it.
- **next/font Google Fonts warnings:** `IM Fell English` and `IM Fell English SC` log "Failed to find font override values" warnings on every build. Cosmetic — fonts render fine. Don't bother chasing them.
- **Hover only with a real pointer.** iOS keeps `:hover` on the last thing tapped, so any `:hover` rule that moves, recolours or resizes something sticks on a phone (the menu drawer left VISIT orange and shifted). Put such rules inside `@media (hover: hover) and (pointer: fine)`, and give keyboard users a `:focus-visible` equivalent where it matters. The `Topbar` nav/socials and the `ProgressRail` dots are guarded too (an iPad in landscape gets both), with `:focus-visible` twins. Deliberately left unguarded (November 2026): close buttons of overlays (they unmount, so nothing is left to stick), card-page tier chips (hover = their active style), and `PassMockup`'s 3D tilt/flip/QR hover -- the iOS flip was verified on a device with that hover applied, so changing it needs a device re-test.
- **Percentage `max-width`/`max-height` on an image inside a grid frame sized by `aspect-ratio` does not work** -- both engines ignore the percentage height (the grid area's height is not definite), and WebKit can resolve the percentage width against a stale width. This is what broke event posters in November 2026. Size images from their known pixel size instead (`PosterImage`).
- **`.expand { animation: fade-up }` in `Events.module.css` never runs** -- the CSS Modules keyframes trap again (the name is hashed, the keyframes live in `globals.css`). The panel simply appears. Harmless, but if it is ever "fixed", it animates `transform`, which moves bounding rects during the first 400ms -- measure after it.
- **The film grain (`body::before`, z 9999) sits above every fixed element on the site** except the AgeGate (10000). Nothing may be raised above 9999 to escape it: a raised element paints over the Topbar and every overlay. If an element ever must be grain-free, cut a mask hole in `body::before` where it is visible (git history has a worked version, removed with the only element that used it).
- **Never fade the FOUC reveal in.** The inline head style hides `<body>` (opacity 0) until styles load; the reveal must be instant. WebKit does not render a page that has painted nothing, and a transition only advances on rendered frames, so `transition: opacity` from 0 never started: with any image still loading the page stayed invisible -- and requestAnimationFrame, ResizeObserver and hash landing all stalled -- until window.load (measured November 2026; the old "WebKit harness quirks" -- fonts.ready never resolving, deferred smooth anchor scrolls -- were this). Measured with every image held 8s: first visible text in WebKit at 8.1s with the fade (the moment the images finished), 0.75-0.85s without it. Any reveal effect on `<body>` -- a fade, a transform, an animation -- brings it back.
- **Don't trust math alone for visual layout fixes:** Multiple commits in the poster history had correct math but wrong visual results because of subpixel rounding, scaled rendering, or constraint conflicts. Always render and visually verify; ideally also measure the actual rendered geometry via DOM bounding rects.
