<p align="center">
  <img src="apps/web/public/brand/logo.png" alt="banglarmokh logo" width="200" />
</p>

# banglarmokh

A mobile-first social app for the **Bangla community in Portugal**. People ask questions, help each other, share stories, make friends, join groups and chat. They can also find **jobs** and **services**, and build a Portuguese **CV** in one tap. The app speaks **Bangla, English and Portuguese**.

> **Status:** it runs fully on your computer, with demo data. It is **not ready for the public yet**: read [Before you go live](#before-you-go-live) first. The most important item is to **test the SMS sender with real phones** (Portugal and Bangladesh): the code for it is in, but it has only been tested with a fake Twilio, never with a real account.

## What is inside

| Part | Folder | Made with |
|---|---|---|
| Web app (all the screens) | `apps/web` | React 19, TypeScript, Vite, Tailwind CSS 4 |
| API (the server) | `apps/api` | Node.js 22, Fastify 5, TypeScript |
| Shared types and rules | `packages/contracts` | zod |
| Database | `apps/api/src/db` | SQLite now, PostgreSQL later ([docs/DATABASE.md](docs/DATABASE.md)) |

**Screens:** welcome, login with phone and code, profile setup, feed, help questions with answers, **search** (one page for posts, people, groups, jobs and services, and the page of a **#tag**), post (with up to 10 photos or one video, and a **preview** before posting; a video fills a tall box, plays by itself without sound when you can see most of it — on Wi-Fi by default, never in Data saver — one at a time, with one sound button and a thin progress line; **Settings → Videos** lets each person choose Wi-Fi only, Always or Never) and reply (**comments can have replies**, the **Comment** button opens only the comments, and typing **@** lists the people who can see the post so you can tag one; **Settings → Mentions** says who may alert you), **share a post** (copy the link, the phone's share menu, or send it in a chat), chats and group chats, group info, friends and requests, groups, profile and edit profile, notifications, settings, stories (create and view), a short **Safety** page about scams, report, and the call screens (incoming, voice, video, group).

**Tags and search:** a post has up to 5 **tags** (#room, #nif, #aima, #job ...), in Bangla, English or Portuguese. A help question needs at least one, so helpers can find it. Photos are shrunk on the phone and sent as soon as they are picked, so posting is fast, and a warning says not to show passports, residence cards, tax or bank papers in a photo. **Search** has tabs (Top, Posts, People, Groups, Jobs, Services) and a Filters sheet that says "Show 42 posts" before anything changes. Everything is kept in the address, so Back, a reload and a shared link show the same result. **#room** opens the page of that tag, with a Report button. The start of the page shows tags that different people used lately. **Recent searches stay on the phone only** and are cleared at log out. Search only shows what the person may see (never a private group, never a friends-only post of a stranger), one letter never searches, and the server never writes search words in its log.

**Jobs and services:** a job list with search, filters, details, apply with your CV, public questions and answers, and a message to the employer. An **employer portal** to create a company, post jobs, answer questions and manage applicants (new, seen, interview, hired, not selected). A service list (electrician, cleaner, driver ...), booking a day and a time, **My bookings** and **My services** with accept, decline, finish, cancel and a star rating. A **one-click Portuguese CV** (live preview, save, print as PDF) on the profile. Payments (verified badge, Pro, boost a job) are only a **"coming soon" screen** for now. How scams are kept out is in [docs/SECURITY.md](docs/SECURITY.md#4-jobs-services-and-bookings-the-marketplace).

**Checks and papers (all switched OFF until you are ready):** a person can keep papers in a **locked box** (residence permit, NIF, NISS, passport; a photo is re-drawn and locked, a number is kept only as a hash and its last 3 characters), do an **ID check** (a selfie and a photo of the passport or residence card, looked at by a trained person of your team; the photos are deleted 30 days after the decision), and ask a former boss for a **reference** with one text message (the boss answers on a page with no login). A company shows **"Verified"** only when its five checks (NIPC, commercial registry, tax, social security, owner ID) are good; an agency also shows its licence and the open fee complaints, and three fee reports from different accounts suspend its page until your team looks. A company asks an applicant for the papers **a job lists**; the worker chooses what to show and for how long; the company sees a **marked copy** (its name and the day are drawn on it) through a link that works 5 minutes and one look, and the worker can read every look. The team works on one screen, `/staff` (English only, password and authenticator code, every action written in a log). Each of these four parts has its own switch (`FEATURE_VERIFICATION`, `FEATURE_PRIVATE_DOCUMENTS`, `FEATURE_COMPANY_CHECKS`, `FEATURE_REFERENCES`); a switched-off part has no buttons in the app and no routes on the server. What protects people, what is not solved, and the order to switch them on are in [docs/SECURITY.md](docs/SECURITY.md#10-papers-id-checks-the-checking-team-company-checks-and-references).

**Look:** every screen follows the **"Culture bg" design** (flat white cards on a soft grey page, deep green and coral red, thin line icons, Plus Jakarta Sans and Hind Siliguri fonts). There is one bar, at the bottom, with five buttons: **Home, Community, Chat, Jobs, Services**. **Community** holds Friends and Groups together. The top of the home screen is one thin row (logo, search, bell, your photo) that folds away while you scroll down. Home shows the post box first, then a row of tall story cards, then one short line that warns about scams (with a link to the Safety page), then the posts. The post box, the groups and friends strip, the post cards and the tags use Facebook's standard box shapes, in the app's own green. Where we chose a different value than the design, and why, is listed in **[docs/DESIGN.md](docs/DESIGN.md)**. The logo is in `apps/web/public/brand`. Credit for the icons and fonts is in [third-party-notices.txt](apps/web/public/third-party-notices.txt).

## Start in 5 minutes

You need **Node.js 22 or newer**.

```bash
npm install
cp apps/api/.env.example apps/api/.env     # the default values are fine for your computer
npm run db:migrate                         # creates the database tables
npm run seed                               # optional: demo people, posts, groups, chats, stories
npm run dev                                # API on :4000 and web app on :5173
```

Open <http://localhost:5173>. Log in with the demo number **912 000 001** (Portugal, +351). On your computer the app shows the 6-digit code on the screen with a **Fill it in** button, so you do not need an SMS. The demo people have the numbers 912 000 001 to 912 000 010. The seed also makes two demo companies, some jobs and some services. **Everything in the demo data is invented.**

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | API and web app together, both reload when you save a file |
| `npm test` | all automatic tests (web and API) |
| `npm run test:e2e` | **browser tests:** a real Chrome opens the real app on a phone-size screen (starts its own API and web app on ports 4100 and 5273, with fresh demo data). Run `npx playwright install chromium` once before the first run. This is the **normal install: every switch is off** |
| `npm run test:e2e:features` | the same browser tests with **all four switches ON** (and a fresh locked folder, a master key and two team accounts made for the test): ID check, team login, company checks, papers and marked copies, references, and the layout of every new screen |
| `npm run staff:create`, `staff:list`, `staff:disable`, `staff:reset`, `staff:maintenance`, `staff:verify-company` (add `-w @banglarmokh/api`) | the checking team's accounts and the hourly clean-up by hand. Team accounts are made **only here**, never through the website (see [docs/SECURITY.md](docs/SECURITY.md#10-papers-id-checks-the-checking-team-company-checks-and-references)) |
| `npm run typecheck` | checks the TypeScript types of everything |
| `npm run build` | production build: `apps/api/dist` and `apps/web/dist` |
| `npm run db:migrate` | creates or updates the database tables |
| `npm run seed` | demo data (refuses to run in production) |
| `npm run db:copy -- --from sqlite:... --to postgres://...` | one-time copy of the data when you switch to PostgreSQL |
| `npm run staff:cleanup-uploads -w @banglarmokh/api -- [--dry-run] [--hours=N]` | **staff only:** removes photos and videos that were uploaded but never used in anything (the server also does it by itself every hour). `--dry-run` only counts |
| `npm run staff:verify-company -w @banglarmokh/api -- <company-id> [--remove]` | **staff only:** gives a company the green Verified check, or takes it away (there is no web route for this on purpose) |

**Tests:** 1,428 automatic tests (985 for the web app, 443 for the API), plus 1 API check that runs only on PostgreSQL. The web tests cover link safety, file checks, the API client (token refresh), route guards, login, stories, calls, translations, and the jobs, services, bookings, employer portal, CV, share and report screens, and the post card, photo grid, comments with replies, create-post with preview, the pop-up sheets, the one bottom bar, the home header that folds away while you scroll, the Community screen and its old addresses, the story row, the home feed and the Safety page, the video box, auto-play rules, the thin progress line and the video player, and the tight comment rows, the grey loading shapes, the @name picker (typing, keys, how places move while you edit) and the **Alerts when someone mentions me** setting, and the profile (the Work & CV tab, Edit profile with the work card), the CV page with its live preview, the share pop-up and the one-page paper, the public page of a private CV link, and the QR page. The API tests cover login, posts, chats, friends, groups, stories, reports, uploads, @mentions, jobs, services, bookings and the security rules around them.

**Browser tests** (`apps/web/e2e`, Playwright): the tests above run without a browser. These run in a real Chrome, on a 390 × 844 phone screen and on smaller ones (360 and 320 px), in English, Bangla and Portuguese. They click through the real app and check what a person would see: the bottom bar, Community and the old addresses, the order on Home, the Safety page, and that the bar words never touch and nothing scrolls sideways. The video tests make real videos with ffmpeg and check the tall 4:5 box, that a video starts by itself without sound and only one plays at a time, that the sound button stays on for the next video, Data saver, the **Auto-play videos** setting (Wi-Fi only / Always / Never), the player, and that the server removed the GPS place from the stored file. The comment tests check, on real screens, that a comment is 66 px tall (92 px with "View 1 reply") with 4 px between comments, that every small word (Helpful, Reply, Report) has a 44 px tap area that never overlaps another one, that grey shapes show while comments load (and stay still when the phone asks for less movement), the whole @name flow (list, tap, link, one alert, keyboard, friends-only posts) and the Settings choice. The profile tests (12) fill in a profile, make the CV in three languages, check that the PDF is **one A4 page** with no app on it, share a private link and open it in a second window **with no login**, stop sharing, open the QR page, make a new QR code (the old one stops working), and check what a stranger and a friend can see. **With the switches ON** (`npm run test:e2e:features`): a person sends an ID check, a team member logs in on `/staff` in another window with a real 6-digit code (a wrong code gives the same plain answer, the login is kept in memory only, a photo is fetched only when tapped) and approves it, and the tick appears; a refusal needs a reason that the person reads as plain text; a person adds and removes a NIF; a company sends its five checks, becomes **Verified**, lists what a job needs, asks the applicant for papers, the worker allows them (the number stays hidden by default), the company opens the **marked copy** (a viewer that cannot be dragged or right-clicked) and the worker sees the list of looks and ends the share; a former boss answers a reference at 320 px in three languages with no login and the link dies after the answer; and every new screen and sheet fits 390, 360 and 320 px in English, Bangla and Portuguese with no word cut and no sideways scroll. **With the switches OFF** (the normal install): the profile and company screens show nothing about the new parts, a company page does not exist, and the server answers "not found" to every one of their routes. To use a Chrome you already have, set `E2E_CHROME_PATH` to its file (and `E2E_NO_SANDBOX=1` when Chrome refuses to start as root in a container).

```bash
# Run the SAME API tests on PostgreSQL (needs a PostgreSQL server):
TEST_DATABASE_URL=postgres://user:password@localhost:5432/postgres npm test -w @banglarmokh/api
```

## Folder map

```
apps/api/src
  modules/      one folder per feature (auth, users, posts, chats, friends, groups, stories, uploads, reports, notifications,
                jobs, companies, services, bookings, cv, profile, tags, search, trust). `profile/` is the work card, work history, training, private CV links and the QR page. `trust/` is the papers box, ID checks, company checks, references and the team screen (every part has its own switch). `marketplace/` holds what jobs and services share (scam checks, safe answers)
  db/sql/       the ONLY place that knows which database is used (connection.ts, migrations.ts, repos/)
  providers/    things you can swap: sms.ts (login codes and reference texts), storage.ts (uploaded files), vault.ts (locked photos of papers)
  plugins/      security headers, CORS, rate limits, login check
apps/web/src
  screens/      one folder per area (auth, feed, search, community, safety, chats, friends, groups, profile, cv, stories, calls, jobs, services, bookings, company, trust, staff ...). `community/` is the screen that holds `friends/` and `groups/` as its two sides
  components/   buttons, sheets, layout (the thin home header, and the one five-button bottom bar), market/ (parts for jobs and services), post/ (post card, photo grid, preview, share sheet), comments/ (the comment list and the comments panel), the logo
  lib/          API client, session, links, upload checks, formatting
  i18n/         texts in English, Bangla and Portuguese
packages/contracts   the shapes of every request and answer (shared by web and API)
docs/                DATABASE.md, SECURITY.md, DESIGN.md, brand/ (logo source and the script that makes the logo files)
```

## Development mode and production mode

One setting, `NODE_ENV` in `apps/api/.env`, is the **mode switch**. **`development` is the default**: if the line is missing, you are in development mode.

| | `development` (default, for your computer) | `production` (for the real website) |
|---|---|---|
| "Too many requests" limiter | **OFF**, so reloading and logging in again and again never blocks you | **Always ON** |
| Asking for a new login code | At once (with `SMS_PROVIDER=console`, which sends no real SMS) | 60 seconds apart, 5 an hour |
| Login code on the screen | Yes (`DEV_OTP_ECHO=true`) | Never. The server will not start with it on |
| A phone on your Wi-Fi (`http://192.168.x.x:5173`) keeps its login | Yes | Only the addresses in `CORS_ORIGINS` |
| Secret, real SMS sender, `https://` | Not needed | **Needed**. The server refuses to start without them |

The server prints the mode in its first line, for example `MODE: development (the default, made for testing on your computer). Rate limit OFF. ...`. To try the limiter on your computer, add `DEV_RATE_LIMIT=true`. An old `RATE_LIMIT=true` line in your own `.env` is not needed any more: in development mode it does nothing.

**A login lasts 10 days at most.** The 10 days are counted from the moment the person typed the SMS code. While they last, a reload, a closed tab or a restarted browser keeps the person logged in (a cookie that JavaScript cannot read, and a token that is renewed at every start and used only once). After 10 days, even for a person who opens the app every day, a new code is needed. `REFRESH_TOKEN_TTL_DAYS` can make it shorter, never longer than 10.

## Settings (environment variables)

The full list with comments is in `apps/api/.env.example`. The important ones:

| Name | Meaning |
|---|---|
| `NODE_ENV` | **The mode switch.** `development` (default) or `production`. See [Development mode and production mode](#development-mode-and-production-mode) |
| `DEV_RATE_LIMIT` | development mode only: `true` switches the "Too many requests" limiter ON, to try how it feels (default `false`) |
| `REFRESH_TOKEN_TTL_DAYS` | how long a login lasts, from the SMS code: 1 to 10 days (default and highest: 10) |
| `DATABASE_URL` | `sqlite:./data/banglarmokh.db` now. Later `postgres://user:password@host:5432/banglarmokh` |
| `APP_SECRET` | one long random secret (32+ characters). **Required in production. Never change it later** (see [docs/DATABASE.md](docs/DATABASE.md)) |
| `CORS_ORIGINS` | the exact web address(es) allowed to call the API |
| `TRUST_PROXY` | `true` only when the API runs behind your own proxy |
| `UPLOAD_DIR` | where photos, videos and voice messages are saved |
| `FFMPEG_PATH`, `FFPROBE_PATH` | where the `ffmpeg` and `ffprobe` programs are (default: found on the PATH). **Videos need them**: the server measures every video and removes hidden data (GPS place, phone model). Without them the API refuses videos |
| `SMS_PROVIDER` | `console` (development: prints the code) or `twilio` (sends a real SMS). **Production needs `twilio`**: the API refuses to start with `console`, because nobody could log in |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | the Twilio account and the sender (a phone number, a sender name, or `TWILIO_MESSAGING_SERVICE_SID` instead). Only Portugal and Bangladesh numbers are served |
| `SMS_DAILY_LIMIT` | the most login codes the whole app sends in 24 hours (default 500). The log warns at 80% and shows an error at 100%, and then no more codes are sent until the number drops |
| `TAG_BLOCKLIST` | more words that can never be a tag (comma-separated), on top of the built-in list |
| `UPLOAD_CLEANUP_HOURS` | photos and videos that nobody used are removed after this many hours (default 24, `0` = never) |
| `FEATURE_VERIFICATION`, `FEATURE_PRIVATE_DOCUMENTS`, `FEATURE_COMPANY_CHECKS`, `FEATURE_REFERENCES` | switches for the parts that need trained people and legal papers first. **All four are `false` and must stay `false` until those are ready** (see the checklist in [docs/SECURITY.md](docs/SECURITY.md#10-papers-id-checks-the-checking-team-company-checks-and-references)) |
| `PRIVATE_FILES_KEY`, `PRIVATE_DIR` | the master key (32 random bytes: `openssl rand -base64 32`; **not** the same as `APP_SECRET`; never change it by hand) and the folder where locked photos are kept (**not** inside `UPLOAD_DIR`). Needed when `FEATURE_PRIVATE_DOCUMENTS`, `FEATURE_VERIFICATION` or `FEATURE_COMPANY_CHECKS` is on: the API refuses to start without the key |
| `PUBLIC_WEB_URL` | your public web address (`https://…` in production), used for the link in a reference text message. Needed when `FEATURE_REFERENCES` is on (it falls back to the first `CORS_ORIGINS` address) |
| `DEV_OTP_ECHO` | development only: shows the login code on screen. The API refuses to start in production with this on |

Make a secret: `openssl rand -base64 48`

## Switching to PostgreSQL later

Only the address changes. In short:

```bash
# 1. create an empty database, 2. put its address in apps/api/.env:
DATABASE_URL=postgres://banglarmokh:password@localhost:5432/banglarmokh
# 3. create the tables:
npm run db:migrate
# 4. (only if you already have people in SQLite) copy them:
npm run db:copy -- --from sqlite:./apps/api/data/banglarmokh.db --to postgres://banglarmokh:password@localhost:5432/banglarmokh
```

This was tested: the complete API test suite passes on SQLite and on PostgreSQL 16 with no code change, and the copy tool was run on the demo database. Details, backup steps and a checklist are in **[docs/DATABASE.md](docs/DATABASE.md)**.

## Security

The login, the API, the uploads and the web app each have their own protections, and every item is listed with how to check it in **[docs/SECURITY.md](docs/SECURITY.md)**. The short version: phone numbers are stored only as a keyed hash, login codes are stored as a hash and allow 5 tries, the login token lives in memory only, the refresh cookie is `httpOnly` and a login lasts 10 days at most, the production web page has a strict Content-Security-Policy, uploads are checked by their real file type and photos are re-encoded, and the API refuses to start in production with unsafe settings. `npm audit` reports 0 known vulnerabilities.

## Before you go live

These are real gaps, not details. Please do them before you invite people.

1. **SMS sender (blocker until tested).** A Twilio sender is in (`apps/api/src/providers/sms.ts`): set `SMS_PROVIDER=twilio` and the `TWILIO_*` settings. In production the API refuses to start with the development sender, because it sends nothing. **Test it with real phones in Portugal and Bangladesh** before you invite people (Bangladesh often needs a registered sender name). In your Twilio account also set a **spending limit and an alert**; the app adds its own daily limit (`SMS_DAILY_LIMIT`) and writes a warning to the log at 80%. To use another company (Vonage, AWS SNS ...), add one class next to `TwilioSms` and choose it in `buildSms()`.
2. **HTTPS and one domain.** Put the web app and the API behind the same domain (a proxy that sends `/v1` and `/uploads` to the API). Set `TRUST_PROXY=true`. An example server config with all security headers is in [docs/SECURITY.md](docs/SECURITY.md).
3. **Secrets and the mode.** Set `NODE_ENV=production` on the live server (development is the default, and it switches the safety limits off), and check that its first log line says `MODE: production`. Set `APP_SECRET` once and keep it safe. Use a database user that is not a superuser.
4. **Moderation.** There is no admin screen. A post, a job or a service is hidden automatically after 3 reports from trusted accounts, but a person must still look at every report. Jobs, services and the chats that start from them are the places where scammers will try first, so plan who reads reports, and how fast.
5. **Terms and Privacy Policy.** The welcome screen mentions them, but the pages do not exist yet. Write them before launch (the app handles personal data of people in the EU, so GDPR applies).
6. **Delete account** works at once for the person: the name and phone link are removed, all logins end, uploaded files are deleted, and the work history, training, CV links, QR code, companies, jobs, services, applications, questions and bookings are erased. Posts, replies, stories and messages are only marked as deleted for now. A job that erases them for good after a waiting time is still to be written.
7. **Backups** of the database and of the `UPLOAD_DIR` folder, and a restore test.
8. **Translations.** The Bangla and Portuguese texts were drafted by an AI assistant and have **not** been reviewed by native speakers. Please have them checked, especially the safety and privacy texts and the job and service texts.
9. **Green check on companies.** A company gets the green Verified check only when **your staff** run `npm run staff:verify-company -w @banglarmokh/api -- <company-id>` after checking its papers (for example the NIPC and a call to the company). Nothing in the app can give this check, and paying cannot buy it. Write down how your staff decide. When `FEATURE_COMPANY_CHECKS` is on, the five checks are decided in the team screen (`/staff`) and this manual command is switched off.
10. **Payments are off.** Boosting a job opens a "coming soon" screen with no card or MB WAY form (there is no way to buy a badge or a tick). Do not switch real payments on before you have a payment provider, a signed webhook check, and your terms.

11. **Videos need ffmpeg.** Install `ffmpeg` (it includes `ffprobe`) on the API server. After you update, run `npm run staff:backfill-videos -w @banglarmokh/api -- --dry-run`, then without `--dry-run`: it measures the old videos and removes their hidden data. **Back up `UPLOAD_DIR` first**, because cleaned files replace the old ones (same name, same link).

12. **Tags and search.** Read the tag reports yourself at the start: a tag with 3 reports from trusted accounts hides itself, but staff should look at what people report. Add words to `TAG_BLOCKLIST` when you see new scam words (fake visas, fake papers). Check that the hourly clean-up of unused photos runs (`npm run staff:cleanup-uploads -- --dry-run` shows what it would remove).

13. **Private CV links, QR pages, reference links and marked copies.** The address of a shared CV (`/c/…`, `/v/…`), of a reference text message (`/r/…`), the `/v1/public/…` calls behind them and `/v1/companies/mine/private-view/…` (the marked copy of a paper) hold a secret. **Your web host must not write those addresses into its access log**, and must send `X-Robots-Tag: noindex, nofollow, noarchive` for the pages (and for `/staff`). The nginx example in [docs/SECURITY.md](docs/SECURITY.md) does both. Also tell people in the Privacy Policy what a private link shows, who can open it and how to stop it.

14. **Checks and papers (switched off).** Do not switch on the ID check, the papers box, the company checks or the references until the checklist "Before you switch on the checks and papers" in [docs/SECURITY.md](docs/SECURITY.md#go-live-checklist) is ticked: the master key and its separate backup, the locked folder, a font for the marked copy, a trained team with their own accounts, a written way to decide and to say sorry, the lawyer's reading of the privacy policy (photos of ID papers, 30 days, sealed numbers, references), and a real SMS test. Switch them on **one at a time**, in the order written there. People are the weak point of these parts: no program can tell a good forgery from a real paper.

## Known limits

- **Calls are a preview.** The call screens look like the design, but there is no real call: the app never asks for the camera or the microphone and sends nothing. Every call screen says so. A real call needs WebRTC and a signalling server.
- Chat uses short polling (every 4 seconds), not websockets. There is no typing indicator.
- Uploaded files are public by their long, unguessable address (so a photo in a friends-only or group post can be opened by anyone who has its link; signed links are a later step). Photos and videos that nobody used are removed after `UPLOAD_CLEANUP_HOURS` (24 hours by default). Videos are measured and copied clean with ffmpeg (hidden data removed, no re-encoding), so a server needs `ffmpeg` and `ffprobe`. A video is not made smaller, so the 40 MB limit stays.
- Notification types for story links and calls exist in the screens but the API never creates them yet.
- **Search** uses a simple word match (`LIKE`), which is fine while the app is small. When there are many thousands of posts, move it to PostgreSQL full-text search or a search service. Comments are not paged yet (the server stops at 300 per post). An old `topic` column stays in the database for old app versions; it will be dropped in a later clean-up.
- Friend lists show at most 300 people. There is no mutual-friends count.
- **Jobs and services:** there is no word filter for "pay first" scams, so the warning banner in every job chat and the report button do that work. Chat messages are not scanned for phone numbers. A service's finished-jobs count can be pushed up by two friends booking each other. Employers cannot delete a public question, only answer it. The "views" number on the employer panel counts people who had the job in their list, not people who opened it. Payments are not live.
- **A private CV link is like a key**: anyone who has the link can open the CV until it ends or the person stops it, and a PDF that was already saved cannot be taken back. The PDF is made by the phone's own print window, so its layout depends on the browser (checked in Chrome only). The "Phone" tick only says that the person has a working SIM; the checks that prove more (documents, ID check, references) need trained people and are switched off until you turn them on.
- **Checks and papers:** there is no automatic ID check (no document reader or face match): a trained person looks at the photos. A marked copy of a paper can still be photographed with another phone; the mark makes a leak traceable, it does not stop it. The ID-check photos stay on the server for up to 30 days after a decision. One master key (`PRIVATE_FILES_KEY`) protects every locked photo and sealed number: if it is lost, they are lost. The hourly clean-up assumes one API server. The team screen is in English only, on purpose. Photos in private groups are still ordinary uploads (signed links are a later step).
- The look follows the "Culture bg" design, see [docs/DESIGN.md](docs/DESIGN.md). The design has no Jobs, Services, company, bookings or CV screens, so those use the same parts and the same look.
- The look was checked in headless Chrome against the design's pictures, **not** on a real iPhone or in Safari. Please test on a real phone before you launch.
- The language button is no longer in the top bar (the design has no room for it). Choose the language on the Welcome screen or in Settings.
- Link previews (og:image) are not set, because they need your real public domain.
- No OpenAPI page for the API yet.
- `better-sqlite3` and `sharp` are native modules. They come with ready-made files for Windows, macOS and Linux (x64 and arm64), and `.npmrc` turns npm install scripts off on purpose (safer), so you do **not** need C++ build tools. Only on an unusual system, run `npm rebuild better-sqlite3 --ignore-scripts=false` once (this one needs a compiler).

## Languages

Texts live in `apps/web/src/i18n/locales/{en,bn,pt}`. English is the master: Bangla and Portuguese must have exactly the same keys, and a missing key is a **compile error** (and a test fails). To add a text, add it to all three files.

## Logo files

The logo source is `docs/brand/logo-original.png` (393 px wide). The favicon, the home-screen icons and the other logo files are made from it by one script:

```bash
pip install pillow numpy
python3 docs/brand/make-assets.py docs/brand/logo-original.png apps/web/public/brand
```

For sharper logo files, replace the source with a larger PNG and run the script again.

## Licence

No licence has been chosen yet, so by default all rights are reserved. Add a `LICENSE` file when you decide.

**Other people's work that we use:** the icons are Feather (MIT) with a few from Lucide (ISC), and the fonts are Plus Jakarta Sans and Hind Siliguri (SIL OFL 1.1). The credit text is in [apps/web/public/third-party-notices.txt](apps/web/public/third-party-notices.txt), and the website serves it at `/third-party-notices.txt`. Keep that file when you deploy.
