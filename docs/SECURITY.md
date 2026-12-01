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

**Check it:** `npm test -w @banglarmokh/api` runs `auth.test.ts`. It covers wrong, used and foreign codes, locking a code after too many tries, the wait between codes, fake tokens (wrong key, wrong audience, "alg none"), refresh-token rotation and replay, the cross-site guard, and a deleted account being cut off at once. In the browser, open the developer tools, then *Application*: you will see no token in storage, and the `bm_rt` cookie marked `HttpOnly`.

## 2. The API

| Protection | Detail |
|---|---|
| Security headers | `@fastify/helmet`: `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, no sniffing, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-site` |
| CORS allow-list | Only the exact addresses in `CORS_ORIGINS`. In production `*` is refused and every address must be `https://` |
| Rate limits | 240 requests per minute for each logged-in person (or IP). Stricter limits on writing: posts 30 per hour, replies 60 per hour, stories 20 per hour, reports 20 per hour, messages 120 per minute, uploads 30 per 10 minutes, delete account 3 per hour |
| Small requests | JSON bodies are limited to 128 KB. Files go through `/v1/uploads` only |
| Checked input | Every request body, query and parameter is checked with a zod schema before any code runs |
| Whitelisted output | Every answer is shaped by a schema, so a new database column can never leak by accident (for example the phone hash) |
| No caching of private data | `Cache-Control: no-store` on API answers |
| SQL injection | All queries are built with Kysely and parameters. There is no string-built SQL with user input |
| Privacy tiers | Posts can be public, friends-only or group-only. Friends-only means only friends can read them, and group posts are for members |
| Friends-only messages | You can only start a chat with a friend. Blocking someone hides you from each other (profile, search, chats) and ends the friendship |
| Upload ownership | Only the person who uploaded a file can attach it to something |
| Sensitive numbers | The server refuses bank card numbers, IBANs and passport-like numbers in **public and group posts, replies on those posts, and public story captions** (error code `sensitive_data`). It does not read private chats |
| Moderation | A post, reply or story is **hidden automatically after 3 reports from trusted accounts** (accounts older than 24 hours). Reports from brand-new accounts do not count, so a fake account cannot hide real posts |
| Your own data | `DELETE /v1/me` (the "Delete account" button) removes the account from view. A purge job is still to be written (see the checklist) |

**Check it:** `security.test.ts` checks that **every** private route answers 401 without a login (and that a new public route cannot appear by accident), the headers, CORS, huge requests, "make myself admin" fields, prototype pollution, SQL and HTML text, and that internal errors never show details. Also `sensitive.test.ts` and `reports.test.ts`. To see the headers yourself: `curl -i http://localhost:4000/healthz`.

## 3. Uploads (photos, videos, voice messages)

- The real type is found by reading the **first bytes** of the file (magic bytes), not by trusting the file name or the type the browser says. Allowed: JPG, PNG, WebP photos; MP4 and WebM videos; M4A, OGG and WebM voice. A picture cannot pass as a video, or the other way round.
- Only the formats above are accepted, so an **SVG** (which can carry a script) is refused. The same rule is in the web app: icons and the logo are plain PNG files.
- Photos are **re-encoded to WebP** with `sharp`. This removes GPS position, camera data (EXIF) and anything hidden in the file.
- Size limits: photo 10 MB, video 40 MB, voice 5 MB. One file per request. A tiny file that expands into a gigantic picture (a "decompression bomb") is refused. At most 150 uploads per person per day.
- Files get a **random 32-character name**. The original file name is never used.
- Files are served with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`, so even a wrong file could not run a script.
- **Known limit:** a file is public to anyone who has its long address. Videos are checked but not re-encoded, so their metadata stays.

**Check it:** `uploads.test.ts` sends files that only pretend to be pictures, a decompression bomb, files that are too big, and path tricks, and expects each one to be refused. It also checks that GPS data is removed and that a person's files are removed when they delete their account.

## 4. The web app (in the browser)

| Protection | Detail |
|---|---|
| Strict Content-Security-Policy | The production build has `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`. So no script, picture, font or request from another website can load, even if something were injected. Checked in Chrome on 16 screens: **no violations** |
| No injected HTML | The code never uses `dangerouslySetInnerHTML`, `innerHTML` or `eval`. React escapes all text |
| Pictures and videos | Only addresses that look exactly like `/uploads/<32 hex letters>.<webp\|jpg\|png\|mp4\|webm\|m4a\|ogg>` are shown. Anything else (another website, `javascript:`, `data:`) is ignored |
| Links in stories | Only **https** links without a user name or password. The person sees the **full address and a warning** before opening. The link opens in a new tab with `rel="noopener noreferrer nofollow"`. The server checks the link again |
| No tracking | `Referrer-Policy: no-referrer`. No analytics, no fonts or scripts from other websites (fonts are bundled) |
| Public story warning | When a story is public, the screen says: never write phone, passport or bank numbers |
| Calls | **The call screens are a preview.** They never ask for the camera or the microphone and send nothing. Each screen says so, and an automatic test checks that `getUserMedia` is never called |
| Keyboard and screen readers | Pop-ups trap the focus and close with Escape. Auto-advance of stories stops when the person prefers reduced motion. Decorative patterns are hidden from screen readers and from high-contrast mode |

**Check it:** build and open the preview: `npm run build && npm run preview -w @banglarmokh/web`, then look at the page source: you will see the `Content-Security-Policy` meta tag. In the browser console there must be no "Refused to ..." messages.

## 5. The server refuses unsafe settings

The API **will not start** in production if:

- `APP_SECRET` is missing or shorter than 32 characters;
- `DEV_OTP_ECHO` is `true` (it would show login codes to everyone);
- `CORS_ORIGINS` contains `*`, or an address that does not start with `https://` (only `localhost` is allowed for trials);
- `RATE_LIMIT` is `false` (it would allow guessing login codes);
- `COOKIE_SECURE` is `false`.

**Check it:** `apps/api/test/config.test.ts`.

## 6. Packages

- `npm audit` reports **0 known vulnerabilities** (checked on 2026-12-01). Run it again before each release, and turn on Dependabot or Renovate on GitHub.
- `package-lock.json` is committed. In CI and on the server use `npm ci`, not `npm install`, so you get exactly the tested versions.
- **Install scripts are turned off** (`.npmrc` has `ignore-scripts=true`). A package can run any program on your computer while it is being installed (this is how several real npm attacks spread). With this line, a bad package cannot do that. The project needs none of these scripts: `better-sqlite3` and `sharp` come with ready-made files for Windows, macOS and Linux (x64 and arm64), so `npm install` never has to compile C++ code either. Commands you start yourself (`npm run dev`, `npm test`) still work as normal.
- If your system is not on that list (for example an unusual Linux), build the SQLite engine yourself once: `npm rebuild better-sqlite3 --ignore-scripts=false` (needs a C++ compiler and Python).
- Install only from the official npm registry. Check any new package before you add it (age, weekly downloads, who owns it, and whether it has install scripts).

## 7. Server example (nginx)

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
- [ ] A real **SMS provider** is added (`apps/api/src/providers/sms.ts`) and tested with a real phone. Without it nobody can log in.
- [ ] The site runs only on **HTTPS**, and the web app and the API share one domain (the nginx example above).
- [ ] `NODE_ENV=production`, `APP_SECRET` set (32+ random characters, saved safely, **never changed later**), `DEV_OTP_ECHO=false`, `CORS_ORIGINS` is your exact `https://` address, `TRUST_PROXY=true` behind the proxy.
- [ ] The API listens only on `127.0.0.1`. The database accepts connections only from the API server.
- [ ] The database user is not a superuser. `.env` is not in Git.
- [ ] **Backups** of the database and of `UPLOAD_DIR` run every night, and a restore was tested.
- [ ] `npm audit` is clean and `npm ci` is used for the build.
- [ ] **Terms of Use and Privacy Policy** pages exist and are linked from the welcome screen. The privacy policy explains what you store (name, city, photo, posts, hashed phone number), why, for how long, and how to ask for deletion.

**Soon after launch**
- [ ] Somebody reads the **reports** every day (there is no admin screen yet). Decide what happens to hidden posts and repeat offenders.
- [ ] A job that **really deletes** accounts and their files after the waiting time you promise (GDPR).
- [ ] Bangla and Portuguese texts are reviewed by native speakers, especially the safety texts.
- [ ] Monitor errors and `429` answers. Alert on many failed logins.
- [ ] Add 2-step safety for moderators and admins when the admin screen is built.
- [ ] Before building real calls: a signalling server, a TURN server, and a new permission screen for camera and microphone.
