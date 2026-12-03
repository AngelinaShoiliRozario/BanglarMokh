# Design

The look of the app follows the **"Probashipt Portugal Bengali expat super app" UI prototype**, one HTML file that the team supplied. We copied its boxes, paddings, borders, corner radius, colours and text sizes, screen by screen. The name in the app stays **banglarmokh**. The prototype was used as a picture to follow; none of its code or photos is inside the app.

## The five tabs

The bottom bar has five tabs, as in the prototype: **Home, Jobs, Services, Chat, CV/Profile**. Chat shows a red number for unread chats (`9+` from ten). Jobs and Services show a small red dot when something is new there (for example, an applicant or a booking). Screen readers hear the real numbers and words ("Chat, 12 unread").

## Where things live

| What | Where |
|---|---|
| Colours, fonts, sizes | `apps/web/src/styles/index.css`, in the `@theme` block (Tailwind CSS 4). The brand colours are `ptGreen` and `ptRed` (the green and red of the Portuguese flag). Greys are `slate`. |
| Basic parts | `components/ui`: Button, IconButton, TopBar, Chip, Sheet (pop-up from the bottom), ConfirmSheet, Toast, Avatar, SearchField, Switch, States (loading, error, empty) |
| Page frame | `components/layout`: AppHeader, BottomNav, MainLayout, Screen, PhoneFrame |
| Jobs and services parts | `components/market`: Field (one labelled box), Stars, PaymentSheet |
| Icons | Font Awesome Free, as small inline SVG pictures. To use a new icon, add its name to `apps/web/scripts/build-icons.mjs` and run `npm run icons -w @banglarmokh/web`. The credit is in [third-party-notices.txt](../apps/web/public/third-party-notices.txt) |
| Fonts | Inter (Latin) and Hind Siliguri (Bangla), bundled with the app. Nothing loads from another website |

## Where we differ from the prototype, on purpose

| What | Prototype | Here | Why |
|---|---|---|---|
| Text boxes on iPhone | 12 px text | **16 px on iPhone and iPad only**, 12 px everywhere else | iPhone Safari zooms the whole page when it sees text smaller than 16 px in a box. The rule is in `index.css` (`@supports (-webkit-touch-callout: none)`) |
| Small grey text | `slate-400` | `slate-500` | `slate-400` on white is about 2.6 : 1 contrast, `slate-500` is about 4.8 : 1. Small text needs 4.5 : 1 |
| Name of an inactive tab | `slate-400` | `slate-500` | the same contrast rule |
| Small green sub-lines | `emerald-600` | `ptGreen-700` (darker) | `emerald-600` on white is about 3.8 : 1, too low for small text |
| Round buttons and button height | round buttons mostly 32 px | round buttons 36 px, buttons at least 36 px tall | easier to tap with a thumb |
| Payments | a payment form (MB WAY, Multibanco, card) | a **"coming soon" sheet** with no box for card details | no payment provider is connected, and a fake form could trick people. See [SECURITY.md](SECURITY.md#4-jobs-services-and-bookings-the-marketplace) |
| Green check next to a person's name | shown on some names | **not shown on people**. Only a company can have the check | the check means "the team looked at this company". It is not for sale and not for people |
| "Start Group Call" button | yes | left out | calls are only a preview in this version |
| Folk pattern behind screens | none | not drawn behind the content screens | the prototype has a plain background |

## Added because the app needs it (the prototype does not show it)

- **Report** pop-up from the bottom, with a "block this person too" switch. It works for posts, people, chats, jobs and services.
- An applicant stage **"Not selected"** (the app keeps the stage, and the words are kind).
- Three filters in Chats: All, Unread, Groups.
- Extra links on the Home groups strip ("All groups", "My friends and requests") and a search button.
- Extra buttons in the Services header: "My bookings", "My services" and a report flag.
- The three number tiles on the profile (friends, groups, people helped), kept from the app.

## How it was checked

Six screens (Home, Jobs, Employer portal, Services, Chats, Profile/CV) were opened in headless Chrome next to an offline copy of the prototype and compared box by box. Three real differences were found and fixed (the width of story tiles, the 16 px text-box rule, and 42 places where extra margins cancelled the spacing). **Not checked:** a real iPhone or Safari, and the screens that the prototype does not have (login, stories, calls, group info). Those screens use the same shared parts, with sizes and corners mapped by hand.
