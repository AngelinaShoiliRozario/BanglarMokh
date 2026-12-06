# Design

The look of the app follows the **"Culture bg" design**: a set of phone screens (390 × 844) made in Claude Design. It has a flat, calm look: white cards on a soft grey page, a deep green as the main colour, a little coral red, rounded corners and thin line icons. We copied its boxes, paddings, corners, colours, text sizes and icons, screen by screen.

The design calls its app **Shetu**. That is only a working name. The name in the app stays **BanglarMokh**. The design was used as a picture to follow; none of its code is inside the app. Every text, feature and screen of the app is kept; only the look changed.

## The frame of the app

| Part | What it has |
|---|---|
| **Home header** (top of Community, Jobs and Services) | the logo and name, a search button, a bell with a red number for new notifications (`9+` from ten), your round picture (opens your profile), and under them three tabs: **Community, Jobs, Services**. Jobs and Services show a small red dot when something is new there (for example an applicant or a booking). |
| **Mode switch** (under the header on Jobs, Services and the company portal) | a two-part switch: **Worker / User** and **Company / Agency**. The company portal is part of the Jobs tab. |
| **Bottom bar** | five buttons: **Home, Groups, Post (the big green +), Chat, Friends**. Chat shows a red number for unread chats. Friends shows a red dot when there are new friend requests. Home stays chosen on Jobs, Services and the company portal, because they are tabs of the home screen. |

Screen readers hear the real numbers and words ("Chat, 12 unread", "Jobs, something new"), not only the pictures. The tests for this are in `components/layout/BottomNav.test.tsx` and `HomeHeader.test.tsx`.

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

**Kept from the app:** only a company can have the green Verified check, never a person. It means "the team looked at this company". It is not for sale.

**Known small gap:** `muted-2` (`#6A746F`) is 4.8 : 1 on white, but 4.4 : 1 on the grey page. That is a hair under the 4.5 : 1 that small text should have. Use `muted` (6.5 : 1) for small text that sits on the grey page.

## Screens the design does not have

The design has no Jobs, Services, company portal, bookings, CV or pop-up sheets for them. These screens use the same parts and the same look: grey page, white rounded cards (20 px corners), grey inner rows, bold titles, small coloured tags, buttons at least 40 px tall (44 px for round buttons), line icons on the filter chips, and the yellow safety note.

## How it was checked

The screens were opened in headless Chrome at 390 × 844 and compared side by side with the design's pictures. Then the main screens (home, Jobs, Services, company portal, Chats, Groups, Friends, Profile, My bookings and the pop-up sheets) were opened again at **360 × 780** in English, Bangla and Portuguese to see that no button or title is cut off. The tests of the app (`npm test`) were kept green all the time.

A few long texts are still shortened with "…" on the smallest phones, on purpose (for example group names, the search hint and the city list in Portuguese). Job cards put "1-Tap Apply" on its own full-width row, so a long label in any language is never cut.

**Not checked:** a real iPhone or Safari, and phones narrower than 360 px. Please try the app on a real phone before you launch.
