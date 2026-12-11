# Security

This page says what protects the app, where it is in the code, and how you can check it yourself. Read the **[go-live checklist](#go-live-checklist)** at the end before you invite real people.

If you find a security problem, please do not post it in a public issue. Use GitHub's "Report a vulnerability" button on the repository, or write to the e-mail address you put in `SECURITY_CONTACT` below.

> `SECURITY_CONTACT`: *(add your e-mail address here before launch)*

## 1. Login (phone number and code)

| Protection | How it works | Where |
|---|---|---|
| Phone numbers are not stored | Only a **keyed hash** of the number (made with `APP_SECRET`) and the country are saved. A stolen database does not give phone numbers | `modules/auth/service.ts`, `lib/crypto.ts` |
| Login codes are not stored | The 6-digit code is stored as a **keyed hash** tied to that one request. It lives **5 minutes** | `modules/auth/service.ts` |
| Guessing is stopped | **5 tries** per code (the try is counted *before* the check, so many parallel guesses cannot win). **5 codes per hour** per number. **60 seconds** between codes. One identical error for every wrong case, so an attacker learns nothing. (In **development mode with the console sender** the 60 seconds and the 5 per hour are relaxed, because nothing is sent and nothing costs money. The 5 tries per code are **never** relaxed, and with a real sender (Twilio) all of them stay ON in every mode) | `modules/auth/service.ts`, `config.ts` |
| Route limits | **Production mode (always ON, cannot be switched off):** `otp/request`: 10 per hour. `otp/verify`: 20 per hour. `refresh`: 60 per hour (per IP). **Development mode (the default): OFF**, so testing is never stopped by "Too many requests"; `DEV_RATE_LIMIT=true` switches them ON to try. See [Development mode and production mode](#development-mode-and-production-mode). **Watch this after launch:** `refresh` counts per IP and every page load asks for one, so many people who share one address (a phone network, a shared Wi-Fi) share the same 60 an hour. If real people see "offline", look for `429` answers and raise this one limit in `modules/auth/routes.ts` | `plugins/security.ts`, `config.ts` |
| The access token is short | 15 minutes. The web app keeps it **in memory only**, never in `localStorage`, `sessionStorage`, a cookie or the address | `lib/api/http.ts` |
| The refresh token is safe | A random token in a cookie that is `httpOnly`, `SameSite=Lax`, `Path=/v1/auth` (and `Secure` in production). Stored only as a **SHA-256 hash**. It can be used **once**: every refresh gives a new one. If an old one is shown again, somebody copied it, and the **whole login family is cancelled** | `modules/auth/service.ts` |
| A login lasts **10 days at most** | The 10 days are counted from the moment the person typed the code, **not** from the last visit: a new token ends when the token it replaces would have ended, and the cookie's `Max-Age` is the time that is left. After day 10 the server answers 401 and a new code is needed, even for a person who opens the app every day. The cookie is a **lasting** cookie, so a reload, a closed tab or a restarted browser keeps the login until then. `REFRESH_TOKEN_TTL_DAYS` can make it shorter and can never be more than 10 (the server refuses to start). Ended logins and old codes are deleted every hour | `modules/auth/service.ts`, `modules/auth/routes.ts`, `lib/purge-auth.ts` |
| Two tabs do not break the login | The tabs of one browser share one cookie and each refresh token works once. One tab at a time renews the login (Web Locks API), so tabs that open together never show the same used token | `lib/api/http.ts` |
| Cross-site tricks | The cookie routes also check the `Origin` header against the allow-list. In development mode only, an `Origin` that is the same address the server was asked on (a phone on your Wi-Fi at `http://192.168.1.5:5173`, or `127.0.0.1`) is accepted too, because a page of another website can never make the two match. Production never does this | `modules/auth/routes.ts` |
| Logout | Cancels the session on the server and clears the cookie. If the server cannot be reached, the login on this device still ends | `lib/session.ts` |
| Codes in logs | In production the code is **never printed**, and the phone number is always masked (`+351*****678`) | `providers/sms.ts` |
| Real SMS is safe | The Twilio sender serves only **+351 (Portugal) and +880 (Bangladesh)** numbers, even if a caller forgot to check. It never follows a redirect (a redirect could carry the password to another site), cuts a slow answer after 10 seconds, and its errors and the log never hold the phone number or the code. If the SMS company fails, the code is deleted at once (it cannot be used and does not count against the person) and the app answers "try again in a moment" | `providers/sms.ts`, `modules/auth/service.ts` |
| A bill that bots cannot run up | `SMS_DAILY_LIMIT` (default 500) is the most codes the whole app sends in 24 hours. The log warns at 80% and shows an error at 100%, and then the app answers "try again later" until the number drops. The trade-off: bots that reach the limit can also block real people for a while, so keep the per-IP limits on and watch the log. Set a spending limit and an alert in the SMS company's own account too | `modules/auth/service.ts`, `config.ts` |
| No console SMS in production | The API refuses to start in production with `SMS_PROVIDER=console` (it sends nothing, so nobody could log in) | `config.ts` |

**Check it:** `npm test -w @banglarmokh/api` runs `auth.test.ts`. It covers wrong, used and foreign codes, locking a code after too many tries, the wait between codes, fake tokens (wrong key, wrong audience, "alg none"), refresh-token rotation and replay, the 10-day limit of a login (the cookie time and the end on day 10), development mode (no "Too many requests", the same-address rule and that another website is still refused), the cross-site guard, and a deleted account being cut off at once. In the browser, open the developer tools, then *Application*: you will see no token in storage, and the `bm_rt` cookie marked `HttpOnly`.

## 2. The API

| Protection | Detail |
|---|---|
| Security headers | `@fastify/helmet`: `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, no sniffing, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-site` |
| CORS allow-list | Only the exact addresses in `CORS_ORIGINS`. In production `*` is refused and every address must be `https://` |
| Rate limits | **In production (always ON; OFF in development mode):** 240 requests per minute for each logged-in person (or IP). Stricter limits on writing: posts 30 per hour, replies 60 per hour, stories 20 per hour, reports 20 per hour, the @ name list 90 per minute, messages 120 per minute, uploads 30 per 10 minutes (and 150 a day), search 60 per minute, tag suggestions 120 per minute, delete account 3 per hour. The jobs, services and bookings routes have their own limits (see section 4) |
| Small requests | JSON bodies are limited to 128 KB. Files go through `/v1/uploads` only |
| Checked input | Every request body, query and parameter is checked with a zod schema before any code runs |
| Whitelisted output | Every answer is shaped by a schema, so a new database column can never leak by accident (for example the phone hash) |
| No caching of private data | `Cache-Control: no-store` on API answers |
| SQL injection | All queries are built with Kysely and parameters. There is no string-built SQL with user input |
| Privacy tiers | Posts can be public, friends-only or group-only. Friends-only means only friends can read them, and group posts are for members |
| Friends-only messages | You can only start a chat with a friend. Blocking someone hides you from each other (profile, search, chats) and ends the friendship |
| Upload ownership | Only the person who uploaded a file can attach it to something |
| Photos and video of a post | A post can carry **up to 10 photos or one video, never both**. Every file must be one the person uploaded as that kind (a photo cannot be sent as a video), each address must have the exact upload shape, and the same file cannot be sent twice. The picture **width and height are measured by the server** when the file is uploaded; numbers sent by the browser are never used. A normal post needs words **or** at least one photo or video (like Facebook); a question for help always needs words and a topic |
| Replies to replies | A reply can only be placed under a comment **of the same post** that the reader can see (not hidden, not from a blocked person). The depth stops at **2**: a deeper answer is placed beside its parent, so the chain cannot grow without end. A comment whose parent was removed or hidden is **hidden too**. The writer of the parent gets one notification, never one for answering themselves |
| @names in comments | The phone sends where each @name is (`userId`, `start`, `length`), **at most 5** per comment (6 are refused with 400). The server **never trusts those places**: it keeps a mention only if the person is active, is not the writer, has **no block with the writer in either direction**, **can see this post** (the same one "who can see this post" function that every other route uses), and the trimmed comment really has exactly `@` + that person's name at that place (whole word, not overlapping another mention). A wrong or invented mention is dropped and the comment is still saved as plain text. A person gets **one alert per comment**, only if their setting allows it (**Alerts when someone mentions me**: everyone, friends only or no one). The alert carries words from the comment **only for public posts**, never for friends-only or group posts. Names are drawn as plain text; a link to a profile is made only when the id looks like a real id. The name list (`GET /v1/posts/:id/mention-suggestions`) shows at most 8 people, only people who may see the post and are not blocked, is limited to 90 calls a minute, and answers 404 when you cannot see the post. Deleting an account removes every mention of that person (and every one they wrote). Comment words are never written to the logs |
| Search | One page for posts, people, groups, jobs and services (`modules/search`). **Posts use the same single "who can see this post" function as the feed**, so a stranger never gets a friends-only post, and nobody gets a private group's post. The text must be 2 to 60 letters (one letter would list everything), `%` and `_` typed by a person are escaped so they are only letters, answers carry a total that stops at 1000, and each person may search 60 times a minute. **The request log keeps only the path, never the query** (`lib/log.ts`, tested), so what people searched for is not written in any log. On the phone, **recent searches stay in this phone's storage only**, are never sent anywhere, and are erased at log out |
| Tags | A tag is one word of 2 to 30 letters, marks (Bangla vowel signs), digits or `_`, in one standard form (NFC, lower case), so `#ঘর` is one tag however it was typed. **Refused:** 7 or more digits in a row (it can be a phone number), anything with `@` (an e-mail), only `_`, and a list of blocked words (adult words, fake visa and fake paper words) plus your own `TAG_BLOCKLIST`. A post has at most 5 tags, and a help question needs at least one. **A tag page is shown to everybody only when a PUBLIC post uses it**: a tag that exists only in friends-only or group posts says "nobody used it" to a stranger, so its existence leaks nothing. **Trending counts different people, not posts**, and needs at least 2 people, so one person cannot push a tag up. A tag can be reported; 3 reports from trusted accounts hide it, and staff can hide any tag. A hidden tag shows no posts. The code is in `packages/contracts/src/tags.ts`, used by both the web app and the server |
| Sensitive numbers | The server refuses bank card numbers, IBANs and passport-like numbers in **public and group posts, replies on those posts, public story captions, and every text of a job, a service, a company, a CV, an application, a job question and a booking address** (error code `sensitive_data`). It does **not** read private chats |
| Moderation | A post, reply, story, **job or service** is **hidden automatically after 3 reports from trusted accounts** (accounts older than 24 hours). Reports from brand-new accounts do not count, so a fake account cannot hide real posts |
| Your own data | `DELETE /v1/me` (the "Delete account" button) removes the name, photo, bio and phone link at once, ends every login, deletes the uploaded files, and **erases the CV, company, jobs, services, applications, questions and bookings**. Posts, replies, stories and messages are only hidden (marked deleted), not erased from the database. A purge job for those is still to be written (see the checklist) |

**Check it:** `security.test.ts` checks that **every** private route answers 401 without a login (and that a new public route cannot appear by accident), the headers, CORS, huge requests, "make myself admin" fields, prototype pollution, SQL and HTML text, and that internal errors never show details. Also `sensitive.test.ts` and `reports.test.ts`. For @names, `mentions.test.ts` checks that a person who cannot see a friends-only post is never tagged or offered, blocks in both directions, tagging yourself, wrong places, 5 mentions allowed and 6 refused, one alert per person, the alert setting, and the erase on account delete; `migration-mentions.test.ts` checks the new tables on an old database. To see the headers yourself: `curl -i http://localhost:4000/healthz`.

## 3. Uploads (photos, videos, voice messages)

- The real type is found by reading the **first bytes** of the file (magic bytes), not by trusting the file name or the type the browser says. Allowed: JPG, PNG, WebP photos; MP4 and WebM videos; M4A, OGG and WebM voice. A picture cannot pass as a video, or the other way round.
- Only the formats above are accepted, so an **SVG** (which can carry a script) is refused. The same rule is in the web app: icons and the logo are plain PNG files.
- Photos are **re-encoded to WebP** with `sharp`. This removes GPS position, camera data (EXIF) and anything hidden in the file.
- Videos are **measured and copied clean** with `ffprobe` and `ffmpeg` (no re-encoding, so it is fast). The copy keeps the picture and the sound but drops the title, the GPS place, the phone model, other data tracks and chapters. The server uses the width, height and length it measured itself (it never trusts the phone), and it turns the size if the phone filmed it sideways. A file that is only the first bytes of a video is refused (`bad_video`), a video longer than 1 hour too (`video_too_long`). **If ffmpeg is not installed the API refuses videos** (`video_unavailable`, 503) instead of saving them with their hidden data. ffmpeg runs without a shell, with a 60-second limit, with only local files allowed (no network addresses inside a video), and at most 2 at the same time.
- Photos are **shrunk on the phone** (at most 1600 px on the long side) and sent **as soon as they are picked**, 3 at a time, each as its own checked upload. When the server says "too many" (429), the phone waits for the time the server names (up to a minute, up to 3 times) and goes on by itself. A daily limit is not waited for: that photo is marked "failed". A photo that already went up is not sent again when the person presses Post a second time. Every photo counts for the daily limit of 150 uploads.
- **Unused files are removed.** Because photos go up while the person is still writing, a post that is never sent leaves photos behind. After `UPLOAD_CLEANUP_HOURS` (24 by default) the server removes every upload that nothing uses (not a post, story, profile picture or chat). The check is repeated inside the same database statement that removes the record, so a file attached a moment ago is never removed. Staff can look first with `npm run staff:cleanup-uploads -- --dry-run`. It logs only counts.
- The create-post screen **warns** (in all three languages) not to show passport, residence card, tax or bank papers in a photo, because public photos can be seen by everyone.
- Size limits: photo 10 MB, video 40 MB, voice 5 MB. One file per request. A tiny file that expands into a gigantic picture (a "decompression bomb") is refused. At most 150 uploads per person per day.
- Files get a **random 32-character name**. The original file name is never used.
- Files are served with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`, so even a wrong file could not run a script.
- **Known limit:** a file is public to anyone who has its long address.

**Check it:** `uploads.test.ts` sends files that only pretend to be pictures, a decompression bomb, files that are too big, and path tricks, and expects each one to be refused. It also checks that GPS data is removed from photos **and from videos** (with real videos made by ffmpeg in the test), that a sideways phone video gets the size people see, that the API refuses a video when ffmpeg is missing, and that a person's files are removed when they delete their account. `backfill-videos.test.ts` checks the one-time clean-up of old videos.

## 4. Jobs, services and bookings (the marketplace)

Jobs and services are where scammers go first ("pay me 300 euros and I will give you a contract"). These rules are made for that. Each row says what protects people, and where to look.

| Protection | How it works | Where |
|---|---|---|
| The green check cannot be bought | A company gets the green **Verified** check only when a person from the team runs `npm run staff:verify-company -- <company-id>` (in `apps/api`) after checking the company in the official register. **There is no API route and no button for it.** If a company changes its name or its tax number (NIPC), the check is removed until the team looks again | `db/verify-company-cli.ts`, `modules/companies/routes.ts` |
| Payments are off | The only pay pop-up left is "Boost job" (company screen). It opens a **"coming soon"** sheet. It has **no box** for a card, MB WAY or Multibanco detail, the Pay button is off, and the server has **no payment route**. So nothing can be paid, nothing can be granted, and nobody can type a payment detail into the app. The old "Get verified" and "Pro" pop-ups were removed: **a tick of trust can never be bought**, only a check by a person can give one | `components/market/PaymentSheet.tsx` |
| No fake staff names | A job title, service title or company name that contains "banglarmokh", "moderator", "official", "verified" or "staff" is refused | `modules/marketplace/guards.ts` |
| No sensitive numbers | Every marketplace text refuses bank card numbers, IBANs and passport-like numbers (`sensitive_data`) | `modules/marketplace/guards.ts` |
| Who can write to whom | Normal chats are for friends only. A chat that starts from a job or a service is a **marketplace chat** and can only be opened from the listing: a person can write to the owner of a job or a service; an employer can write **only to a person who applied** to one of their jobs; the two people of a booking can write to each other. Nobody can message a stranger out of the blue | `modules/chats`, `modules/jobs`, `modules/services`, `modules/companies`, `modules/bookings` |
| A warning inside the chat | Every marketplace chat shows a yellow note at the top ("Never pay money to get a job or a service. Do not send bank, card or passport numbers.") with a **Report this chat** link | `components/chat/MarketTools.tsx` |
| Reports | A job or a service can be reported (fake offer, money asked, other scam, hate, false information, other). After 3 reports from trusted accounts it is hidden automatically, like a post. The person can block the owner in the same step | `modules/reports` |
| Your CV is private | Your CV is made from your profile, and only you can read it from your account. When you apply, the employer gets a **copy** for that one job (with **no phone number**: the server keeps only a hash of it), and only the company that owns the job can read it. Sending the CV in a chat needs a pop-up that names who gets it, and then sends **one plain text message**. Sharing it outside the app is a separate private link: see section 9 | `modules/cv`, `modules/profile`, `modules/companies`, `MarketTools` |
| The booking address | The provider sees the address of a booking **only after accepting it**. Before that, the server hides it (not only the screen) | `modules/marketplace/mappers.ts` |
| Only the owner can change | Every change to a job, company, service, booking, applicant or question checks that it is yours. If it is not, the server answers "not found" (404), so nobody can learn which ids exist | all `routes.ts` files |
| Limits on writing | Per person per hour: create a company 5, create a job 10, create a service 10, apply 30, ask a question 30, book 20, save the CV 30, start a chat from a listing 30. The limits of the work card, CV links and the QR code are in section 9 | `limit(...)` in each route |
| Your own data | "Delete account" erases the CV, company, jobs, applications, questions, services and bookings | `marketplace.eraseUser` |

**Check it:** `apps/api/test/marketplace.test.ts` (45 tests) tries the attacks. For example: nobody can give their own company the green check by sending extra fields; changing the name or tax number removes the check; the tax number is never shown to workers; an employer can only contact people who applied; another company cannot see or change an applicant; the provider sees the customer address only after accepting; 3 different people hide a job and the employer cannot bring it back; a person only ever sees their own CV; deleting an account removes the CV, company, jobs, services and bookings. `security.test.ts` and the last test of that file check that every one of these routes answers 401 without a login. The web side is covered by `jobs.test.tsx`, `services.test.tsx`, `bookings.test.tsx`, `company.test.tsx`, `cv.test.tsx`, `MarketTools.test.tsx`, `report.test.tsx` and `profile.test.tsx`.

**Known gaps (please read):**

- There is **no word filter** for "pay first" scams. The app relies on reports, the 3-report auto-hide, the warning inside chats and the green check for companies. Somebody must read the reports (see the checklist).
- Chat messages are private and are **not** checked for card or IBAN numbers.
- The "jobs done" number of a service can be raised by two accounts that book each other.
- The view count of a job counts the people who had it in a list, not the people who opened it.
- An employer cannot delete a question under their job (they can answer it). The person who asked can delete their own question.
- Verification is done on the command line only. There is no admin screen.

## 5. The web app (in the browser)

| Protection | Detail |
|---|---|
| Strict Content-Security-Policy | The production build has `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`. So no script, picture, font or request from another website can load, even if something were injected. Checked in Chrome on 16 screens: **no violations** |
| No injected HTML | The code never uses `dangerouslySetInnerHTML`, `innerHTML` or `eval`. React escapes all text |
| Pictures and videos | Only addresses that look exactly like `/uploads/<32 hex letters>.<webp\|jpg\|png\|mp4\|webm\|m4a\|ogg>` are shown. Anything else (another website, `javascript:`, `data:`) is ignored |
| Preview before posting | The preview shows the person's own photos from the phone's memory (a `blob:` address that only this browser tab can read, allowed by `img-src` and `media-src` above). **Nothing is sent** until "Post now". The preview card is switched off (`inert`), so a tap inside it cannot like, open or send anything. Those temporary addresses are released when the screen closes |
| Comment text | Comments and replies are shown as plain text, also the `@Name` that starts a deep answer and every tagged `@Name`. A tagged name becomes a link only when its id has the exact shape of a real id; the places the server checked are used, never text the browser could invent. The grey loading shapes carry no text at all |
| Links in stories | Only **https** links without a user name or password. The person sees the **full address and a warning** before opening. The link opens in a new tab with `rel="noopener noreferrer nofollow"`. The server checks the link again |
| No tracking | `Referrer-Policy: no-referrer`. No analytics, no fonts or scripts from other websites (fonts are bundled) |
| Public story warning | When a story is public, the screen says: never write phone, passport or bank numbers |
| Phone links | An employer sees an applicant's phone as a `tel:` link that keeps **only digits and +**, so a strange text can never turn into another kind of link |
| The CV on paper | The PDF is made by the phone's own print window ("Save as PDF"), so nothing is sent to a server. Its file name is built from letters, marks and numbers only (no slash, dot, quote or tag). Every word on the CV (a name, an employer, the bio) is shown as plain text, also on the paper copy and on the public page of a private link |
| Public pages | The two pages that open without a login (`/c/…` a private CV link, `/v/…` a QR page) send no analytics, ask search engines to keep away (`robots` tag and `robots.txt`), change the tab title to a plain sentence with **no name in it**, and never put the secret in a `Referer` header (`no-referrer`) |
| Icons | Icons are inline SVG made at build time. No icon font and no request to another website (so the CSP above keeps working) |
| Calls | **The call screens are a preview.** They never ask for the camera or the microphone and send nothing. Each screen says so, and an automatic test checks that `getUserMedia` is never called |
| Keyboard and screen readers | Pop-ups trap the focus and close with Escape. Auto-advance of stories stops when the person prefers reduced motion. Decorative patterns are hidden from screen readers and from high-contrast mode |

**Check it:** build and open the preview: `npm run build && npm run preview -w @banglarmokh/web`, then look at the page source: you will see the `Content-Security-Policy` meta tag. In the browser console there must be no "Refused to ..." messages.

## 6. The server refuses unsafe settings

The API **will not start** in production if:

- `APP_SECRET` is missing or shorter than 32 characters;
- `DEV_OTP_ECHO` is `true` (it would show login codes to everyone);
- `CORS_ORIGINS` contains `*`, or an address that does not start with `https://` (only `localhost` is allowed for trials);
- `RATE_LIMIT` is `false` (it would allow guessing login codes);
- `COOKIE_SECURE` is `false`;
- `REFRESH_TOKEN_TTL_DAYS` is more than 10 (in every mode).

**Check it:** `apps/api/test/config.test.ts`.

### Development mode and production mode

One setting, `NODE_ENV`, is the **mode switch**. **`development` is the default** (a missing line means development). Change the word in `apps/api/.env` and start the server again. The first line of the server log always says which mode it is in (`MODE: development ...` or `MODE: production ...`).

| | Development mode (default) | Production mode |
|---|---|---|
| "Too many requests" limiter | **OFF** (`DEV_RATE_LIMIT=true` turns it ON to try) | **Always ON.** `RATE_LIMIT=false` is refused |
| Wait between login codes, and "5 codes an hour" | Relaxed, **only with the console sender** (no SMS, no cost). With Twilio they stay ON | ON |
| Login code shown on screen (`DEV_OTP_ECHO`) | Allowed | Refused: the server will not start |
| Cookie `Secure` | Off (plain `http://localhost` works) | On |
| Pages that may use the cookie routes | `CORS_ORIGINS`, and the same address the server was asked on | Only `CORS_ORIGINS` (`https://`) |
| Secret, SMS sender, `https://` addresses | Not needed | **Needed**, or the server refuses to start |
| How long a login lasts | 10 days at most | 10 days at most |

**Example (a developer's computer):** `NODE_ENV=development` in `.env`, then `npm run dev`. Log in 20 times, reload 100 times: no "Too many requests".

**Example (the real website):** the host sets `NODE_ENV=production` plus the secret and the Twilio settings. If one is missing, the server stops with a clear message instead of running half-open.

**Because development is the default, a live server that forgets `NODE_ENV=production` runs with the safety limits OFF.** Three things reduce that risk: the server listens only on `127.0.0.1` unless `HOST` is changed, it prints a **warning** at start when development mode listens on another address, and with the default console SMS sender nobody could log in, so that mistake shows up at once. (With a real sender and `HOST` left on loopback behind a proxy, only the first log line tells you.) **So always check that the first log line of the live server says `MODE: production`.**

**Check it:** `apps/api/test/config.test.ts` (the mode rules) and `apps/api/test/auth.test.ts` (development mode on a real server).

## 7. Packages

- `npm audit` reports **0 known vulnerabilities** (checked on 2026-12-03). Run it again before each release, and turn on Dependabot or Renovate on GitHub.
- `package-lock.json` is committed. In CI and on the server use `npm ci`, not `npm install`, so you get exactly the tested versions.
- **Install scripts are turned off** (`.npmrc` has `ignore-scripts=true`). A package can run any program on your computer while it is being installed (this is how several real npm attacks spread). With this line, a bad package cannot do that. The project needs none of these scripts: `better-sqlite3` and `sharp` come with ready-made files for Windows, macOS and Linux (x64 and arm64), so `npm install` never has to compile C++ code either. Commands you start yourself (`npm run dev`, `npm test`) still work as normal.
- If your system is not on that list (for example an unusual Linux), build the SQLite engine yourself once: `npm rebuild better-sqlite3 --ignore-scripts=false` (needs a C++ compiler and Python).
- Install only from the official npm registry. Check any new package before you add it (age, weekly downloads, who owns it, and whether it has install scripts).

## 8. Server example (nginx)

The web app and the API should look like **one website** to the browser. The proxy below serves the built web files and forwards `/v1` and `/uploads` to the API. That keeps the cookie on one domain (the safest setup) and lets you send the security headers as real HTTP headers, which is stronger than the meta tag (for example `frame-ancestors` only works as a header).

```nginx
# /etc/nginx/snippets/security-headers.conf
# nginx forgets the add_header lines of the outer block when a location has its own add_header, so every location includes this file.
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "no-referrer" always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=()" always;
add_header Cross-Origin-Opener-Policy "same-origin" always;
add_header Content-Security-Policy "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-ancestors 'none'" always;
```

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name app.example.com;
    # ssl_certificate / ssl_certificate_key: use Let's Encrypt (certbot)

    root /var/www/banglarmokh/web;            # the folder apps/web/dist
    client_max_body_size 45m;                 # a little more than the 40 MB video limit

    include snippets/security-headers.conf;   # every answer

    # PRIVATE CV LINKS AND QR PAGES. The address holds a secret (/v1/public/cv/<secret>), so it is never written to the access log.
    # Put this block BEFORE the /v1/ block. The API also sends X-Robots-Tag and its own log hides the secret.
    location /v1/public/ {
        access_log off;
        proxy_pass http://127.0.0.1:4000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        include snippets/security-headers.conf;
        add_header Cache-Control "no-store" always;
    }
    # The marked copy of a paper that a company opens. The address holds a secret that works 5 minutes and for one look
    # (/v1/companies/mine/private-view/<secret>): never in the access log. The API sends Cache-Control: no-store itself.
    location /v1/companies/mine/private-view/ {
        access_log off;
        proxy_pass http://127.0.0.1:4000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
    # The pages people open from a shared link, a QR code or a reference text message (/c/<secret>, /v/<code>, /r/<secret>):
    # the same app (index.html), but no log and no search engines.
    location ~ ^/(c|v|r)/ {
        access_log off;
        include snippets/security-headers.conf;
        add_header Cache-Control "no-store" always;
        add_header X-Robots-Tag "noindex, nofollow, noarchive" always;
        try_files /index.html =404;
    }
    # The screen of the checking team: it holds no secret in its address, but it should not be found by search engines.
    location = /staff {
        include snippets/security-headers.conf;
        add_header Cache-Control "no-cache" always;
        add_header X-Robots-Tag "noindex, nofollow, noarchive" always;
        try_files /index.html =404;
    }

    # The API (JSON) and the uploaded files
    location /v1/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
    location /uploads/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_set_header Host $host;
    }

    # Files with a hash in the name never change: cache them for a year
    location /assets/ {
        include snippets/security-headers.conf;
        add_header Cache-Control "public, max-age=31536000, immutable";
    }

    # Every other address is the app (single-page app). Never cache index.html.
    location / {
        include snippets/security-headers.conf;
        try_files $uri /index.html;
        add_header Cache-Control "no-cache";
    }
}
```

Notes:

- nginx forgets the `add_header` lines of the outer block when a `location` has its own `add_header`. That is why every location above includes `snippets/security-headers.conf`. If you add a new location with its own `add_header`, include that file there too.
- **The `access_log off` blocks matter.** A private CV link opens `/c/<secret>` and the page then asks the API for `/v1/public/cv/<secret>`; a QR page does the same with `/v/<code>` and `/v1/public/trust/<code>`; a reference text message opens `/r/<secret>` and the page asks for `/v1/public/references/<secret>`; a company opens a marked copy of a paper through `/v1/companies/mine/private-view/<secret>`. If the web server wrote those addresses into its log, everybody who can read the log could open the CVs and the reference answers (the paper links die after 5 minutes or one look, but do not rely on that). Check with `curl -s -o /dev/null https://app.example.com/v1/public/cv/x` and then `grep -E 'public|private-view|/r/' /var/log/nginx/access.log`: nothing must be written. The same holds for any CDN, load balancer or WAF in front of the server: switch its access log off for these addresses too.
- The `Permissions-Policy` above switches the camera and microphone **off** for the whole site. When real calling is built, change it to `camera=(self), microphone=(self)`.
- Start the API with `TRUST_PROXY=true`, `HOST=127.0.0.1` (so only the proxy can reach it) and `NODE_ENV=production`.
- The `Host` of the proxy and `CORS_ORIGINS` must match your real address, for example `CORS_ORIGINS=https://app.example.com`.

## 9. Profile, work card, CV and private links

A profile can hold a trade, skills, languages, work history and training. A person can turn it into a **CV on paper** (PDF), share it as a **private link**, and put a **QR code** on it. These are the first pages that open **without a login**, so they have their own rules. Each row says what protects people, and where to look.

| Protection | How it works | Where |
|---|---|---|
| One rule for "who sees the work card" | A stranger sees only name, photo and city. A friend sees the work card (trade, skills, languages, work history, training). The person always sees their own. The person can open the card to everybody; the default is **friends only**. The same function answers the profile, work-history and training calls, so one call cannot show what another hides. A person who blocked the viewer looks like "not found" | `modules/profile/service.ts` (`canSeeWorkCard`) |
| "Open to work" has its own audience | **Employers** (the default: companies that BanglarMokh has checked), **everyone**, or **nobody**. A visitor gets the answer only when the person is open to work and the audience allows that visitor. The person always sees their own setting | `openToWorkFor` |
| No sensitive numbers, no fake badges | Trade, skills, job titles, employers and training refuse card numbers, IBANs, passport-like numbers, and words like "verified", "official" and "staff" | `modules/marketplace/guards.ts` |
| Ticks are earned, not typed | The **Phone** tick always exists. It comes from the real sign-up code, with the date. A person cannot write a tick into their own profile, and a tick is never sold. The other ticks (ID check, Work-ready, References) exist only when their switch is on, and each one comes from a person of the team (or from confirmed references): see section 10 | `trustTicks` |
| The phone on a CV is typed for that one paper | The server keeps only a **hash** of a phone number, so it cannot print one. A person who wants a number on the paper types it for that one link or print. It is checked, shown on that paper only, and **never saved on the account**. The default is "Contact through the app" | `contactPhoneSchema`, `cv_links.phone` |
| A private link has a long secret | 192 random bits. Only `sha256("cv-link:" + secret)` is saved, so a stolen database cannot open any link. The secret is shown **once**, in the share pop-up, and never again | `newCvToken` |
| A link ends | 1, 7 or 30 days (7 is the default). A person can have at most 10 working links. **Stop sharing** ends a link at once. The person sees how many times it was opened and until when it works | `modules/profile/routes.ts` |
| A bad link tells nothing | A wrong, old or stopped link, and a link of a deleted account, all give the **same** answer ("This link does not work any more", 404). Nobody can learn which links are real | `modules/profile/public.ts` |
| Kept out of search engines, logs and the "Referer" | The public answers send `X-Robots-Tag: noindex, nofollow, noarchive`. The pages say the same in a `robots` tag, and `robots.txt` has `Disallow` for `/c/`, `/v/`, `/r/` and `/staff`. The pages send no `Referer`. The API's own request log writes `/v1/public/cv/[secret]`. **The web host must do the same**: see the nginx example and the go-live list | `lib/log.ts`, `lib/no-index.ts`, `public/robots.txt` |
| The openers are not watched | No address, name or device of a person who opens a link is saved in the database. Only a counter goes up. (The normal request log still has the caller's address, like for every request, but the secret in it is hidden.) | `cvLinks.addOpen` |
| The QR page shows almost nothing | The QR code on the paper opens `/v/<code>`: the **name** and the **ticks with their dates**, and nothing else (no paper, no number, no phone, no city). The code belongs to one person. "Make a new code" (5 per hour) makes the old QR stop working | `GET /v1/public/trust/:code` |
| What a shared CV shows | Only what the person chose. The share pop-up lists it **before** the link is made: name, trade, city, skills, languages, work history, training, **and the "About me" text of the profile**. A photo, the tick with its QR, and a phone number are added only when the person switches them on (the tick is on by default, the photo and the phone are off) | `buildCvDocument` |
| Plain text only | React writes every word of a CV as text, so a name, an employer or a bio can never become a link, a tag or a script. The link to WhatsApp is built with `encodeURIComponent` and opens with `rel="noopener noreferrer"` | `CvPaper`, `ShareCvSheet` |
| The PDF is made on the phone | "Download PDF" opens the browser's print window. No paper is sent to a server, and the server has no PDF code to attack. The file name is letters, marks and numbers only | `lib/print-cv.ts` |
| Limits | Per person per hour: add, change or delete a job 60, a training 60, make a CV link 20, stop a link 60, new QR code 5. Per address per minute: open a public CV or QR page 60. At most 20 jobs, 20 trainings, 12 skills, 6 languages and 10 working links per person | `limit(...)`, `profileLimits` |
| Only the owner can change | Every change or "stop" checks the owner. For everybody else the answer is "not found" | `modules/profile/routes.ts` |
| Your own data | "Delete account" removes the work history, training, links and QR code (`on delete cascade`, checked in `migration-profile.test.ts`) | migration `008_profile_and_cv` |
| The risky parts are OFF | Private documents, ID checks, the checker screen for staff, company and agency checks, and references are switched **off** until the people and the papers around them are ready. A switch is a setting of the server (`FEATURE_VERIFICATION`, `FEATURE_PRIVATE_DOCUMENTS`, `FEATURE_COMPANY_CHECKS`, `FEATURE_REFERENCES`), and the web app reads it from `GET /v1/features`. What each one protects, and the order to switch them on, is in section 10 | `config.ts`, `modules/profile/routes.ts` |

**Check it:** `apps/api/test/profile-work.test.ts` tries the attacks: a stranger cannot read the work card, the work history or the training (one rule for all three calls); a person who blocked me looks like "not found"; a secret is shown once and only its hash is saved; a wrong, a stopped and an old secret give the same answer; a link opens without a login, counts the open and carries `X-Robots-Tag`; a phone number is on the paper only when it was typed for that link and a bad one is refused; the 11th link is refused; only the owner can stop a link; a deleted account's link stops; the QR page shows only a name and ticks; a new QR code kills the old one. `log-privacy.test.ts` checks that the request log hides the secret. `migration-profile.test.ts` runs the migration on an old database, checks the safe defaults and the cascade, and runs it back. The web side: `screens/cv/cv.test.tsx` (the paper in 3 languages, the share pop-up, the secret shown once, the public page, `noindex`, the QR page), `edit-profile.test.tsx`, `work-panel.test.tsx` and `profile.test.tsx`. **In a real Chrome** (`apps/web/e2e/profile-cv.e2e.ts`, 12 tests): the person fills in the profile, makes the CV in 3 languages, the PDF has **one page** with no app buttons on it, the private link opens in a window with **no login**, "Stop sharing" makes it fail, the QR page opens, a new QR code makes the old QR page stop working, and a stranger and a friend see what they should.

**Known gaps (please read):**

- A private link is like a key: **anyone who gets the link can open it** until it ends or is stopped. The share pop-up says so, and "Stop sharing" is one tap. A PDF that somebody already saved cannot be taken back.
- The counter cannot tell people from machines: WhatsApp and other apps may open a link once to make a small preview, so the number can be one higher than the number of people.
- The "About me" text of the profile is on a shared CV (the pop-up says so). Do not write phone numbers or addresses there.
- The print window is the browser's, so the page layout of the PDF depends on the phone's browser. It was checked in Chrome only, not in Safari.
- The tick "Phone" says only that the person has a working SIM at sign-up. It is **not** a proof of who the person is. The checks that prove more (documents, a reference, the ID check) need trained people and are off until you switch them on (section 10).

## 10. Papers, ID checks, the checking team, company checks and references

These parts hold the most private things the app can ever keep: photos of passports and residence cards, selfies, tax and social-security numbers. They are all **switched OFF** until the people and the papers around them are ready (`FEATURE_VERIFICATION`, `FEATURE_PRIVATE_DOCUMENTS`, `FEATURE_COMPANY_CHECKS`, `FEATURE_REFERENCES`). A switched-off part does not exist: its server routes answer "not found" and the app shows no button, card or link for it. Turning on any of the first three needs `PRIVATE_FILES_KEY` (the server refuses to start without it).

| Protection | How it works | Where |
|---|---|---|
| A locked box, apart from everything else | A photo of a paper never goes to `/v1/uploads` (which is public). It goes to `POST /v1/private-files`, is **re-drawn** (this removes the hidden GPS place), made at most 2000 px wide, and **locked with AES-256-GCM using a new key of its own**. That key is locked again with the master key `PRIVATE_FILES_KEY`, which lives in the server settings, apart from the database and apart from the files. A copy of only the database, or only the folder, opens nothing. The folder `PRIVATE_DIR` must not be inside `UPLOAD_DIR`. The answer to an upload is only an id: nobody can read a photo back by its id | `modules/trust/files.ts`, `providers/vault.ts`, `lib/seal.ts` |
| Numbers are locked too | A passport, NIF or NISS number is saved as a **keyed hash** (to find the same number on two accounts) and its **last 3 characters**. The NIF, the NISS and the registry code of a company are also **sealed** in the database (AES-256-GCM, a key for each purpose, tied to the row so a copy in another row cannot be opened). The phone never gets a full number back | `lib/seal.ts`, `numberHashOf` |
| One rule for "who may look" | A company sees a paper only if **all** are true: the worker said yes, for **that job** (a job the worker applied to), the paper is one the job **lists**, the company is **verified and not suspended**, the time (7, 14 or 30 days) is not over, and the worker did not stop it. "Stop sharing", a deleted account, a taken-back tick, a suspended company and a company that lost "Verified" all end the access **at once** | `modules/trust/sharing.ts`, `documents.ts` |
| The company never gets the real file | The company opens a **marked copy**: its own name, the day and a share number are drawn across the picture. The link works **5 minutes and for one look**, only for the company that asked, is sent with `Cache-Control: no-store`, and there is no download. Every wrong case (wrong, used, old, stopped) answers the same "not found". **Every look is written in a list that the worker can read** ("Cafe Lisboa looked at Residence permit on 3 Dec"). No address of the person is saved. This is a **deterrent and a trace, not copy protection**: somebody can still take a photo of a screen | `GET /v1/companies/mine/private-view/:token`, `lib/watermark.ts` |
| A company sees only the last 3 digits | The full number of a NIF or NISS is shown only when the worker turns on "Show the number" for that one share (it is off by default). It is then drawn into the marked picture, not sent as text | `numberCard` |
| ID check | A selfie and a photo of the passport or residence card, plus the number. A trained checker looks at both. **The two photos are deleted 30 days after the decision** (the hourly clean-up deletes the file first, then the record). The person keeps only the result and its date. Work-ready (permit, NIF, NISS) rests on the ID check: if the ID check is taken back, Work-ready goes too | `modules/trust/verification.ts`, `maintenance.ts` |
| The checking team is not "users" | A team account is made only **on the server** (`npm run staff:create`), never through the website. Password of 12+ characters (kept as an **scrypt** hash) **and** a 6-digit code from an authenticator app (RFC 6238, every code works **once**). A wrong name, password or code all give the **same** answer. 5 failures lock the account for 15 minutes; the login call is also limited to 10 per 15 minutes. A session lasts at most 8 hours. `npm run staff:disable` ends a person's sessions at once | `modules/trust/staff.ts`, `db/staff-cli.ts` |
| The team screen holds nothing | `/staff` keeps the login **in memory only** (never in `localStorage`, `sessionStorage` or a cookie), so a closed tab forgets it. 15 minutes without a tap logs the person out (on the server too). A photo is fetched **only when the checker taps it**, comes with the name of the checker and the day drawn on it, is not cached, and its address is given back when the photo is hidden. Each tap is one look and is written in the log. The page is in English only, on purpose (the team is trained in one language), and is kept out of search engines | `screens/staff`, `lib/api/hooks/staff.ts` |
| Least access for the team | A **checker** sees only requests that wait for a decision. An **admin** can also open decided items, take a tick back, review a suspended agency, read the log and the list of accounts. Give "admin" to very few people. The approval of a Work-ready, tax or social-security paper needs the **last day typed from the paper** (never filled in by the app); a refusal needs a reason of 3+ letters that the person reads as plain text | `modules/trust/decisions.ts` |
| Everything the team does is written down | login, logout, open, view of a photo, approve, refuse, take back, reinstate, keep suspended: who, what, when, which item. The log never holds a number, a code, a note or a photo. Read it. There is no screen to change or delete it | `GET /v1/staff/audit` (admin) |
| A "Verified" company is checked, not bought | Five checks (NIPC, commercial registry code, no tax debt, no Social Security debt, owner or manager ID) and, for an agency, its licence. A company shows "Verified" only when **every** check of its list is good, and loses it **at once** when one is taken back, **within an hour** when one runs out (the hourly clean-up), and while it is suspended. The registry access code is sealed and **wiped after the decision**. The checks are free and cannot be paid for | `modules/trust/company-checks.ts`, `company-state.ts` |
| Agencies: "a worker never pays" | An agency page shows its licence number (to look up in the official list), the people it placed and the number of open fee complaints. **Three** fee reports from different, established accounts suspend the page until an admin looks (reports with another reason never do). The owner is told in the bell | `modules/reports/routes.ts`, `refreshCompany` |
| References | A person asks a former boss with one text message holding a link with a **192-bit secret** (only its hash is saved). The boss answers on `/r/<secret>` with **no account**: how they know the person, and three true sentences (I worked with them, the job and the dates are right, I am not family). A wrong, answered or old link (14 days) gives the **same** answer. The phone number is used once to send the text and kept only as a **keyed hash** for the flood limit (3 requests per phone per week; at most 6 references per person, one for each job, and one phone number can give a person only one). The same daily limit as login codes covers these texts, so nobody can run up the SMS bill | `modules/trust/references.ts` |
| Hourly clean-up | Ends ticks, papers, company checks and references that ran out, tells people before a permit or a company check ends (90 and 14 days before), and deletes the photos that are due. It runs inside the server; `npm run staff:maintenance` runs it by hand. It assumes **one** server process | `modules/trust/maintenance.ts` |
| Your own data | "Delete account" erases papers, photos, requests, shares, looks, ID checks and references of the person (`tx.papers.eraseUser`, `tx.verification.eraseUser`, `tx.checks.references.eraseUser`) | `modules/users/routes.ts` |
| Limits | Photos of papers: 20 per 10 minutes and **10 per person per day**, 10 MB each. At most 20 papers per person, 30 requests for papers per company per day, 5 ID checks per day, a request needs a verified company and an applicant of that job | `trustLimits`, `limit(...)` |
| Secrets stay out of logs | The API's request log writes `/v1/public/references/[secret]` and `/v1/companies/mine/private-view/[secret]`. No phone number, document number, code or comment is logged | `lib/log.ts`, `log-privacy.test.ts` |

**Check it:** the API tests try the attacks (`apps/api/test/trust-*.test.ts`, `staff-crypto.test.ts`, `migration-trust.test.ts`): a stranger, another company, a worker who did not apply, a blocked person and a company that is not verified all get "not found" or "forbidden"; a used, wrong or old view link answers the same; a stopped share closes at once; a taken-back tick or a suspended company ends every share; photos are not readable without the key and a locked value copied to another row cannot be opened; numbers are never in a response; the team cannot log in with a used code, and 5 failures lock the account; a checker cannot take a tick back; the log holds no secret; the photos of a finished check are deleted after 30 days; erasing an account erases its papers. The web side has unit tests for every screen (`screens/trust/*.test.tsx`, `screens/staff/staff.test.tsx`), and **in a real Chrome** (`apps/web/e2e/trust-*.e2e.ts`, run with `npm run test:e2e:features`): a person sends an ID check, a checker logs in on `/staff` with a real 6-digit code, opens a photo only on a tap, and approves; the tick appears; a refusal reason is shown as plain text; a company sends its checks, becomes "Verified", asks for papers, the worker allows them, and the company opens a marked copy that cannot be dragged or right-clicked; a boss answers a reference in a window with no login in three languages; every new screen fits 390, 360 and 320 px in English, Bangla and Portuguese; and with every switch off (`e2e/trust-off.e2e.ts`) nothing of it shows and the server answers "not found".

**Known gaps (please read):**

- **People are the weak point.** The whole design assumes trained checkers who read the paper, compare the face and check the register. Software cannot tell a good forgery from a real paper. Train them, give each one their own account, read the log every month, and turn off the accounts that are not needed (`npm run staff:list`).
- **No automatic ID check.** A real identity-check service (face match, document reading) is not connected. It would be the next step for a large number of people.
- A marked copy can be photographed with another phone. It makes a leak traceable (company, day, share number), it does not stop one.
- The ID-check selfie and photos exist on the server for up to 30 days after a decision. Say so in the privacy policy.
- `PRIVATE_FILES_KEY` is **one master key**. Keep it in a secret store, back it up **separately** from the database and the folder, and never change it by hand: all locked photos, sealed numbers and the staff authenticator keys depend on it. A lost key means every locked photo is lost.
- The hourly clean-up assumes **one** server. With several servers, run it on only one.
- Photos shared in **private groups** of the chat are still ordinary uploads (see the earlier gaps): move them to signed links before you turn the chat into a place for papers.
- A person who stops sharing cannot take back what a company already saw or photographed.
- The PDF layout of the CV and the new screens were checked in Chrome only.

## Go-live checklist

Copy this into an issue and tick it off.

**Must have**
- [ ] `SMS_PROVIDER=twilio` with its `TWILIO_*` settings, **tested with real phones in Portugal and Bangladesh**, a spending limit and an alert in the Twilio account, and `SMS_DAILY_LIMIT` set to what you can afford. Without it nobody can log in.
- [ ] The site runs only on **HTTPS**, and the web app and the API share one domain (the nginx example above).
- [ ] `NODE_ENV=production` (**development is the default**, so check that the first line of the server log says `MODE: production`), `APP_SECRET` set (32+ random characters, saved safely, **never changed later**), `DEV_OTP_ECHO=false`, `CORS_ORIGINS` is your exact `https://` address, `TRUST_PROXY=true` behind the proxy.
- [ ] The API listens only on `127.0.0.1`. The database accepts connections only from the API server.
- [ ] The database user is not a superuser. `.env` is not in Git.
- [ ] **Backups** of the database and of `UPLOAD_DIR` run every night, and a restore was tested.
- [ ] `npm audit` is clean and `npm ci` is used for the build.
- [ ] Tags: someone reads tag reports from day one, and adds new scam words to `TAG_BLOCKLIST`. The hourly clean-up of unused photos works (`npm run staff:cleanup-uploads -- --dry-run`).
- [ ] `ffmpeg` and `ffprobe` are installed on the API server, and `npm run staff:backfill-videos` was run once (back up `UPLOAD_DIR` first).
- [ ] **Terms of Use and Privacy Policy** pages exist and are linked from the welcome screen. The privacy policy explains what you store (name, city, photo, posts, hashed phone number, and for jobs and services the work history, training, CV links, company and bookings), why, for how long, and how to ask for deletion. It also says what a **private CV link** shows, who can open it, for how long, and how to stop it. The terms say that asking a worker for money for a job, a contract or papers is forbidden.
- [ ] **The web host does not write the secret addresses to its log** (`/c/…`, `/v/…`, `/r/…`, `/v1/public/…`, `/v1/companies/mine/private-view/…`: see the nginx example), sends `X-Robots-Tag: noindex, nofollow, noarchive` for the pages (and for `/staff`), and `/robots.txt` of the web app is served. Test it with the `curl` and `grep` from section 8. Do the same for any other log (a CDN, a load balancer, an error tool) that sees addresses.

**Before you switch on the checks and papers** (all four switches are OFF; do not switch one on until its items below are ticked, and switch them on **one at a time, in this order**, so a problem is easy to find)
- [ ] **The master key.** `PRIVATE_FILES_KEY` is made with `openssl rand -base64 32`, is **not** the same as `APP_SECRET`, is kept in a secret store (not in Git, not in the same backup as the database), and is **never changed by hand**. Without it every locked photo, sealed number and team authenticator key is lost. Keep a second copy in a safe place that two people can reach.
- [ ] **The locked folder.** `PRIVATE_DIR` is a folder **outside** `UPLOAD_DIR`, the web server never serves it, it is on an encrypted disk, only the API user can read it, and it is in the nightly backup. **Test a restore of the folder together with the key.** (A copy of the folder without the key opens nothing, and that is the point: keep the two in different places.)
- [ ] **A font for the marked copy.** The API server has a font that the mark can use (`apt install fonts-dejavu-core`). With no font the server shows **nothing** instead of an unmarked copy, so check once with a test paper: the company's name, the day and the share number must be on the picture.
- [ ] **Order of the switches.** (1) `FEATURE_PRIVATE_DOCUMENTS` (people keep papers in a box; nobody else can see them). (2) `FEATURE_VERIFICATION` (the ID check; needs the team, see below). (3) `FEATURE_COMPANY_CHECKS` (the five checks of a company; needs the team and a written way to check; it also switches the manual `npm run staff:verify-company` **off**). (4) `FEATURE_REFERENCES` (needs real SMS and `PUBLIC_WEB_URL`). The "Work-ready" tick needs (1) and (2).
- [ ] **The checking team.** Every checker has **their own** account (`npm run staff:create -- <name> checker`), the authenticator key is put on **their own phone** at that moment (it is shown once), passwords are 12+ characters, and the number of `admin` accounts is very small. Somebody runs `npm run staff:list` **every month** and turns off (`staff:disable`) the accounts that are not needed. Somebody reads the log (`/staff`, "Log", admin) every week at first.
- [ ] **Trained checkers and a written checklist:** what a real passport and residence card look like, what to do when the photo is unclear (refuse with the reason "the photo is not clear": the person may send it again), when to **not** approve (the name on the paper and on the account are different, the face is not the same, the paper looks changed), the rule "the last day is typed from the paper", and **who a checker asks when unsure** (an admin). Checkers work on a locked screen in a private room, **never take a photo or screenshot of a paper**, and are told that every look is written in the log.
- [ ] **The clean-up runs.** The server runs it by itself a minute after the start and then every hour (the log says "trust maintenance done" with counts only). Run `npm run staff:maintenance` once by hand and read the answer. It assumes **one** API process; with more than one server, switch it off on the others.
- [ ] **The ID check, by hand first.** For the first months checkers decide by hand. Before you add a service that reads documents and matches faces, sign a data processing agreement with it and update the privacy policy.
- [ ] **A lawyer reads** the terms and the privacy policy for the new parts: photos of ID papers kept 30 days after a decision, sealed NIF and NISS numbers, "show the number" sharing, the marked copy and the list of looks, the team that sees the photos, and references (a former boss gets a text message). Ask whether you need a data protection impact assessment (GDPR) before you switch on the ID check. **This is not something the code can decide.**
- [ ] **References:** `SMS_PROVIDER=twilio` works for texts to Portuguese numbers of **other people** (test with 3 real phones), `PUBLIC_WEB_URL` is your `https://` address (the server refuses `http://` in production), and the text is read by a Portuguese speaker. The daily SMS limit also covers these texts.
- [ ] **Test the whole thing on a copy first:** `npm run test:e2e:features` (a real Chrome: ID check, team login with a real code, company checks, marked copy, reference) and the same with every switch off (`npm run test:e2e`).
- [ ] **A way to say sorry.** A written answer to: a person who was refused wrongly, a company that lost "Verified" wrongly, a boss who got a text by mistake. Without it the checks hurt real people.

**Soon after launch**
- [ ] Somebody reads the **reports** every day (there is no admin screen yet), **including reported jobs, services and marketplace chats**. Decide what happens to hidden listings and repeat offenders.
- [ ] A written way to **verify a company** (who checks the official register, who runs `npm run staff:verify-company` while `FEATURE_COMPANY_CHECKS` is off, or who decides in `/staff` when it is on, how a wrong check is removed). Never give the green check without looking at the company.
- [ ] Before you turn on **payments**: use a real payment provider, grant a badge only from the provider's signed server message (never from the app), and keep the rule "a job is never sold".
- [ ] A job that **really deletes** hidden posts, replies, stories and messages of deleted accounts after the waiting time you promise (GDPR).
- [ ] Bangla and Portuguese texts are reviewed by native speakers, especially the safety texts.
- [ ] Monitor errors and `429` answers. Alert on many failed logins.
- [ ] The checking team already has 2-step safety (password and authenticator code). When the **reports** admin screen is built, put it behind the same team login.
- [ ] Before building real calls: a signalling server, a TURN server, and a new permission screen for camera and microphone.
