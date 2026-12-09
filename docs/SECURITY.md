# Security

This page says what protects the app, where it is in the code, and how you can check it yourself. Read the **[go-live checklist](#go-live-checklist)** at the end before you invite real people.

If you find a security problem, please do not post it in a public issue. Use GitHub's "Report a vulnerability" button on the repository, or write to the e-mail address you put in `SECURITY_CONTACT` below.

> `SECURITY_CONTACT`: *(add your e-mail address here before launch)*

## 1. Login (phone number and code)

| Protection | How it works | Where |
|---|---|---|
| Phone numbers are not stored | Only a **keyed hash** of the number (made with `APP_SECRET`) and the country are saved. A stolen database does not give phone numbers | `modules/auth/service.ts`, `lib/crypto.ts` |
| Login codes are not stored | The 6-digit code is stored as a **keyed hash** tied to that one request. It lives **5 minutes** | `modules/auth/service.ts` |
| Guessing is stopped | **5 tries** per code (the try is counted *before* the check, so many parallel guesses cannot win). **5 codes per hour** per number. **60 seconds** between codes. One identical error for every wrong case, so an attacker learns nothing | `modules/auth/service.ts` |
| Route limits | `otp/request`: 10 per hour. `otp/verify`: 20 per hour. `refresh`: 60 per hour (per IP) | `plugins/security.ts` |
| The access token is short | 15 minutes. The web app keeps it **in memory only**, never in `localStorage`, `sessionStorage`, a cookie or the address | `lib/api/http.ts` |
| The refresh token is safe | A random token in a cookie that is `httpOnly`, `SameSite=Lax`, `Path=/v1/auth` (and `Secure` in production). Stored only as a **SHA-256 hash**. It can be used **once**: every refresh gives a new one. If an old one is shown again, somebody copied it, and the **whole login family is cancelled** | `modules/auth/service.ts` |
| Cross-site tricks | The cookie routes also check the `Origin` header against the allow-list | `modules/auth/routes.ts` |
| Logout | Cancels the session on the server and clears the cookie. If the server cannot be reached, the login on this device still ends | `lib/session.ts` |
| Codes in logs | In production the code is **never printed**, and the phone number is always masked (`+351*****678`) | `providers/sms.ts` |
| Real SMS is safe | The Twilio sender serves only **+351 (Portugal) and +880 (Bangladesh)** numbers, even if a caller forgot to check. It never follows a redirect (a redirect could carry the password to another site), cuts a slow answer after 10 seconds, and its errors and the log never hold the phone number or the code. If the SMS company fails, the code is deleted at once (it cannot be used and does not count against the person) and the app answers "try again in a moment" | `providers/sms.ts`, `modules/auth/service.ts` |
| A bill that bots cannot run up | `SMS_DAILY_LIMIT` (default 500) is the most codes the whole app sends in 24 hours. The log warns at 80% and shows an error at 100%, and then the app answers "try again later" until the number drops. The trade-off: bots that reach the limit can also block real people for a while, so keep the per-IP limits on and watch the log. Set a spending limit and an alert in the SMS company's own account too | `modules/auth/service.ts`, `config.ts` |
| No console SMS in production | The API refuses to start in production with `SMS_PROVIDER=console` (it sends nothing, so nobody could log in) | `config.ts` |

**Check it:** `npm test -w @banglarmokh/api` runs `auth.test.ts`. It covers wrong, used and foreign codes, locking a code after too many tries, the wait between codes, fake tokens (wrong key, wrong audience, "alg none"), refresh-token rotation and replay, the cross-site guard, and a deleted account being cut off at once. In the browser, open the developer tools, then *Application*: you will see no token in storage, and the `bm_rt` cookie marked `HttpOnly`.

## 2. The API

| Protection | Detail |
|---|---|
| Security headers | `@fastify/helmet`: `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, no sniffing, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-site` |
| CORS allow-list | Only the exact addresses in `CORS_ORIGINS`. In production `*` is refused and every address must be `https://` |
| Rate limits | 240 requests per minute for each logged-in person (or IP). Stricter limits on writing: posts 30 per hour, replies 60 per hour, stories 20 per hour, reports 20 per hour, the @ name list 90 per minute, messages 120 per minute, uploads 30 per 10 minutes (and 150 a day), search 60 per minute, tag suggestions 120 per minute, delete account 3 per hour. The jobs, services and bookings routes have their own limits (see section 4) |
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
| Payments are off | "Get verified", "Pro" and "Boost job" open a **"coming soon"** sheet. It has **no box** for a card, MB WAY or Multibanco detail, the Pay button is off, and the server has **no payment route**. So nothing can be paid, nothing can be granted, and nobody can type a payment detail into the app | `components/market/PaymentSheet.tsx` |
| No fake staff names | A job title, service title or company name that contains "banglarmokh", "moderator", "official", "verified" or "staff" is refused | `modules/marketplace/guards.ts` |
| No sensitive numbers | Every marketplace text refuses bank card numbers, IBANs and passport-like numbers (`sensitive_data`) | `modules/marketplace/guards.ts` |
| Who can write to whom | Normal chats are for friends only. A chat that starts from a job or a service is a **marketplace chat** and can only be opened from the listing: a person can write to the owner of a job or a service; an employer can write **only to a person who applied** to one of their jobs; the two people of a booking can write to each other. Nobody can message a stranger out of the blue | `modules/chats`, `modules/jobs`, `modules/services`, `modules/companies`, `modules/bookings` |
| A warning inside the chat | Every marketplace chat shows a yellow note at the top ("Never pay money to get a job or a service. Do not send bank, card or passport numbers.") with a **Report this chat** link | `components/chat/MarketTools.tsx` |
| Reports | A job or a service can be reported (fake offer, money asked, other scam, hate, false information, other). After 3 reports from trusted accounts it is hidden automatically, like a post. The person can block the owner in the same step | `modules/reports` |
| Your CV is private | Only you can read your CV. When you apply, the employer gets a **copy** for that one job, and only the company that owns the job can read it. Sending the CV in a chat needs a pop-up that names who gets it, and then sends **one plain text message** | `modules/cv`, `modules/companies`, `CvChip` |
| The booking address | The provider sees the address of a booking **only after accepting it**. Before that, the server hides it (not only the screen) | `modules/marketplace/mappers.ts` |
| Only the owner can change | Every change to a job, company, service, booking, applicant or question checks that it is yours. If it is not, the server answers "not found" (404), so nobody can learn which ids exist | all `routes.ts` files |
| Limits on writing | Per person per hour: create a company 5, create a job 10, create a service 10, apply 30, ask a question 30, book 20, save the CV 30, start a chat from a listing 30 | `limit(...)` in each route |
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
| The CV on paper | The PDF file name is built from letters, marks and numbers only (no slash, dot, quote or tag). Whatever is typed in a CV box is shown as plain text, also on the paper copy |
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
- `COOKIE_SECURE` is `false`.

**Check it:** `apps/api/test/config.test.ts`.

## 7. Packages

- `npm audit` reports **0 known vulnerabilities** (checked on 2026-12-03). Run it again before each release, and turn on Dependabot or Renovate on GitHub.
- `package-lock.json` is committed. In CI and on the server use `npm ci`, not `npm install`, so you get exactly the tested versions.
- **Install scripts are turned off** (`.npmrc` has `ignore-scripts=true`). A package can run any program on your computer while it is being installed (this is how several real npm attacks spread). With this line, a bad package cannot do that. The project needs none of these scripts: `better-sqlite3` and `sharp` come with ready-made files for Windows, macOS and Linux (x64 and arm64), so `npm install` never has to compile C++ code either. Commands you start yourself (`npm run dev`, `npm test`) still work as normal.
- If your system is not on that list (for example an unusual Linux), build the SQLite engine yourself once: `npm rebuild better-sqlite3 --ignore-scripts=false` (needs a C++ compiler and Python).
- Install only from the official npm registry. Check any new package before you add it (age, weekly downloads, who owns it, and whether it has install scripts).

## 8. Server example (nginx)

The web app and the API should look like **one website** to the browser. The proxy below serves the built web files and forwards `/v1` and `/uploads` to the API. That keeps the cookie on one domain (the safest setup) and lets you send the security headers as real HTTP headers, which is stronger than the meta tag (for example `frame-ancestors` only works as a header).

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name app.example.com;
    # ssl_certificate / ssl_certificate_key: use Let's Encrypt (certbot)

    root /var/www/banglarmokh/web;            # the folder apps/web/dist
    client_max_body_size 45m;                 # a little more than the 40 MB video limit

    # Security headers for every answer
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "no-referrer" always;
    add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=()" always;
    add_header Cross-Origin-Opener-Policy "same-origin" always;
    add_header Content-Security-Policy "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-ancestors 'none'" always;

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
        add_header Cache-Control "public, max-age=31536000, immutable";
        add_header X-Content-Type-Options "nosniff" always;
    }

    # Every other address is the app (single-page app). Never cache index.html.
    location / {
        try_files $uri /index.html;
        add_header Cache-Control "no-cache";
        add_header X-Content-Type-Options "nosniff" always;
    }
}
```

Notes:

- nginx forgets the `add_header` lines of the outer block when a `location` has its own `add_header`. That is why the two locations repeat `X-Content-Type-Options`. If you add more headers in a location, copy the security headers there too, or use `include security-headers.conf;`.
- The `Permissions-Policy` above switches the camera and microphone **off** for the whole site. When real calling is built, change it to `camera=(self), microphone=(self)`.
- Start the API with `TRUST_PROXY=true`, `HOST=127.0.0.1` (so only the proxy can reach it) and `NODE_ENV=production`.
- The `Host` of the proxy and `CORS_ORIGINS` must match your real address, for example `CORS_ORIGINS=https://app.example.com`.

## Go-live checklist

Copy this into an issue and tick it off.

**Must have**
- [ ] `SMS_PROVIDER=twilio` with its `TWILIO_*` settings, **tested with real phones in Portugal and Bangladesh**, a spending limit and an alert in the Twilio account, and `SMS_DAILY_LIMIT` set to what you can afford. Without it nobody can log in.
- [ ] The site runs only on **HTTPS**, and the web app and the API share one domain (the nginx example above).
- [ ] `NODE_ENV=production`, `APP_SECRET` set (32+ random characters, saved safely, **never changed later**), `DEV_OTP_ECHO=false`, `CORS_ORIGINS` is your exact `https://` address, `TRUST_PROXY=true` behind the proxy.
- [ ] The API listens only on `127.0.0.1`. The database accepts connections only from the API server.
- [ ] The database user is not a superuser. `.env` is not in Git.
- [ ] **Backups** of the database and of `UPLOAD_DIR` run every night, and a restore was tested.
- [ ] `npm audit` is clean and `npm ci` is used for the build.
- [ ] Tags: someone reads tag reports from day one, and adds new scam words to `TAG_BLOCKLIST`. The hourly clean-up of unused photos works (`npm run staff:cleanup-uploads -- --dry-run`).
- [ ] `ffmpeg` and `ffprobe` are installed on the API server, and `npm run staff:backfill-videos` was run once (back up `UPLOAD_DIR` first).
- [ ] **Terms of Use and Privacy Policy** pages exist and are linked from the welcome screen. The privacy policy explains what you store (name, city, photo, posts, hashed phone number, and for jobs and services the CV, company and bookings), why, for how long, and how to ask for deletion. The terms say that asking a worker for money for a job, a contract or papers is forbidden.

**Soon after launch**
- [ ] Somebody reads the **reports** every day (there is no admin screen yet), **including reported jobs, services and marketplace chats**. Decide what happens to hidden listings and repeat offenders.
- [ ] A written way to **verify a company** (who checks the official register, who runs `npm run staff:verify-company`, how a wrong check is removed). Never give the green check without looking at the company.
- [ ] Before you turn on **payments**: use a real payment provider, grant a badge only from the provider's signed server message (never from the app), and keep the rule "a job is never sold".
- [ ] A job that **really deletes** hidden posts, replies, stories and messages of deleted accounts after the waiting time you promise (GDPR).
- [ ] Bangla and Portuguese texts are reviewed by native speakers, especially the safety texts.
- [ ] Monitor errors and `429` answers. Alert on many failed logins.
- [ ] Add 2-step safety for moderators and admins when the admin screen is built.
- [ ] Before building real calls: a signalling server, a TURN server, and a new permission screen for camera and microphone.
