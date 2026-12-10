# Design

The look of the app follows the **"Culture bg" design**: a set of phone screens (390 × 844) made in Claude Design. It has a flat, calm look: white cards on a soft grey page, a deep green as the main colour, a little coral red, rounded corners and thin line icons. We copied its boxes, paddings, corners, colours, text sizes and icons, screen by screen.

The design calls its app **Shetu**. That is only a working name. The name in the app stays **BanglarMokh**. The design was used as a picture to follow; none of its code is inside the app. Every text, feature and screen of the app is kept; only the look changed.

## The frame of the app

| Part | What it has |
|---|---|
| **Home header** (top of the feed, Jobs and Services) | one thin row (60 px): the logo and name, a search button, a bell with a red number for new notifications (`9+` from ten), and your round picture (opens your profile). There are no tabs under it any more. The whole row **folds away while you scroll down** and comes back as soon as you scroll up (or reach the top, or open another screen), which gives the screen about 55 px more room for posts. |
| **Mode switch** (under the header on Jobs, Services and the company portal) | a two-part switch: **Worker / User** and **Company / Agency**. |
| **Bottom bar** (the only bar) | five buttons: **Home, Community, Chat, Jobs, Services**. The five share the width equally, so they also fit a 320 px phone: the words are 11 px, and 10 px on phones narrower than 360 px, so a long word like "Comunidade" never touches its neighbour. Chat shows a red number for unread chats. Community shows a red dot when there are new friend requests. Jobs and Services show a red dot when something is new there (for example an applicant or a booking). Every button keeps its words. The old big green "+ Post" button is gone: the post box at the top of Home starts a post. The company portal has no bar. |
| **Community** (bottom bar, `/community`) | the title, a Friends \| Groups switch (a red number on Friends for new requests), and under it the Friends screen (Requests, Suggestions, Your friends) or the Groups screen (search, filters, city and topic groups). The side lives in the address (`?view=groups`), so a link opens the same side. The old addresses `/friends` and `/groups` still work: they forward to Community and keep `?tab=`. |
| **Home feed** (`/`) | from top to bottom: the post box (with Photo / Video, NIF help and Share a room), a row of **tall story cards**, **one line that warns about scams** with a *Learn more* link, and then the posts (the groups and friends strip comes after the first post). A story card is 100 × 160 px: *Create story* first, then yours, then your friends'. It shows the story's own picture, or its coloured background with the first words. A green ring around the small round picture means a story you have not seen. About three and a half cards show, so the row clearly scrolls sideways. The old topic filter chips are gone: the feed always shows everything the person may see. |
| **Safety page** (`/safety`, from *Learn more*) | five short rules (never pay to get a job, keep secret numbers secret, see it before you pay, look for the Verified tick, report and block) and what to do if you already paid. It only shows text. It has no bottom bar and sends nothing. |

On a 390 × 844 phone the header and the bar together are now 139 px tall (they were 193 px), and the first post starts about 442 px from the top (it was about 536 px). In Portuguese the scam line needs three lines, so the first post starts at about 460 px on a 360 px phone.

Screen readers hear the real numbers and words ("Chat, 12 unread", "Jobs, something new", "Community, new friend requests", "Nusrat, new story"), not only the pictures. The tests for this are in `components/layout/BottomNav.test.tsx`, `HomeHeader.test.tsx`, `components/story/StoryRail.test.tsx`, `screens/feed/Feed.test.tsx`, `screens/safety/Safety.test.tsx`, `screens/community/Community.test.tsx` and `routes.test.tsx` (the old addresses).

## Where things live

| What | Where |
|---|---|
| Colours, fonts, sizes | `apps/web/src/styles/index.css`, in the `@theme` block (Tailwind CSS 4). Older screens use class names like `slate-500`, `ptGreen-600` and `ptRed-500`. The names stayed, but the colours behind them are now the Culture bg colours, so one change in this file changes the whole app. |
| Basic parts | `components/ui`: Button (primary, outline, soft, tile, ghost, danger, light), IconButton and IconLink, TopBar, Chip (FilterPills and Segmented), Sheet (pop-up from the bottom), ConfirmSheet, Toast, Avatar, SearchField, Note (the yellow safety note), Switch, States (loading, error, empty) |
| Page frame | `components/layout`: HomeHeader, BottomNav, MainLayout (with the mode switch), Screen, PhoneFrame |
| Jobs and services parts | `components/market`: Field (one labelled box), Stars, PaymentSheet |
| Icons | Thin line icons in the style of Feather (MIT licence), drawn as small inline SVG pictures. The shapes are in `components/ui/icon-shapes.ts`. A few more come from Lucide (ISC licence), listed in `components/ui/Fa.tsx`. Screens write `<Fa name="house" />`. To add an icon, add its shape to `icon-shapes.ts` or import it from `lucide-react` in `Fa.tsx`. The credit is in [third-party-notices.txt](../apps/web/public/third-party-notices.txt) |
| Fonts | **Plus Jakarta Sans** (English and Portuguese) and **Hind Siliguri** (Bangla), bundled with the app from the `@fontsource` packages. Nothing loads from another website, so the strict Content-Security-Policy stays closed |

### The main colours

| Name | Colour | Used for |
|---|---|---|
| `ptGreen-600` (brand) | `#0A5C45` | buttons, chosen tabs, links, the first half of the name |
| `ptRed-500` / `ptRed-600` | `#D13C28` / `#B5341F` | counters, dots, errors, red buttons, the second half of the name |
| `ink` | `#15201B` | titles and main text |
| `muted` / `muted-2` | `#55615B` / `#6A746F` | small grey text |
| `page` / `field` / `line` | `#F2F4F3` / `#F7F8F7` / `#E3E7E5` | page background, text boxes and inner rows, thin borders |
| `note` / `note-ink` | `#FBF1E1` / `#5C3D00` | the warm yellow safety notes ("never pay a fee", "never send a passport photo") |
| `night` | `#0B141A` | dark screens: calls, the story viewer, the company card |

## Where we differ from the design, on purpose

| What | Design | Here | Why |
|---|---|---|---|
| Text boxes on iPhone | 14 to 15 px text | **16 px on iPhone and iPad only**, the design size everywhere else | iPhone Safari zooms the whole page when it sees text smaller than 16 px in a box. The rule is at the end of `index.css` (`@supports (-webkit-touch-callout: none)`) |
| Name of the app | Shetu | **BanglarMokh** | Shetu is only a working name |
| Jobs and Services tabs | a note: "this is a separate verified portal, its screens are designed next" | the **real Jobs and Services screens** | the app already has them (and the company portal, bookings and CV). They use the same parts and the same look, see below |
| Language button | none in the header | the language (বাংলা, English, Português) is chosen on the Welcome screen and in **Settings** | the design's header has no room for it. The choice is still saved on the account |
| Payments | none | a **"coming soon" sheet** with no box for card details | no payment provider is connected, and a fake form could trick people. See [SECURITY.md](SECURITY.md#4-jobs-services-and-bookings-the-marketplace) |
| Calls | call screens | the same screens, but calls stay a **preview** | there is no real call yet. Every call screen says so |
| Post box, groups and friends strip, post cards, tags | rounded 20 px cards | **Facebook's standard boxes**: full-width white cards with thin grey gaps, a round 40 px picture, a pill-shaped "What's on your mind" box, three equal buttons, round pill tags. The colour stays the brand green (not Facebook blue) | the owner asked for the same box design and paddings as Facebook. Only the shape follows Facebook; the words, links and colours are the app's own |

**Kept from the app:** only a company can have the green Verified check, never a person. It means "the team looked at this company". It is not for sale.

**Known small gap:** `muted-2` (`#6A746F`) is 4.8 : 1 on white, but 4.4 : 1 on the grey page. That is a hair under the 4.5 : 1 that small text should have. Use `muted` (6.5 : 1) for small text that sits on the grey page.

## Screens the design does not have

The design has no Jobs, Services, company portal, bookings, CV or pop-up sheets for them. These screens use the same parts and the same look: grey page, white rounded cards (20 px corners), grey inner rows, bold titles, small coloured tags, buttons at least 40 px tall (44 px for round buttons), line icons on the filter chips, and the yellow safety note.

## Posts like Facebook: photos, preview and comments

These parts are not in the Culture bg design. They follow Facebook's well-known way of working, in the app's own colours.

| Part | How it works | Where |
|---|---|---|
| **Post card** | A white card, full width. Top row: round picture, name (15 px bold), place, time and who can see it. Then the text, the pictures, one grey line with the counts, and three equal buttons: **Helpful, Comment, Share**. Tags (topic, "Question", "Solved") are round pills. | `components/post/PostCard.tsx`, `parts.tsx` |
| **Photo grid** | 1 photo: its own shape, but never taller than 5:4 or wider than about 2:1. 2 photos: side by side (or one above the other when the first is wide). 3 photos: one big and two small. 4 photos: 2 × 2. 5 or more: two on top and three below, and the last one says **+3** when there are more than five. A video shows one tile with a play button. | `components/post/MediaGrid.tsx`, rules in `lib/media.ts` (`gridLayout`, with tests) |
| **Open the photos** | Tap a photo: the full **post page** opens, with every photo one under the other and the comments below. | `screens/post/PostDetail.tsx` |
| **Open the comments only** | Tap **Comment** or the "12 comments" line: a **comments panel** slides up with only the comments and the box to write. The post itself is not shown again. | `components/comments/CommentsSheet.tsx` |
| **Replies to replies** | Under each comment: **Helpful · Reply · time**. A reply can have replies, two levels deep. A deeper answer stays on the second level and starts with **@Name**, so a long chat never becomes a narrow staircase. "View 2 replies" opens a folded branch. While you reply, a bar says **Replying to Name** with a Cancel button. | `components/comments/Comments.tsx` |
| **Comment rows** | Facebook's sizes: a 32 px picture for a comment and 24 px for a reply, a grey bubble, and a thin line under it. A one-line comment is **66 px** tall (52 px bubble + 14 px line), "View 2 replies" under it makes **92 px**, and comments are 4 px apart. The small words (Helpful, Reply, Report) are 12 px tall but each has an invisible **44 px** tap area that reaches up over the last line of the comment. Very short words are at least 28 px wide, so even "Útil" gets 44 px. No two areas overlap and none covers another button or link. The "View 2 replies" row gets **36 px** (not 44): this is the most that fits without covering the name of the next comment | `components/comments/Comments.tsx` (`TAP`, `TAP_ROW`) |
| **Loading shapes** | While comments load, grey shapes of the same size as real comments pulse softly (they stay still when the phone asks for less movement). The page does not jump when the real comments arrive | `components/comments/CommentSkeleton.tsx` |
| **@names** | Type **@** in the comment box: a list of up to 8 people who can see the post (friends first, then people in this post, then friends of friends). It gets shorter as you type. Tap, or use the arrow keys and Enter, and the name is written into the box; Escape closes only the list. The name is saved as a **real mention** only if the text still says exactly that name at that place when you send. The comment shows the name as a green link. The person gets one alert (**Settings → Mentions**: everyone, friends only, no one) | `components/comments/MentionPicker.tsx`, `MentionText.tsx`, `lib/mentions.ts` |
| **Create post** | Up to **10 photos** or **one video** (not both). A normal post can be only photos, with no words; a question for help always needs words **and at least one tag**. Under the words, the **real feed grid** shows how the photos will look (made by the same `MediaGrid` as the feed, so it can never differ), with the line **"This is how it will look in the feed"**. Tap a photo for **Make first** and **Remove**. A small **+ Add more** button adds the next photos. Each photo is **shrunk to 1600 px and sent as soon as it is picked**, with a small circle that fills; pressing **Post** only waits for the unfinished ones. The **Preview** button opens the real post card as it will look in the feed, with nothing sent yet. **Keep editing** goes back, **Post now** sends it. A short yellow note says not to show passport, residence card, tax or bank papers in a photo. | `screens/post/CreatePost.tsx`, `components/post/PostPreview.tsx`, `lib/photo-uploads.ts`, `lib/upload.ts` |
| **Tags** | Under the words: a tag box with up to **5** tags. It suggests what people really use (with how many posts), then the starter tags (#nif, #aima, #room, #job, #health, #papers, #language). A tag is written in one standard form, so #Room and #room are one tag and a Bangla tag like #ঘর stays whole. A tag with 7 or more digits, an @, or a blocked word is refused with a plain sentence. In a post, a tag is a green link that opens the tag page. | `components/post/TagInput.tsx`, `packages/contracts/src/tags.ts` |
| **Search** | One page at `/search`, opened from the magnifier in the top row. Before typing: **Trending tags** (people, not posts) and **Recent searches** (kept on this phone only, with a Clear button). When you type, tabs appear: **Top, Posts, People, Groups, Jobs, Services**. **Top** shows a few of each with "See all". Each tab has its own **Filters** button (a sheet from the bottom; the last button says how many results, like "Show 42 posts"), and the chosen filters show as chips you can remove. Typing **#room** opens the **tag page**: a header with the post count, a **Report tag** link, and the posts. Everything you chose lives in the address (`q`, `tab`, `city`, `type`, `when`, `sort`), so a link opens the same search, and every value is checked against a fixed list. Search needs 2 letters. | `screens/search/*`, `lib/recent-searches.ts` |

**Facebook blue is not used.** The "Helpful" button, links and pills use the brand green, so the app does not look like a copy.

**Check it:** `MediaGrid.test.tsx` and `lib/media.test.ts` (all layouts), `PostCard.test.tsx`, `comments/comments.test.tsx` (branching, "Replying to", the panel), `comments/mentions.test.tsx` and `lib/mentions.test.ts` (the @ list, keys, places that move while you edit), and the browser tests `e2e/comments.e2e.ts` (real sizes and tap areas) and `e2e/search.e2e.ts` (type, filter, tag page, recent searches, in three languages at phone size), `CreatePost.test.tsx` (upload, remove, preview, limits), `screens/search/Search.test.tsx`. The demo data (`npm run seed` in `apps/api`) has posts with 1, 2, 3, 4, 5 and 8 photos, made from small pictures the app draws itself, so you can see every layout.

## Profile, work card and CV

The profile is the place where a person shows who they are for work, with as little typing as possible, and where the CV comes from. One person types a fact once: the profile fills the CV, the application for a job, and the chat message with the CV.

| Part | How it works | Where |
|---|---|---|
| **Profile tabs** | **Overview · Work & CV · Posts · Photos**. On another person's profile, the Work tab shows only what the work card rules allow (see [SECURITY.md](SECURITY.md#9-profile-work-card-cv-and-private-links)); a stranger gets "nothing to show yet" and never learns what is hidden | `screens/profile/Profile.tsx`, `WorkPanel.tsx` |
| **Checks (ticks)** | A small row under the name: **Phone** now, with the date. "What do the ticks mean?" opens a sheet that says what each check means in plain words, and says that a tick is **not** a promise of a job and does **not** prove that a person is honest. ID, Work-ready and References are in the design, and show up only when the people and papers for them exist | `screens/profile/TrustStrip.tsx` |
| **Open to work** | A small green pill under the name and the trade ("Open to work", or "Open to work from Feb 1, 2027" when the start is in the future). The person chooses who sees it: employers (default), everyone, or nobody | `screens/profile/EditWork.tsx` |
| **Switch account** | The small button next to the profile switches between **Personal profile** and **Company page**, so a person who posts jobs does not hunt for it | `screens/profile/AccountSwitch.tsx` |
| **Work & CV tab** | The jobs a person did (newest first, the one they still have on top) and the training and licences they hold. On your own page every row can be changed and there are "Add a job" and "Add training or licence" buttons. A pop-up has only the fields that matter (title, employer, city, from, until or "I still work here"). The months use the phone's own month picker, so nobody types a date | `WorkPanel.tsx` |
| **Edit profile** | One page for the cover and profile photo, name, Bangla name, bio, city, district and area, trade, skills (chips, at most 12), languages with a level, "open to work", and who can see the work card. A grey line under each switch says what it does | `screens/profile/EditProfile.tsx`, `formParts.tsx` |
| **CV page** (`/cv`) | The CV is made from the profile, never typed again. Choose the **language of the paper** (Português, English, বাংলা) independently of the language of the app, then **Show my photo**, **Show my checks and a QR code**, and **Show a phone number** (typed here, for this paper only). A **live preview** shows one A4 page. Two buttons: **Share a private link** and **Download PDF**. Below: the links already shared (how many times each was opened, until when, **Stop sharing**) and **Make a new QR code** | `screens/cv/CvPage.tsx`, `CvPaper.tsx`, `ShareCvSheet.tsx` |
| **The paper** | A plain A4 page: name, trade and city, about me, languages, skills, work history, training, the checks with the QR code. The words of the paper (headings, levels, months) follow the language chosen for the paper. It prints on **one page**, with none of the app around it | `CvPaper.tsx`, print rules at the end of `styles/index.css` |
| **Share pop-up** | Lists what the link will show **before** it is made, lets the person choose 1, 7 or 30 days, and then shows the address once with **Copy**, **WhatsApp** and a **QR code**. It says that the address is shown only once, and that anyone who has it can open the CV | `ShareCvSheet.tsx` |
| **A page for the person who gets the link** | Opens without login: the app name, "Rafi shared this CV with you", a short private note, the paper, and **Download PDF**. A bad, old or stopped link says one plain sentence ("This link does not work any more") for every reason | `screens/cv/PublicCv.tsx` |
| **The QR page** | Opens without login from the QR code on the paper: the name and the checks with their dates, what each check means, and the note that a tick is not a promise. Nothing else | `screens/cv/TrustPage.tsx` |

**Check it:** `screens/cv/cv.test.tsx`, `screens/profile/profile.test.tsx`, `edit-profile.test.tsx`, `work-panel.test.tsx`, `lib/work.test.ts`, `lib/print-cv.test.ts`, and in a real Chrome `e2e/profile-cv.e2e.ts` (the whole path: fill the profile, make the CV in 3 languages, one-page PDF, private link in a window with no login, stop sharing, the QR page, and what a stranger and a friend see).

## Checks, papers and references (switched off by default)

Four switches (`FEATURE_VERIFICATION`, `FEATURE_PRIVATE_DOCUMENTS`, `FEATURE_COMPANY_CHECKS`, `FEATURE_REFERENCES`) decide what exists. With a switch off, the app shows **no** button, card, link or empty screen for that part (a direct address says "not open yet", or "This page does not exist" for a company page), and the server answers "not found". The words are in English, Bangla and Portuguese, except the team screen. What protects people is in [SECURITY.md](SECURITY.md#10-papers-id-checks-the-checking-team-company-checks-and-references).

| Part | How it works | Where |
|---|---|---|
| **Entry on the profile** | A "Checks and papers" card under the ticks (and a "Trust and papers" card on the company home), shown only when a switch is on. It says in one line what is waiting or what to do next, and opens the screens below | `TrustEntry.tsx`, `CompanyTrustEntry.tsx`, `TrustCard.tsx` |
| **My checks** (`/profile/verify`) | One card for each check, in plain words: **Phone**, **ID check**, **Work-ready** and **References**. Each says what it shows and what it does not, its state (not started, waiting for a checker, verified with a date, not accepted with the reason as plain text, ended) and one big button. The first line says that checks are free and a tick cannot be bought | `MyChecks.tsx` |
| **ID check sheet** | Choose the paper (passport, residence card, ID card), type its number (checked on the phone first: a wrong number sends nothing), add a selfie and a photo of the paper, send. A line says the two photos are deleted 30 days after the decision | `MyChecks.tsx`, `PhotoPicker.tsx` |
| **My papers** (`/profile/documents`) | The locked box: residence permit, NIF, NISS, passport and so on. A row shows the kind, the **last 3 characters**, the end day and who may look. "Add a paper" (a photo or a number), delete, renew. Under it: requests from companies (allow for 7, 14 or 30 days, **"Show the number" is a switch that starts OFF**, or say no) and a list of every look, with "Stop sharing" | `MyPapers.tsx` |
| **Job needs** | A job can list the papers it needs and a Portuguese level. On the job: "Needs: residence permit, NIF". In the apply sheet: "You have 3 of 4", what is missing, and a choice to show the papers to this job | `RequirementsPicker.tsx`, `JobNeeds.tsx`, `JobPapersButton.tsx` |
| **Ask a former boss** | A sheet inside My checks: choose the job, type the name and the phone of the boss. It says: one text message, the boss needs no account, and the boss answers only three true sentences | `MyChecks.tsx` |
| **The boss's page** (`/r/<secret>`) | Opens with **no login**, on the smallest phone: the app name, three language buttons (they wrap under the name on a 320 px screen), "Rafi asked you to confirm a job", the job and the dates, how the boss knows the person, three boxes that must all be true, **Send**, or "I cannot say this". After an answer, and for a wrong or old link, one plain sentence, the same for all | `ReferencePage.tsx` |
| **Company checks** (`/company/checks`) | Choose **Company** or **Agency**, then one card for each check (NIPC, commercial registry, tax, Social Security, owner ID, and for an agency its licence), with "0 of 5 checks done" and a bar. Each card says what we look at and what to send. A worker never pays an agency, and the screen says so | `CompanyChecks.tsx` |
| **The page of a company** (`/companies/<id>`) | Open to every signed-in person: the name and city, **Verified** with its date only when every check is good, the dated list of checks, and for an agency the licence number (to look up in the official list), the people it placed and the number of open fee complaints | `CompanyPage.tsx` |
| **Ask for papers** | From an applicant: only the papers the job lists are offered, with a message. Nothing can be asked from a person who did not apply | `AskForPapers.tsx` |
| **Papers workers allowed** (`/company/papers`) | What each worker allowed, until when, and the **last 3 characters** of a number. "Open" shows a **marked copy** in a viewer: the company name, the day and a share number are drawn on it, it cannot be dragged or right-clicked, and the link works 5 minutes and one look | `CompanyPapers.tsx` |
| **The team screen** (`/staff`) | Not linked from the app. **English only, on purpose.** Login (name, password, code of the authenticator app), a list of what waits, one item at a time with "Back to the list", photos **hidden until tapped** (they carry the checker's name and the day), the decision (approve with the last day typed from the paper, or refuse with a reason the person reads), and for admins the **Log** and **Team** lists and "Take this back". 15 minutes without a tap logs the person out | `screens/staff` |
| **The bell** | Each news item says the true thing: approved, not accepted, ended, ends soon, taken back, page suspended. The words never include a note that only the team reads | `lib/notification-info.ts` |

Every new button and small word has a 44 px tap area. Long Bangla and Portuguese words wrap; nothing scrolls sideways.

**Check it:** `screens/trust/*.test.tsx`, `screens/staff/staff.test.tsx` and `lib/notification-info.test.ts` (the words in three languages), and in a real Chrome `e2e/trust-*.e2e.ts` (with the switches ON: `npm run test:e2e:features`; `trust-off.e2e.ts` runs with them OFF). `trust-layout.e2e.ts` opens every screen and every sheet at 390, 360 and 320 px in English, Bangla and Portuguese, the boss's page in a window with no login, and the team screen, and checks that nothing scrolls sideways and that no word is cut (pictures are saved in `apps/web/test-results/shots`).

## How it was checked

The screens were opened in headless Chrome at 390 × 844 and compared side by side with the design's pictures. Then the main screens (home, Jobs, Services, company portal, Chats, Groups, Friends, Profile, My bookings and the pop-up sheets) were opened again at **360 × 780** in English, Bangla and Portuguese to see that no button or title is cut off. The tests of the app (`npm test`) were kept green all the time.

The new post screens (feed with the box and strip, comments panel with replies, post page, create post and preview) were opened again in English, Bangla and Portuguese at 390 × 844 and 360 × 740.

The one bottom bar, Community, the new home feed (post box, story cards, scam line) and the Safety page were opened at 390 × 844 in English, and at 360 × 780 and 320 × 640 in Bangla and Portuguese. At 320 px the Portuguese word "Comunidade" touched "Conversas", so the bar words are 10 px below 360 px (see the bottom bar row above).

The profile (Work & CV tab, Edit profile), the CV page with its preview and the share pop-up, the public CV page and the QR page were opened in a real Chrome by the browser tests, in English, Bangla and Portuguese, and the PDF was rendered to a picture and read: one A4 page, in Portuguese, with no button or menu of the app on it.

A few long texts are still shortened with "…" on the smallest phones, on purpose (for example group names, the search hint, the city list in Portuguese, and the app name in the top row at 320 px). Job cards put "1-Tap Apply" on its own full-width row, so a long label in any language is never cut.

**Not checked:** a real iPhone or Safari, and the other screens on phones narrower than 360 px (only home, Community and Safety were opened at 320 px). Please try the app on a real phone before you launch.
