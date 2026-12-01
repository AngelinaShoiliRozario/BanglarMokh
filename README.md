<p align="center">
  <img src="apps/web/public/brand/logo.png" alt="banglarmokh logo" width="200" />
</p>

# banglarmokh

A mobile-first social app for the **Bangla community in Portugal**. People ask questions, help each other, share stories, make friends, join groups and chat. The app speaks **Bangla, English and Portuguese**.

> **Status:** it runs fully on your computer, with demo data. It is **not ready for the public yet**: read [Before you go live](#before-you-go-live) first. The most important item is the SMS sender, because the login code cannot be sent yet.

## What is inside

| Part | Folder | Made with |
|---|---|---|
| Web app (all the screens) | `apps/web` | React 19, TypeScript, Vite, Tailwind CSS 4 |
| API (the server) | `apps/api` | Node.js 22, Fastify 5, TypeScript |
| Shared types and rules | `packages/contracts` | zod |
| Database | `apps/api/src/db` | SQLite now, PostgreSQL later ([docs/DATABASE.md](docs/DATABASE.md)) |

**Screens:** welcome, login with phone and code, profile setup, feed, help questions with answers, post and reply, chats and group chats, group info, friends and requests, groups, profile and edit profile, notifications, settings, stories (create and view), report, and the call screens (incoming, voice, video, group).

**Look:** the "Culture bg" design, a very faint folk pattern (elephant, horse, bird, hand fan) behind every screen. The logo is in `apps/web/public/brand`.

## Start in 5 minutes

You need **Node.js 22 or newer**.

```bash
npm install
cp apps/api/.env.example apps/api/.env     # the default values are fine for your computer
npm run db:migrate                         # creates the database tables
npm run seed                               # optional: demo people, posts, groups, chats, stories
npm run dev                                # API on :4000 and web app on :5173
```

Open <http://localhost:5173>. Log in with the demo number **912 000 001** (Portugal, +351). On your computer the app shows the 6-digit code on the screen with a **Fill it in** button, so you do not need an SMS. The demo people have the numbers 912 000 001 to 912 000 010.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | API and web app together, both reload when you save a file |
| `npm test` | all automatic tests (web and API) |
| `npm run typecheck` | checks the TypeScript types of everything |
| `npm run build` | production build: `apps/api/dist` and `apps/web/dist` |
| `npm run db:migrate` | creates or updates the database tables |
| `npm run seed` | demo data (refuses to run in production) |
| `npm run db:copy -- --from sqlite:... --to postgres://...` | one-time copy of the data when you switch to PostgreSQL |

**Tests:** 337 automatic tests (191 for the web app, 146 for the API). The web tests cover link safety, file checks, the API client (token refresh), route guards, login, stories, calls, translations. The API tests cover login, posts, chats, friends, groups, stories, reports, uploads and security rules.

```bash
# Run the SAME API tests on PostgreSQL (needs a PostgreSQL server):
TEST_DATABASE_URL=postgres://user:password@localhost:5432/postgres npm test -w @banglarmokh/api
```

## Folder map

```
apps/api/src
  modules/      one folder per feature (auth, users, posts, chats, friends, groups, stories, uploads, reports, notifications)
  db/sql/       the ONLY place that knows which database is used (connection.ts, migrations.ts, repos/)
  providers/    things you can swap: sms.ts (login codes), storage.ts (uploaded files)
  plugins/      security headers, CORS, rate limits, login check
apps/web/src
  screens/      one folder per area (auth, feed, chats, friends, groups, profile, stories, calls ...)
  components/   buttons, sheets, layout, the pattern behind screens, the logo
  lib/          API client, session, links, upload checks, formatting
  i18n/         texts in English, Bangla and Portuguese
packages/contracts   the shapes of every request and answer (shared by web and API)
docs/                DATABASE.md, SECURITY.md, brand/ (logo source and the script that makes the icons)
```

## Settings (environment variables)

The full list with comments is in `apps/api/.env.example`. The important ones:

| Name | Meaning |
|---|---|
| `DATABASE_URL` | `sqlite:./data/banglarmokh.db` now. Later `postgres://user:password@host:5432/banglarmokh` |
| `APP_SECRET` | one long random secret (32+ characters). **Required in production. Never change it later** (see [docs/DATABASE.md](docs/DATABASE.md)) |
| `CORS_ORIGINS` | the exact web address(es) allowed to call the API |
| `TRUST_PROXY` | `true` only when the API runs behind your own proxy |
| `UPLOAD_DIR` | where photos, videos and voice messages are saved |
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

The login, the API, the uploads and the web app each have their own protections, and every item is listed with how to check it in **[docs/SECURITY.md](docs/SECURITY.md)**. The short version: phone numbers are stored only as a keyed hash, login codes are stored as a hash and allow 5 tries, the login token lives in memory only, the refresh cookie is `httpOnly`, the production web page has a strict Content-Security-Policy, uploads are checked by their real file type and photos are re-encoded, and the API refuses to start in production with unsafe settings. `npm audit` reports 0 known vulnerabilities.

## Before you go live

These are real gaps, not details. Please do them before you invite people.

1. **SMS sender (blocker).** Only a development sender exists: it prints the code to the server console, and in production it prints nothing. Add one class for your SMS company (Twilio, Vonage, AWS SNS ...) in `apps/api/src/providers/sms.ts` and choose it in `apps/api/src/deps.ts`. Without this nobody can log in.
2. **HTTPS and one domain.** Put the web app and the API behind the same domain (a proxy that sends `/v1` and `/uploads` to the API). Set `TRUST_PROXY=true`. An example server config with all security headers is in [docs/SECURITY.md](docs/SECURITY.md).
3. **Secrets.** Set `APP_SECRET` once and keep it safe. Use a database user that is not a superuser.
4. **Moderation.** There is no admin screen. A post is hidden automatically after 3 reports from trusted accounts, but a person must still look at reports.
5. **Terms and Privacy Policy.** The welcome screen mentions them, but the pages do not exist yet. Write them before launch (the app handles personal data of people in the EU, so GDPR applies).
6. **Delete account** only marks the account as deleted. A job that really erases the data after a waiting time is still to be written.
7. **Backups** of the database and of the `UPLOAD_DIR` folder, and a restore test.
8. **Translations.** The Bangla and Portuguese texts were drafted by an AI assistant and have **not** been reviewed by native speakers. Please have them checked, especially the safety and privacy texts.

## Known limits

- **Calls are a preview.** The call screens look like the design, but there is no real call: the app never asks for the camera or the microphone and sends nothing. Every call screen says so. A real call needs WebRTC and a signalling server.
- Chat uses short polling (every 4 seconds), not websockets. There is no typing indicator.
- Uploaded files are public by their long, unguessable address. Unused uploads are never cleaned up. Videos are checked but not re-encoded, so their metadata is not removed.
- Notification types for story links and calls exist in the screens but the API never creates them yet.
- Friend lists show at most 300 people. There is no mutual-friends count.
- The Jobs and Services tabs are placeholders. The "Heritage" look of the design (H1 to H4) is not built.
- Link previews (og:image) are not set, because they need your real public domain.
- No OpenAPI page for the API yet.
- `better-sqlite3` and `sharp` are native modules. They come with ready-made files for Windows, macOS and Linux (x64 and arm64), and `.npmrc` turns npm install scripts off on purpose (safer), so you do **not** need C++ build tools. Only on an unusual system, run `npm rebuild better-sqlite3 --ignore-scripts=false` once (this one needs a compiler).

## Languages

Texts live in `apps/web/src/i18n/locales/{en,bn,pt}`. English is the master: Bangla and Portuguese must have exactly the same keys, and a missing key is a **compile error** (and a test fails). To add a text, add it to all three files.

## Logo and icons

The logo source is `docs/brand/logo-original.png` (393 px wide). All icons are made from it by one script:

```bash
pip install pillow numpy
python3 docs/brand/make-assets.py docs/brand/logo-original.png apps/web/public/brand
```

For sharper icons, replace the source with a larger PNG and run the script again.

## Licence

No licence has been chosen yet, so by default all rights are reserved. Add a `LICENSE` file when you decide.
