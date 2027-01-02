# Design system

The rules every dashboard page follows. Measurements and copy live in the code: token values in `src/styles.css`,
component props and geometry in each primitive's JSDoc, page copy in the page. This file says which piece to use, where,
and why. When you change a rule, change it here in the same commit.

Login and onboarding pages use the same tokens but not the shell.

## 1. Principles

1. **Say it once.** Every place, control, label and number appears once per screen. Each page has one `h1` with one
   line of context under it (a total or the page's purpose); no eyebrows, and no count that repeats one already
   visible. Deep pages show a short breadcrumb ("Users / 5021007919") instead of a context line.
2. **The chrome is for finding; the content is for doing.** Rail, panel, top bar and bottom bar locate; nothing in
   them explains. Help lives in the page context line, empty states, field hints and dialog descriptions.
3. **One accent, neutral everything else.** Brand blue marks the active location, the one primary action, links,
   "on" states (a visible group) and focus. Icons are `--pn-fg-muted`, except group row actions (§5); the only multicolor marks are
   the Telegram, WhatsApp and Microsoft 365 logos, wherever those services and platforms are named. Status uses the fixed tones, never ad-hoc colors.
4. **Borders separate; shadows float.** Static surfaces (cards, tables, nav) get a 1px line; only layers above the page
   (popover, menu, dialog, sheet, toast, drag ghost) cast a shadow.
5. **Motion confirms, never decorates.** Animate only changes the user caused, mostly on `transform`/`opacity`, short
   and ease-out. Switching pages, sorting, filtering, paging and keyboard moves never animate; the exceptions are the
   panel sliding in or out (§6), the page width growing or shrinking with the full-width toggle (§3) and Overview's
   charts drawing themselves once per page load (§6).
6. **Personal data can be hidden.** Every name, contact and identifier goes through the privacy primitives (§5), so the
   dashboard can be shown to outsiders. Counts stay readable.

## 2. Shell and wayfinding

```
┌──────┬────────────────────┬──────────────────────────────────────────────────────────────────┐
│(PN) ☆│ ✈ Telegram         │  [🔍 Search                 Ctrl K]               ⛶   👁   ☾   (GV) │ top bar
│──────│────────────────────│──────────────────────────────────────────────────────────────────│
│  ⌂   │   👤 Users         │  Groups ☆                                                          │ page header:
│ Home │ ▌ 💬 Groups        │  680 groups managed by the bot                       [+ Primary]    │ h1 + context + actions
│ ──── │   🛡 Grants        │  [🔍 Search by group name or tag…  /] [Labels ▾] [All|Visible|Hidden] │ toolbar row
│▌ ✈•  │                    │  ┌──────────────────────────────────────────────────────────────┐  │
│ Tele…│                    │  │ Group            Telegram ID   Labels        Actions         │  │
│  💬  │                    │  │ Analisi 1        -1001234567   Didattica…    ⎘ ↗ │ 👁 🏷 ⇥   │  │ 52px rows
│ What…│                    │  └──────────────────────────────────────────────────────────────┘  │
└──────┴────────────────────┴──────────────────────────────────────────────────────────────────┘
  rail       panel (240px)          top bar, then one scrolling column
```

| Width      | Rail                 | Panel | Sections of a service             | Everything else                    |
| ---------- | -------------------- | ----- | --------------------------------- | ---------------------------------- |
| ≥ 1100px   | 76px, icon and label | yes   | the panel                         | top bar                            |
| 760–1099px | 64px, icon           | no    | the title in the top bar, a card  | top bar                            |
| < 760px    | no                   | no    | the title in the top bar, a sheet | top bar without search, bottom bar |

The favorites can take the place of rail and panel ("Favorites" below).

Below 760px:

```
┌──────────────────────────────────┐
│ Telegram                          │ top bar: the title opens the sections
│ Groups ▾•  ☆           👁   (GV)  │
│──────────────────────────────────│
│ 680 groups managed by the bot     │
│ [        + Primary action       ] │
│ [🔍 Search…                      ] │
│ ┌───────────────────────────────┐ │
│ │ Analisi Matematica 1          │ │ tables become stacked cards
│ │ -1001234567  @am1             │ │
│ │ ⎘ ↗ │ 👁 🏷 ⇥                  │ │
│ └───────────────────────────────┘ │
│   ⌂       ☑ 25      🔍       ☰    │ bottom bar
│  Home    To do    Search    Menu  │
└──────────────────────────────────┘
```

The two breakpoints are `shell:` and `desk:` in Tailwind.

Vocabulary, used throughout:

- **Service**: an area with its own rail entry (Telegram, People, Web…), plus Overview (Home) and Account (the avatar).
- **Section**: a panel entry inside a service (Telegram › Groups).
- **Deep page**: a page under a section that is not in the panel (Telegram user, category node, tag page).
- **Page header**: the top of every page, rendered through `PageBar`: the `h1`, one line of context and the page
  actions; deep pages show a back button and a breadcrumb instead.
- **Toolbar**: the row under the page header: `lead` (controls that scope the page), search, filters and `Count`.

Services and sections are defined once, in `src/components/shell/nav.ts`, with each section's icon and search
placeholder; rail, panel, section picker, menu, the search's Pages and Overview read from it, so a new area needs no
other navigation change. A service is drawn with `ServiceGlyph`: its `logo` when it has one, else its monochrome
`icon`. Its `short` label is for a title too long for the rail and the menu's tiles ("M365", "Assoc", "Docs"); the rail's tooltip then gives the full title.

**Where each level is named**

| Level   | Named by                                                                                                                                 |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Service | the panel header, or the first line of the top bar's title below 1100px; the rail highlights it; in the favorites, the start of each row |
| Section | the active panel item and the page `h1` (the section title by default); below 1100px the top bar                                         |
| Record  | the `h1` in `RecordHeader` on deep pages; the page header shows a back button and the breadcrumb                                         |
| Page    | Overview and Account pass their own `title` to `PageBar`                                                                                 |

Where the top bar already names the page, the `h1` stays for screen readers only; `PageBar` decides it.

**Rail.** One tab stop with roving focus (`↑/↓`, `Home/End`); it scrolls when the window is too short. The logo is
decoration, in a 56px header level with the panel's and the top bar. The favorites' toggle is next to it, or under it
below 1100px. Home is the first entry, then the services in `group`s (community, channels, content, oversight) with a
line between them. From 1100px an entry is a 64 × 52px tile around its icon and name: a name over 56px needs a `short`
label. The active entry has a muted fill and an accent icon (a logo keeps its colors); the accent bar is the panel's,
for the current section. A service opens the section last visited in it this session, else its first.

**Panel.** Only for services with two or more sections. A 56px header level with the top bar, then 38px items: the
current one has a muted fill, an accent icon and a 3px accent bar; on deep pages the parent section keeps the fill and
accent icon without the bar (`data-ancestor`). A service may group its sections (`group` on `Section`): panel, picker
and menu draw the group's title above its first visible section.

**Favorites** (`src/features/favorites/`). The pages each account keeps at hand, in place of rail and panel: one level,
as wide as the two together, so the page doesn't move when they trade places.

```
┌───────────────────────────┐
│ (PN) ★  Favorites       ✎ │ the toggle stays where it was; ✎ opens the tree
│───────────────────────────│
│  ⌂ Home                   │
│ ───────────────────────── │
│▌ ✈ Telegram / 👤 Users    │ area, then page: each name after its own icon
│  💬 WhatsApp              │ an area of one page goes by its name alone
│  👥 People / 🧾 Fees    3 │
│ Not in favorites          │
│  ✈ Telegram / 💬 Groups   │ the open page, while it isn't one
└───────────────────────────┘
```

- Only a section can be a favorite, never an area, a deep page or the page Home opens. Order: the first added first.
- The toggle is one button over both sidebars; this browser remembers its side. On phones it is in Menu, whose tiles
  become the list.
- Below 1100px the rail shows a page as its icon with the area's in the corner, and its full name in a tooltip. The
  tile under the list opens the tree, or retries when the favorites couldn't be loaded.
- The page's star is next to whatever names the page: the `h1`, or the top bar where that does.
- The tree lists every page the user may open under its area. Only pages have a star, and each press is saved at once.
- A page the user can no longer open leaves the list but stays saved.

**Top bar** (56px, every width). It shares its edges with the page below. Left: search from 1100px; below, the
service's name over its section, one button that opens the section picker, or the service's name alone when it has a
single section. Right: full width, privacy mode, theme (in Menu on phones) and the account avatar. Sign out lives on
the Account page.

**Bottom bar** (64px plus the safe area, phones). Home, To do, Search, Menu: four entries whatever the number of areas.
Menu is marked while the page is in an area. **Menu** lists every area as a tile; one with several sections shows them
in place. **To do** lists what waits for the user. Both, and the section picker, are the one `NavSheet`: a bottom sheet
on phones, over which the bar stays usable, a card under the title on tablets.

**What waits for the user** (`pendingItems` in `nav.ts`, counts from `pending-counts.ts`): open reports, Telegram
reports and spam reviews, documents to sign, receipts, roles, events, requests and drafts to approve, posts to review. A
count shows once
per place: an accent pill on its section and on the area's tile, an accent dot on the area in the rail and on the title,
the total on To do, the list on To do and Overview. A count the user may not read isn't requested; zero and a failed load
show nothing.

**Page header.** Scrolls with the page (the page, not the document, scrolls: the column below the top bar is the
scroll container). `h1` 24px (22px on mobile) with the context line in 14px muted, actions on the right at 40px; below
760px the actions take the full width under the title. The toolbar row follows 20px below. Below 760px the search takes its own row and a segmented filter fills the rest of the row it shares (scrolling
sideways when its options don't fit) and the `Count` takes its own row under them; the `/` hint is hidden. `/` focuses the page
search from anywhere; `Esc` clears it. A service with a single section (WhatsApp) shows its icon in a 44px tile next to
the `h1`.

| Template          | Header                                                       | Toolbar row                                  |
| ----------------- | ------------------------------------------------------------ | -------------------------------------------- |
| Section page      | `h1` + context line, one primary action, ≤ 1 `outline`       | `Toolbar`: lead → search → filters → `Count` |
| Deep page         | `BackButton` → breadcrumb (section / parent), record actions | none; `RecordHeader` follows in the content  |
| Overview, Account | `h1`                                                         | none                                         |

**Search** (`⌘K`/`Ctrl+K`, Search in the top bar and the bottom bar): one search over every record the user may read.
One surface over the page, 80% of the window wide and 84% high (86% wide on tablets, 8px margins on phones), that
appears and closes at once.

```
    ┌──────────────────────────────────────────────────────────────────────────┐
    │ ┌──────────────────────────────────────────────────────────────────────┐ │
    │ │ 🔍  anna                                                           ✕ │ │ 56px, 18px field
    │ └──────────────────────────────────────────────────────────────────────┘ │
    │ ( 👤 Volunteers 2 ) ( Admins 1 ) ( 🪪 Soci 1 ) ( ✈ Telegram users 1,706 ) │ 36px buttons
    │ ┌──────────────────────────────────────────────────────────────────────┐ │
    │ │ Volunteers                                                           │ │
    │ │ (AM) Anna Moretti                                                    │ │ 52px rows
    │ │      Admin                                                           │ │
    │ │ Soci                                                                 │ │
    │ │ (AB) Anna Bruno                                           ● Fee due  │ │
    │ │      0034 · anna.bruno@…                                             │ │
    │ └──────────────────────────────────────────────────────────────────────┘ │
    └──────────────────────────────────────────────────────────────────────────┘
```

- **Surface**: `--pn-bg` with 20px corners, 10px around the field, the buttons and the results, which are `--pn-surface`
  cards on it. The page behind is dimmed and, for this overlay alone, blurred. A press outside closes it.
- **Categories** (`SEARCH_KINDS`, and Admins) are buttons right under the field, each with how many results it holds, and
  they show only once there are few to choose from: two to six with a match, when every list has loaded. Before that,
  with nothing or too little typed, there are none. One narrows the results to it and stays in view; pressing it again
  searches everything. A category exists exactly when the navigation shows its section. On phones they scroll sideways.
- **Results**: without a category, the first of each kind under its name, the surest match first, with "Show all" when
  there are more. No filters, no preview and no side column: a press opens the record, or the page that lists it
  narrowed to it (`?q=`, `?faq=`, `?document=`). A row found by something it doesn't show says so ("Phone: +39 …").
- **Before typing**: what was opened last in this tab, or the field alone when nothing was. The surface is then no taller
  than they need.
- **Words** match in any order, without accents, inside names and at the start of an identifier (email, username, phone
  number, ID, member number); every word must match. With no match at all, the results one typo away show under "No
  exact matches. These are similar."
- **Keyboard**: the field keeps the focus while the arrows move the active result; `↵` opens it, `⌘/Ctrl+↵` in a new tab.
  `Esc` closes and clears the search. Opening a result closes it as it is, and the next opening has the text selected.
- Categories load on their own: a spinner takes the magnifier's place while results may still arrive, and one that failed
  says so with Retry while the others stay usable.
- Privacy mode hides names and contacts, and leaves what was found in them unmarked.

## 3. Page templates

Wrap every page body in `PageContent` and give `PageBar` the same `width` (both default to `wide`), so header and content
share edges. All templates have the same 1280px maximum content width, except Overview: 1600px on screens from 1920px,
where its cards gain a column. The full-width toggle (Maximize / Minimize, in the top bar, shown once the column is wide
enough to gain from it) drops that maximum on every page until it is pressed again; it is remembered in the browser and
applied before the first paint, and header and content animate their shared edges together. The top bar ignores the
pointer meanwhile, so the controls that slide under it don't light up or open tooltips. Every route's `pendingComponent`
renders the same `PageBar` (deep pages: with their `back`), so the title does not move when data arrives.

| Template        | `width`    | Used by                                                            |
| --------------- | ---------- | ------------------------------------------------------------------ |
| List            | `wide`     | Telegram users, groups, grants; WhatsApp groups; Members; FAQs     |
| Queue           | `wide`     | Reports › Open, Reports › Closed; Telegram moderation; Suggestions |
| Card collection | `wide`     | Projects, Associations                                             |
| Grouped         | `wide`     | Microsoft 365 groups; Course exams                                 |
| Browser         | `wide`     | Categories root and nodes, tag page                                |
| Tree            | `tree`     | Labels, Freshman guide                                             |
| Record          | `record`   | Telegram user, website project                                     |
| Workspace       | `record`   | New signature request (`PageContent fill`)                         |
| Settings        | `settings` | Account                                                            |
| Editor          | `wide`     | Email signature (preview over a guided path, template right)       |
| Overview        | `overview` | Overview                                                           |

**List.** A `DataTable` with search and filters in the toolbar. One row height (52px), no dense mode. Columns declare a
priority; from 760px the lowest hide first when the table surface narrows, never the first or the actions column.
Below 760px every row is a stacked card: the first column on its own line, the others inline as 12px meta
(`mobile: "full"` gives a column its own line, `"hidden"` drops it), the actions on their own line. An unset value
(`Unset`) is left out of the card rather than shown as a lone dash (an unset `text` line collapses but still ends the line above it, so the meta never climbs up beside the name), and copyable values keep a 36px touch target
without making their line taller. Give columns
whose content length varies a `width` (the table switches to fixed layout and the title column takes the rest), so
nothing jumps across search, filters and paging. Pagination shows in the table footer once rows exceed the smallest page
size (20; options 20/50/100). The page resets to page 1 itself when search, filters or sort change (`DataTable`
doesn't). List state that other pages link to (`?q=`, `?visibility=`) goes through the route's `validateSearch`, and
`useUrlQuery` keeps the page's search in step with `?q=`. Without
write access the primary action and mutation controls disappear (read-only actions such as copying an invite link stay).

**Queue.** A list whose rows are worked off: segmented filter with totals, row click opens the reported group or
category, and closing a report (Resolve, Not an issue) removes the row optimistically; Update link asks for the link first.
A queue of hundreds (Suggestions) is worked from the keyboard: the rows' checkboxes are one tab stop, `↑/↓` move, `Shift`
extends the selection, `Space` selects, and a letter per action (`A`, `R`) decides the focused row and moves to the next;
the legend above the list hides on coarse pointers. Rows are grouped by what they change, and a decision on the selection asks
first, shows its progress and then names the rows that failed.

**Card collection.** Cards edited in place (`InlineEditCard`, §5). New items start as a draft card on top. Cards in a
row share their height so footers line up.

**Grouped.** Collapsible surfaces (`Reveal`) with a count in the heading; open state persists in session storage and
search expands every group.

**Browser.** `NavCard` grids to walk a hierarchy, then the items at this level in a table. On node pages the header
bar's left slot holds the parent path, so the search sits in the table's `SectionHeading` instead (the one exception).

**Tree.** One bordered surface per section, 44px rows, indentation for depth, a rotating chevron. Expanded nodes persist
in session storage; search force-expands.

**Record.** `RecordHeader` (64px avatar or label dot, 28px `h1` with an optional status badge, meta, description),
then `SectionCard`s. The Telegram user puts recent messages and grants side by side from 1000px (1.55 : 1), with the
audit log full width below; no summary tiles.

**Workspace.** A page that fills the window instead of scrolling. `PageContent fill` makes its bottom padding the side
gutter (24px), and `useFillHeight` sizes the workspace from its top down to it, at least 480px. From 900px of container
width a document pane sits beside a 380px column (400px from 1040px); narrower, they stack and the page scrolls. The
column is as tall as its content, up to the pane's height, with its primary action in a footer right under the last
row: the one page whose primary isn't in the page header, because the primary belongs under the last thing checked
before it. A longer column scrolls inside under the pinned footer. Stacked, the footer is sticky at the bottom of the
window and every control in the column has an 80px bottom scroll margin, so what takes the focus stops above it.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:648d6ef05d7aef4b26f3d7189f50f70901ea30585d52cc5740a3e60e4b982750 -->

**Editor.** A preview of what the page produces over a guided path, with the starting point (Templates) in a 340px
column on the right (380px from 1100px of container width). The path is one card: its stages along the top, which open
directly and carry a red dot while one of their fields is invalid; the current stage; Back and Next along the bottom,
the last stage's Next being the primary action. Next checks only the stage it leaves; a failed copy opens the stage of
the first invalid field and focuses it. Wide, every stage shares one grid cell (the others `invisible` and `inert`), so
the card keeps its height as you move between stages. In a window 900px tall, longer signatures (for example, those
with several roles and contacts) can extend the preview and require scrolling to reach Back and Next. Below 900px of
container width, the preview, the templates and the path stack, and each stage takes only its own height. The preview
renders in a sandboxed `iframe`, at the end of a short message, so the dashboard's styles don't reach it. A role is
one line that opens to be edited, one at a time.
Templates that combine are toggle chips (`aria-pressed`, a check when on, filled with the accent): pressing one adds
its line, pressing it again removes it, and past the limit it dims and says why rather than doing nothing. A choice
between looks (layouts) is a radio group (arrow keys move the choice) showing each option drawn with the person's own
content, scaled down in a sandboxed `iframe`. Privacy mode can't reach inside a frame, so every frame showing personal
data carries `data-private` and blurs.

**Email signatures.** What the page produces follows the dashboard's restraint: hierarchy from size, weight and color
alone. Color says who the person is, gray how to reach them. In order: the name, bold, largest, in a dark shade of the
accent; the main role, bold, the one line in the accent; the other roles and the organization in plain gray; then,
after a gap, the contacts, smaller, email and phone on one line, website and networks on the next. Every contact looks
the same, networks included: a 14px line icon in the quietest gray, then its words; no badges, no brand colors. The
icons are PNGs drawn by `scripts/build-signature-icons.mjs` and linked at a fixed commit: mail clients show no SVG. No rules, bars or borders, and no glyph between items on a line (dots, pipes):
space sets them apart. A few lines tall, with the logo beside the text at the height of the block.

<!-- /coderabbit-ai-generated:v1 -->

**Settings.** `SectionCard`s in one column, each with a title and an action slot. The destructive card goes last,
further apart, without a red border.

**Overview.** Three parts, in this order:

1. **Key figures.** The Telegram users total, its growth over the chosen range and the chart (3M per day, 1Y per week,
   All per month: a 2px accent line over its tinted area, from zero), then up to four totals as links. Volunteers and
   Telegram groups add their change in a year and, from 1100px, their last 12 month ends as small bars from zero. Without
   `tg:users:read` the Telegram and WhatsApp groups lead, as one split bar.
2. **Needs your attention.** The To do list, one cell each. Hidden from someone whose permissions have no such counts.
3. **Areas.** One card per area the user can open, the whole card a link: one number, what it counts and one small
   chart (`area-chart.tsx`): months, days, parts of a whole, amounts side by side or plain totals. Three columns, two below
   1100px, four from 1920px; on phones one, and the lesser areas half a row with the number alone.

A number appears once: a total among the key figures isn't repeated on its area's card. Each card streams on its own
(`getOverviewArea`), aggregated on the server without names; without the permission for its numbers it lists the
sections it opens, and a failed one says so. A new area adds an entry to `OVERVIEW_AREAS`, its loader and its card. Charts
show only what the backend returns: no estimates, no invented trends. Telegram's messages start at the first day the
backend counted, since the earlier ones are unknown, not zero. Every number comes from a procedure that counts in the
backend: no loader reads a list to count it.

**States.** While a route loads, its `pendingComponent` renders `PageBar`, `PageContent` and the template's skeleton
(`TableSkeleton`, `CardsSkeleton`, `RecordSkeleton`, `SettingsListSkeleton`, labelled "Loading {things}…"), so nothing
shifts when data arrives. Empty uses `EmptyState` (page) or `SectionEmpty` (one card or slot), see §7. A failed loader
renders the route error; pages that load parts independently (Overview, Account) show an inline warning with Retry
instead.

## 4. Tokens

Use only the `--pn-*` variables (or the Tailwind utilities that resolve to them). Raw hex and Tailwind palette colors
(`slate-*`, `amber-*`…) are defects; the one exception is label colors, which are user data and go through `LabelChip`.
shadcn's variables (`--primary`, `--border`…) are remapped to `--pn-*` in `styles.css`, so `@/components/ui/*` re-theme
without edits. Light borders are alpha so they composite; dark borders are solid so they don't glow. The light canvas is `#f6f7f9`,
card surfaces and navigation bars are `#fff`, and the section panel is `#fbfcfd` (`--pn-panel`).

| Role                | Variables                                                                                                                                                                                                                          |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Canvas and surfaces | `--pn-bg` canvas · `--pn-surface` cards, tables · `--pn-surface-raised` popover, menu, dialog, toast · `--pn-nav` rail, top bar, bottom bar                                                                                        |
| Fills               | `--pn-hover` every hover and menu highlight (a faint brand tint over any surface) · `--pn-hover-line` hover borders · `--pn-muted` skeleton, neutral fills · `--pn-nav-active` active panel item · `--pn-scrim` backdrop (no blur) |
| Lines               | `--pn-line` static borders · `--pn-line-strong` inputs, dividers on muted fills                                                                                                                                                    |
| Text                | `--pn-fg` · `--pn-fg-muted` secondary text and icons · `--pn-fg-subtle` placeholders, disabled, decorative glyphs; never information                                                                                               |
| Accent              | `--pn-accent(-hover)` text, icons, links · `--pn-accent-solid(-hover, -fg)` primary button · `--pn-accent-soft(-hover)` active/selected fills · `--pn-focus` · `--pn-selection`                                                    |
| Status              | `--pn-{success,warning,danger}-{fg,bg,solid}`, `--pn-info-{fg,bg}` · `--pn-frame-{high,medium,low,report,granted}-{bg,fg}` and `--pn-act-{green,blue,yellow,orange}`, `--pn-ban-all-*` Telegram moderation only                    |
| Charts              | paints are the same variables: `--pn-accent-solid` line and bars, `--pn-chart-soft` the second part or months to come, `--pn-line-strong` what is missing, `--pn-line` grid, `--pn-fg-muted` labels                                |
| Elevation           | `--pn-shadow-float` popover, menu, toast · `--pn-shadow-modal` dialog, sheet · `--pn-media-ring` images, avatars                                                                                                                   |
| Radii               | `--pn-r-1` 4 kbd, swatches · `-2` 6 menu items · `-3` 8 buttons, rail and panel items · `-4` 10 popovers, inner tiles · `-5` 12 cards, tables, toasts · 14 dialogs, hero and area cards · `-full` badges, pills, avatars           |
| Motion              | `--pn-ease-out`, `--pn-ease-in`, `--pn-ease-move`                                                                                                                                                                                  |

Nested radii: inner = outer − padding.

Mix colors with `color-mix(in oklab, …)`, never `oklch`: Chrome gives a mix of two near-gray colors a missing hue,
which renders as hue 0 (a red tint). A test enforces it.

**Spacing.** 4px grid (4, 8, 12, 16, 20, 24, 32, 48). Lay out with `gap`, not per-child margins. Card padding 16px (20px
on Settings).

**Type.** DM Sans; DM Mono for identifiers (Telegram IDs, chat ids, emails in M365, label paths, versions), counts
next to headings and in segments, the `/` and IT/EN tags and chart axes. Sizes: 12 captions, hints, table headers,
meta · 13 secondary rows · 14 body, table cells, panel items, inputs, dialog descriptions · 15/600 card titles · 17/600
section headings · 18/600 dialog titles, empty-state titles · 24/600 page `h1` (22 on mobile) · 28/600 `RecordHeader`
`h1`, stat numbers · 44/600 the Overview users total. Weights 400/500/600, and never change on hover, active or
selected. No uppercase (no eyebrows, no uppercase table headers; the
IT/EN language codes and BAN ALL in Telegram moderation are the exceptions) and no italic. Numbers, counts and dates get `tabular-nums` and never wrap.
Headings `text-wrap: balance`, body `pretty`. Truncate with an ellipsis plus a `Hint`. Use `…`, not three dots. Inputs
are 16px on coarse pointers (no iOS zoom).

**Focus.** One global ring (`:focus-visible`, `--pn-focus`) in `styles.css`; inputs swap it for a border plus soft ring;
invalid fields show the danger border. Opt out only with `data-focus-ring="none"` when the element draws its own. When
a blocked submit moves the focus to a control that isn't a field (a list row), it sets `data-problem-focus` until the
control blurs, which rings it on `:focus`: a click or ⌘↵ doesn't count as keyboard focus.

## 5. Components

Every hover is the same faint brand tint: fills use `--pn-hover`, borders `--pn-hover-line`; never `--pn-muted`, the
solid accent or a status color. Selected and active states keep their own fills (`--pn-accent-soft`,
`--pn-nav-active`). Destructive colors identify actions at rest and validation errors; their hover is the same blue.
Converted scrollable surfaces use `CustomScrollbar`: a narrow, rounded thumb in the theme's line color on a transparent
track, with pointer dragging, track clicks and keyboard navigation. Only those viewports hide native scrollbars;
other scroll regions retain their native controls, including horizontal controls in zoomed PDF viewers.
Chip overflow counts open a themed popover on hover or click, listing full names on separate lines without truncation;
keyboard users open it with Enter or Space and dismiss it with Escape.
Tooltips use the same raised surface, foreground, border and corner radius as overflow popovers. Both open below
the trigger by default (the rail uses the right side); positioning may flip only to stay inside the viewport.
Use `Hint` for hover text, never the browser's native `title` attribute. A hint that repeats the visible text
(names, emails, reasons) passes `overflowOnly`, so it opens only while that text is cut off.
The document opts out of Dark Reader's recoloring with its documented `darkreader-lock` meta tag because the app
already provides light and dark palettes; this also prevents extension-injected styles from breaking hydration.

Build from `@/components/shell` and `@/components/primitives`; reach into `@/components/ui` only for what the primitives
don't wrap. Each primitive's JSDoc states its props and rules. In the dashboard these `ui/` parts are replaced: `card`
and `alert` by `SectionCard`/surfaces and `InlineAlert` (they remain for login and onboarding); `collapsible` and
accordion's `AccordionContent` by `Reveal` (or Base UI `Accordion.Panel` with the grid-rows transition, as in FAQs),
because they animate height; `skeleton` by the primitives' skeletons.

**Tables (`DataTable`).** 12px radius surface, sentence-case 12px headers (42px, sticky), 14px cells in 52px rows, a
visible "Actions" header. Sortable headers are buttons with `aria-sort`; an unsorted column shows its sort icon only on
hover or focus. The "Actions" header ("Azioni" with `locale="it"`, on the Regolamenti pages) is right-aligned over the actions. Numeric quantities right-aligned; identifiers mono, left-aligned. A clickable row is focusable, opens on
`Enter`/`Space`, has `aria-label="Open {name}"` and its first cell is a real link (`rowHref`, which also opens the row on click unless `onRowClick` says otherwise; clicks on links, buttons and fields inside the row stay theirs; return `null` for rows
that go nowhere). In stacked cards every value after the first carries its column name, visually hidden, so screen
readers keep the context the hidden header row gave. Only the first column may carry a 12px secondary line; people get
a 32px initials avatar. Chip lists never wrap on desktop (`ChipOverflow`): they show what fits without cutting a chip to a stub, the rest behind "+n". Pagination: "Showing 1–20 of 680", rows per page and ‹ 1 2 3 … 34 › (no
first/last buttons); on narrow tables "‹ 1 of 34 ›".

Clickable rows and rows with actions hover on `--pn-accent-soft`, using the brand blue in both themes.

**Row actions** (`RowActions`, `IconButton`). Order: other actions → edit → delete → `⋮` menu, the menu always far
right. A `⋮` menu holds at least two actions: a single one is its own icon button, and none leaves an empty slot so the
icons of every row align. Menus never repeat the row's own link (Open record) or an action already visible on the row,
never start with a separator, and keep destructive actions last after one. Always visible, 2px apart, monochrome `--pn-fg-muted` ghosts. Every action uses brand blue on hover,
including destructive actions; `tone="info"` marks an "on" state in accent (the visibility eye). Group row actions keep their semantic
colors at rest: labels use `--pn-warning-fg`, edit uses `--pn-success-fg`, and leave/delete use `--pn-danger-fg`.
Visibility, labels, edit and leave/delete all hover in brand blue (`--pn-accent` on `--pn-accent-soft`);
the hidden visibility eye and link actions remain muted. Group rows copy and open the group's short link; the invite link
is a third button with a padlock, named "Copy private invite link (don't share it publicly)". While the backend has no short
links the pair is the invite link's and there is no third button. A 1px divider separates them from the rest; a group
without an invite link shows an amber "Not shared" badge in place of the pair, and one whose short link hasn't reached the
shortener "Link pending", with the padlock. In
tables mixing Telegram and WhatsApp rows an action one platform lacks keeps an empty 36px slot, so the columns of icons
align. Queues use labelled buttons instead (Reports: ghost "Not an issue", outline "Resolve" or "Update link", after the icon that opens the link). Outside tables,
`appearance="boxed"` draws a bordered 36px button (Microsoft 365 add/remove member).

**Badges and chips.** `StatusBadge` (dot + label, tones `neutral`/`brand`/`success`/`warning`/`danger`) only for states:
grant Active (success), Scheduled (brand); report Pending (warning), Resolved (success), Not an issue (neutral); session
"Current" and guide edition "Latest" (brand); Draft (warning). Absence of a state shows nothing (no "Visible", "Public"
or "Published" badges). `Chip` for categorical values (roles, licenses, IT/EN markers). `LabelChip` for labels: a neutral fill and readable neutral text, with a colored dot carrying the label color.
`CountBadge` for neutral counts such as `×3` duplicates. Platforms are a 16px `PlatformGlyph` (the service's logo with an
accessible name), not a text badge.

**Buttons.** Text buttons `size="sm"` (36px), icon buttons `icon-sm` (36px); page-header actions and toolbar controls
(search, filter buttons, toggles, segmented controls) are 40px, as are dialog footer buttons; never `xs`. One `default`
(primary) button per region (page header, dialog footer, form card); secondaries
`outline`, tertiary `ghost`. Destructive in page content is an `outline` with danger text, solid danger only inside a
confirm dialog. Every icon button has an `aria-label` and a tooltip with the same text. A raw `ui` `Button` gets
`className={buttonMotion}`; pending actions use `LoadingButton` (spinner, `disabled`, `aria-busy`, motion included).
Labels are verb + object in sentence case ("Add group", "Publish 12 groups").

**Privacy mode** (`sensitive.tsx`, the eye in the top bar). For showing the dashboard to outsiders: a browser
preference, not an access control. Every letter and digit of a sensitive value is replaced and blurred, so its layout
stays and nothing readable is left on screen. The blur grows slower than the type and every line fades out at both ends,
so a value is a soft smudge, never a slab or a straight edge. The server reads the cookie, so the real values never show
while loading.

- **Hidden:** names, emails, usernames, IDs, member numbers, codici fiscali, IBANs, receipts, avatars, messages,
  documents that aren't public. **Readable:** every count, total and chart, group titles, teams, roles, labels, public
  documents and regulation titles, event titles, dates, statuses and interface text.
- Text: `Sensitive`; a sentence with emails, usernames or identifiers in it, `SensitiveDetails` (`numbers` when one of
  its numbers may be a member number); a toast or dialog text, ``sensitive`${name} added.` ``. A failure shown word for
  word is hidden whole (`failureText`); one in the dashboard's own words, which name no one, is thrown as an
  `OwnWordsError` and stays readable. Page descriptions, toasts, dialog titles and copyable values already do it. A
  picture, PDF or editor gets `data-private`, which only blurs it. Text is blurred by its own shadow, never by `filter`:
  a page has a hundred values, and as many filters drop frames in every animation.
- `aria-label`, `alt`, `placeholder`: `unlessPrivate(text, generic)`. The tab's title never holds personal data.
- Link addresses: the browser shows them on hover, so a link to a person's email, phone number or account, a
  message in a chat, or a private file named after someone is a `SensitiveLink`, which has no address in privacy mode.
  A button that opens one ("Open in Telegram") is also disabled. Public contacts, such as an association's own email,
  and the dashboard's own pages keep theirs, except a search result whose address holds a query.
- Fields show dots; one that never holds personal data opts out with `data-privacy-visible`.

**Dialogs.** Forms use `FormDialog` (`md` one column, `lg` two columns or steppers); confirmations use `ConfirmDialog`
(460px `AlertDialog`, 640px with `size="lg"` when it shows something to check, no close button, no outside-click close, focus on Cancel). 14px panel radius; header: 18px title
and 14px description, no eyebrow; confirmations lead with a 40px icon tile (danger-tinted for destructive ones, a
warning sign unless the action has its own icon). A form that confirms something destructive (declining a signature
request, with its optional reason) is a `FormDialog` with `tone="danger"`: the same tile before its title and a solid
danger submit. Footer right-aligned, buttons side by side at every width: `Cancel`
(`outline`) then the primary (solid danger for destructive confirmations). Below 760px every dialog is a bottom sheet:
full width, rounded top, sliding up above the navigation, with a scrolling body and a visible footer. Microsoft 365
member pickers use the same 18px title, then radio, avatar and name with a monospace email below; names and emails
wrap independently. Grant dialogs put Change user in the selected-user card, full-width filled date controls on mobile,
duration shortcuts on their own row, and an always-visible "Optional, n/500" hint under the reason. `Enter` submits single-line fields,
`⌘/Ctrl+Enter` textareas. On error an `InlineAlert` appears above the footer and the dialog stays open. On success a
toast fires and the dialog closes: `ConfirmDialog` closes itself, `FormDialog` doesn't, so call `onOpenChange(false)`
after the mutation, and keep the dialog's record in state after closing so its content survives the exit animation. A
dirty form intercepts every close with the discard confirmation (`FormDialog` does it when the dialog passes `dirty`).
Key a dialog body with `useOpenGeneration` so every opening starts clean. Autofocus the first field on fine pointers
only. The one exception to the success toast is a page that states the outcome in place: on a signature request,
signing, Decline, Cancel request and Retry delivery change the action card's sentence, so they show no toast and return
focus to that sentence (`finalFocus`, on `ConfirmDialog`, `FormDialog` and the signing dialog).

**Popover or dialog.** Popover only when all hold: not destructive, at most one input or a picker, at most 320px wide,
and closing without acting is harmless. Otherwise a dialog. Every delete is a `ConfirmDialog`. Group label filters use compact selected chips and an Add picker, one
include/exclude tree open at a time, and a "Clear label filters" button. On mobile the filter uses a
bottom-sheet dialog with focus trapping and a reachable footer.

**Inline editing** (`InlineEditCard`, `InlineEditRow`, `useEditSlot`), used by Projects, Associations, FAQs and Labels:

1. `✎` among the actions enters edit mode. One item per page edits at a time; starting another closes a clean one or
   asks to discard a dirty one.
2. Each text becomes a labelled field, the card keeps its width and grid position, and gets an accent border with a
   soft accent ring.
3. Footer: validation message left; "Cancel" (`outline`, with an `Esc` hint) and "Save" (primary, with a `⌘ ↵` hint,
   enabled when valid and dirty) right; the hints hide on coarse pointers. `Esc` cancels, `Enter`/`⌘Enter` saves. A
   shortcut on an unchanged record closes the editor; on an invalid one it focuses the first invalid field.
4. Saving shows the spinner in the save button and makes the fields read-only; errors appear in the footer, success
   closes edit mode with a toast.

**Bilingual text** (`TranslationGroup`/`TranslationPanel`): one panel per language, Italian first, side by side from
560px container width, stacked below; each panel sets `lang`. View: a small DM Mono "IT"/"EN" tag over the text. Edit:
the language name over a field-like box that holds the `bare` input. Single-line list rows use IT/EN tiny chips.

**Forms** (`FormField`, `fieldControl`). Label above, real `<label for>`. Required is unmarked; optional fields say
"(optional)". Hints 12px under the field. Validate on submit, then on blur for fields that have errored; never per
keystroke. Errors: danger border, 12px danger text with an icon, `aria-invalid` + `aria-describedby`. Read-only values
are text in a `KeyValueList`, never disabled inputs. A single choice among a few explained options is a
`RadioCardGroup` of `RadioCard`s (custom radios, arrow keys move the choice), never native radio inputs; files are
chosen with `FileButton` or `FilePickerButton` (several files). Length counters (`FieldCounter`) appear only in the last
20% of the limit. A quiet field (`quietField`, the composer's title and a signer's role) has no box at rest: it reads as
text, shows the hover line with a text cursor, and gets the normal border and ring when focused or invalid, with an
`aria-label` in place of the visible label. Use it only for a value edited in place inside a working surface, where a
box around every value would be clutter; forms keep boxed fields.

Calendar dates use `DateField`: a custom picker at every viewport that shows the same day–month–year format as read-only
dates and keeps ISO values for the server. Its month and year selectors are custom controls (the years cover the last
ten and the next one); calendars start on Monday.
Grant date/time fields use the calendar and time wheels on touch devices too, with no native date/time fallback.

**Alerts and toasts.** `InlineAlert` for what persists or needs action: load errors, dialog submit errors, partial
saves. It defaults to `tone="danger"` and `role="alert"`, so pass another tone for notices that aren't errors. Toasts
(`appToast.success/info/warning/error`, never raw `toast`) confirm actions; untinted, tone on the icon only, at most
three, no "Undo", never infinite but for a task that runs in the background for minutes: `appToast.loading` until it
ends, then its outcome in the same toast (`id`), an error kept until dismissed with its close button (`closeButton`).
They show bottom-right, and at the top below 760px, where a toast at the bottom would cover the next sheet's buttons.

**Accessibility.** Every input has a label; focus is never removed; dialogs trap focus and return it to the trigger;
when a row disappears (optimistic removal, confirmed delete) `useFocusAfterRemoval` keeps focus in the list. Color is
never the only signal: a link inside a sentence is underlined at rest (`inlineLink`). Hit areas are at least 36px,
including mobile pagination, segment and chart-range options, copyable IDs/tags, PDF links, label chips that remove a
selection and tree expanders. Enlarge the clickable area independently of the icon: `tap-target` brings a small control to
44px for a finger.
DOM order matches visual order, with one exception: in their two-column layout the signature request and batch pages
keep the action card first in the DOM though it sits right of the viewer, so its primary is the first stop after the
page bar, as it is in the single column.

## 6. Motion

Shared classes live in `primitives/motion.ts` (`buttonMotion`, `floatingMotion`, `dialogMotion`, `scrimClasses`).
`transition-property` is always explicit (no `transition-all`). Exits are shorter than entrances and ease in.

| Element                                                                                | Motion                                                                                                                                                                                                                   |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Hover (rail, panel, rows, buttons)                                                     | `background-color`/`color` 120ms; text buttons press `translateY(1px)`, icon buttons don't                                                                                                                               |
| Tooltip                                                                                | 100ms delay (`TOOLTIP_DELAY`), 400ms on the rail (`TOOLTIP_DELAY_SLOW`); siblings open instantly within 300ms                                                                                                            |
| Popover, menu, combobox list                                                           | opacity + scale .97→1 from the trigger, 160ms in / 120ms out (`floatingMotion`)                                                                                                                                          |
| Dialog and scrim                                                                       | opacity (+ scale .97 on the panel), 200ms in / 150ms out (`dialogMotion`)                                                                                                                                                |
| Bottom sheet (dialogs below 760px)                                                     | slide up with the dialog fade, 200ms in / 150ms out                                                                                                                                                                      |
| Panel appearing or leaving                                                             | panel and content slide as transforms, 220ms in / 180ms out; width never animates                                                                                                                                        |
| Favorites and areas trading places                                                     | none where there is a panel; elsewhere the content alone slides, with the panel's timing, uncovering the favorites or covering them                                                                                      |
| Navigation sheet (Menu, To do, sections)                                               | phones: slides up from behind the bottom bar, 220ms in / 150ms out; tablets: a 160ms fade                                                                                                                                |
| Overview's charts, once per page load                                                  | the line drawn left to right in 700ms, bars from their baseline in 420ms, 25ms apart; none with reduced motion                                                                                                           |
| Accordion, collapsible, tree                                                           | `grid-template-rows` 0fr→1fr 200ms (`--pn-ease-move`) + content opacity; chevron rotates                                                                                                                                 |
| Drag (Projects)                                                                        | ghost lifts instantly; siblings move 160ms; drop settles 200ms                                                                                                                                                           |
| Optimistic row removal                                                                 | opacity out 120ms, then unmount without height animation                                                                                                                                                                 |
| Copy feedback (invite link)                                                            | icon swap with a short bounce-free spring                                                                                                                                                                                |
| Chart tooltip and hover guide                                                          | none: they follow the pointer or keyboard focus                                                                                                                                                                          |
| Skeleton                                                                               | opacity pulse 1.4s; the only loop besides spinners                                                                                                                                                                       |
| Empty signature spot filled (composer)                                                 | the same box changes border, fill and text colour, 150ms ease-out; the dashed border snaps to solid                                                                                                                      |
| Signer order number appearing (composer)                                               | opacity 0→1, 150ms ease-out, in the column the rows already keep for it                                                                                                                                                  |
| Theme toggle                                                                           | light-bulb reveal: a View Transition `clip-path` circle from the toggle (700ms to light, 520ms to dark), reversible mid-way; element transitions are off while it runs (`data-theme-switching`). Go through `useTheme()` |
| Signature box after signing                                                            | opacity 1→0, 200ms `--pn-ease-move`, once the signing dialog's exit ends; the stamp is already drawn underneath, hidden by the leaving box's opaque fill. A new PDF version replaces each page without a fade            |
| Navigation, sort, filter, paging, inline-edit swaps, search overlay, active indicators | none                                                                                                                                                                                                                     |

Reduced motion: the global rule in `styles.css` zeroes CSS durations; `motion/react` code checks `useReducedMotion()`;
the theme reveal and the skeleton pulse switch off; the signed box is removed at once.

## 7. Copy

Regolamenti, Associazioni, Progetti and the Blog are the Italian parts of the dashboard: their pages, dialogs, toasts
and empty states follow these rules in Italian ("Crea bozza", "Bozza creata.", "Non è stato possibile creare la bozza."), dates as the documents print them
("12/03/2026", `regulations-format.ts`), and pass `locale="it"` to the primitives that print their own words.

- Sentence case everywhere. Verb first, object named: "Delete passkey", "Save labels".
- No "please", "successfully", exclamation marks or "Are you sure". Contractions are fine in errors.
- "Microsoft 365", never "Azure" or "Office 365", in user-facing text ("Microsoft Entra" when naming the directory).
- **Confirmations:** title "{Verb} {object}?", one sentence stating the consequence, `Cancel` + "{Verb} {object}"
  (danger for destructive, primary for publish). Discard prompts use `Keep editing` / `Discard`.
- **Toasts:** success "{Object} {past participle}." ("Group deleted.", "Grant created for {name}."); error "Couldn't
  {verb} {object}." plus at most one next step; partial "{What happened}, but {what didn't}." Server messages that carry
  information are shown verbatim. No success toast where the page already says the outcome in place (§5 Dialogs).
- **Empty states:** title "No {things} yet" (nothing exists), "No {things} match" (filtered), or a scoped title when the
  view is a subset ("No open reports", "Nothing needs attention"); one sentence on what will appear and how, or how to
  widen the filter. Action: the page's create action as `outline` (the header primary stays), or a `ghost` "Clear
  search"/"Clear filters".
- **Counts** (`Count`, `Intl.PluralRules`): "{n} {noun}" or "{n} of {total} {noun}", joined with ", ", never "results".
  The page header's context line carries the list's total, so the toolbar `Count` appears only while search or a
  filter narrows the list ("12 of 680 groups"). Segmented filters show a bare total per option over the whole list. Next to such a filter the toolbar `Count` appears
  only while search or another filter narrows the list further.
- **Dates** (`src/lib/format.ts`): "6 Oct 2026", "6 Oct 2026, 09:00", ranges with " → ". Fixed English month names (`Jan`…`Sep`…`Dec`), with unpadded days. Always `Europe/Rome` and
  `en-GB`, so server and browser render the same text; inputs use the local timezone. No relative times in tables.
- **Unset values:** `Unset` renders `—` (muted, `aria-label="Not set"`) instead of "Not set", "No description" and the
  like. Fallbacks that name a thing stay words: "Unnamed passkey", "Unknown device", "User {id}".

## 8. Page notes

- **Telegram moderation**: one row of the portal's section tabs is the whole navigation, with no view switch above it.
  On the left is what waits: All, where the page opens, then a tab per kind (`?kind=`), each with its count: Reports
  (from people), Spam (the campaign filter) and Granted (messages sent with a grant). At the far end is what is over
  (`?view=`): Handled and Log, with their filters under the row. When the row is under 700px the tabs are two rows of
  three. All and the kinds show one card per decision, not table rows, because what the person wrote is what decides,
  newest first. Handling a tab's last card leaves the moderator there. The panel and rail count only reports and spam:
  a granted message needs no decision. A card is framed in its color (`--pn-frame-*`) and reads from the top. The 36px
  strip says why it is here: who reported it, or the suspicion in words and as one to three bars, or the grant; the
  time is on its right, or below when a long name needs the row. Solid red High, amber Medium, olive Low, blue for a
  report, gray for a granted message: only High is a solid fill, like the Ban all button. Below come the person the
  decision is about, the group (underlined, it opens Telegram > Groups searched for it), and what they wrote, across
  the whole column and three lines of it until opened; a review adds the filter's reasons on the right (below under
  860px of card width), with everything else it knows behind Details. A message in neither Italian nor English,
  reported or under review, has its English translation under it, in the same bubble but smaller and muted, with the
  language it was in. The footer has, on the left, the link to the
  message and what the bot already did (muted for how long and until when, or since when that is over; a warning when
  it couldn't delete the message; without a message, writing blocked until someone decides), and on the right the
  buttons. The buttons have an icon and a label and run from the mildest to the strongest, one color per strength:
  outlines (`--pn-act-*`) in green Ignore and Release, blue Delete, yellow Kick and End grant, orange Ban, then Ban
  all filled in red (`--pn-ban-all-*`). They are a 40px row, or two columns of 44px under 500px. Every button but
  Ignore and Release asks first, in a dialog that leads with the button's icon in the button's color and a title that
  starts with the action in capitals ("BAN ALL Marco Esempio?"); Ban all's is red all over (`tone="alarm"`). The bot's
  own answer shows in the dialog when it refuses, and a card someone else decided leaves with a notice. After an
  answer that got lost, like after a timeout, it says to check the card in Telegram first. Without a linked Telegram
  account the cards have no buttons and one notice says why. New cards and decisions made in Telegram show at once,
  but never while a dialog is open or a button runs; without live updates the page reloads every 30 seconds. A Handled
  row opens its card in a dialog that reads in the same order: a band in the color of the outcome says how it ended,
  by whom, when and where; then the person, the group and the message as on the card; then why the card was there. No
  label and value rows. Handled and Log are Lists built alike: the person with their avatar, what belongs together on
  two lines in one column (the kind over the group, the group over the reason, the time over a mute's end), and last
  the outcome or action as a badge as wide as its column, the only color in the row. In Log, BAN ALL is filled in red like the Ban all
  button, a ban in one group only tinted. A Telegram user's name is underlined in the
  text color (`PersonLink`), without the username: hovering or focusing it opens a card with name, username and ID,
  and it leads to their page.
- **Telegram user messages**: a spaced feed with the group above each message, a borderless message bubble, and
  the timestamp and Telegram link below. Chat IDs stay in the group tooltip; message IDs name the accessible link.
  Message text preserves line breaks and wraps long words and URLs.

Rules that the templates above don't imply.

- **Overview**: a total that failed to load shows `—` and one warning alert with Retry. The users chart reads
  `tg.users.getCreationHistory` (new users per Europe/Rome day, from `created_at`) through `getTelegramUserHistory`; the
  range buckets are computed in the browser. It marks the latest point and pins the tooltip and crosshair on tap (tap
  again, outside, or Esc dismisses). Only keyboard `:focus-visible` draws the app focus ring. While the backend lacks
  the procedure, or refuses it as unauthenticated (agent mode calls it anonymously and the procedure is token-only), the
  chart is left out and the total stays.
- **Account**: the exemplar Settings page. Passkeys and sessions load together and share one Retry. Sign out needs no
  confirmation (signing in again undoes it).
- **Telegram users**: no create action (users appear once the bot sees them); search strips a leading `@`.
- **Telegram user**: grant actions (End grant, Add grant) are the page header actions, as grants are the main act on a
  user. Role buttons disable with a tooltip explaining why instead of hiding.
- **Grants**: a row opens the grantee; "Authorized by" links to the grantor.
- **Telegram and WhatsApp groups**: `?q=` prefills the search and `?visibility=` the segment (Reports, Overview and the
  user page link here that way). Telegram groups are bot-managed: no create action, the destructive action is "Leave".
  The visibility toggle is optimistic with one request in flight.
- **Microsoft 365 members**: the member ID edit is optimistic.
- **Projects**: one column at every width, because card order is the order on the website; the whole card drags to
  reorder (pointer after 5px, so its buttons and links still click; touch after a 250ms press; keyboard with
  Space/Enter on the focused card). A grip marks the card's left edge from 760px and its border takes the hover line.
  A failed reorder reverts. Project links truncate at every width (the hint shows the full URL). Segments replace `Count`.
  The slug sets the project's page, `polinetwork.org/progetti/<slug>` (its hint, and the globe action in view mode): a
  new project's follows the title until edited (empty, the backend makes it from the title), an existing one's never
  changes on its own. Typing a different slug for a saved project shows a bordered danger `InlineAlert` under the
  fields, with Keep the current slug: the old address will answer 404, breaking every shared link and search result.
- **Project page** (Website › Projects › a project, from its title or Links and downloads): a Record page, its meta the
  project's website page and main link, whose one
  `SectionCard` lists the links and downloads in their website order, each with its kind's icon, "Kind · label" (the
  Italian label, else the English one) and its address. Writers drag them by the grip, as in Documents, and edit or
  delete them from the row; without `web:content:write` the page is read-only. With no links the empty state says
  whether the website falls back to the project's main link.
- **Associations**: 17px semibold titles, IT/EN tags in a left column beside the description, and a divided footer
  with the public-link count left and Manage links right; edit/delete stay in the header. Links are edited in their
  own dialog, not inline.
- **FAQs**: the categories are a list beside the questions (icon, Italian title, count; pills below 1100px, running to
  the screen edges on phones) ending in a dashed "Add category"; on phones questions wrap up to three lines; the selected category's header holds its edit and delete actions and the question search. Writers drag categories and questions into their website order by the grip, as in Documents; questions don't drag while a search filters them or one is being edited.
- **Ringraziamenti**: the projects are a list beside the chosen one (a grid glyph for a project with populated sections, a
  rows glyph for a narrow one; name, people count; pills below 1100px) ending in a dashed "Nuovo progetto". The
  project's header shows the width of its website card once the project has people, and holds its link and actions; each
  section is a heading (icon tile, name, count, Aggiungi, arrows to move it, edit, delete) above its people. A person's
  dialog has one name field, which suggests People's names with `people:read`.
- **Freshman guide**: the latest edition is a card (version, "Latest", publication date, Download PDF) above the "All
  editions" table. Mobile editions remain compact single rows: version, date, PDF and delete.
- **Categories**: each fixed root is a card that opens it, with its first five sub-categories as chips carrying their
  group counts and "+ n more".
- **Labels**: three kinds (categories, attributes, publications), each a `SectionHeading` with a one-line description:
  with Regolamenti › Documenti, the only section descriptions in the app, because users confuse the kinds.
- **Categories and tag pages**: a node lists only groups tagged with exactly that path. Category titles are 28px on
  mobile; sub-category cards show a dot and the count below the name. The Groups heading has the direct count, with
  full-width search below it on mobile. Publishing a tag acts on every
  row, not the searched subset.
- **Reports**: rows group duplicates (`×n`), but counts and the panel badge count individual reports. Open is
  oldest-first, Closed newest-first. Closed columns are Reference, Status, Issue, Details, Date; mobile status and issue sit at the
  top right of the reference, and absent details render nothing. Report links are monospace; missing groups have
  their own icon. "Open reported link" comes before Not an issue and Resolve, and stays on Closed and
  without write access: anyone can send a report, so a confirmation shows the full link and warns that it may not be
  safe before it opens in a new tab. The link is one line that scrolls sideways, with a button that wraps it when it
  doesn't fit. A reported short link has the invite it led to at the time under it ("Led to t.me/…"). On a broken WhatsApp link "Update link"
  takes the place of Resolve: it asks for the group's new invite link, saves it and closes the reports. Without
  `wa:groups:manage`, and for Telegram links (the bot's) and missing groups, Resolve only marks them as resolved.
- **Signatures**: the request and batch pages put the PDF viewer (pdf.js, so every browser renders the same) left of
  a 360px column once the page content is 896px wide (a container query, so the viewer keeps about 520px; windows
  from about 1270px with the panel). There the page doesn't scroll: the viewer fills the window, the action card sits
  at the top of the column and the cards under it scroll by themselves in a "Request details" region, a tab stop only
  while it has something to scroll; narrower, the page stacks card, viewer, rest and scrolls.
  The action card (`EsignActionCard`; every state comes from `requestCardState` in `request-card.ts`, unit-tested) holds
  the page's `h1` and its primary, so the page bar has neither the title nor "Sign with CIE": the title, a status line
  (badge, then "Segretario · p. 1" or "1 of 2 signed", never "0 of 1", here or in the lists), one sentence on where
  things stand ("Check the
  blue box, then sign with CIE.", "Waiting for Mario Rossi.", "You signed at 10:25. Mario Rossi signs next; we emailed
  them."; a completed request's "Saving to…" lines become "Saved to…" in place), at most one full-width primary (Sign
  with CIE, Next to sign, Send again) and a footer row: one ghost on the left ("Sign N together", N counting this
  document and the others the batch opens with, at most ten, as To sign's button does), the one red outline
  button on the right (Decline for a pending signer, Cancel request for its creator, Delete request once declined or
  cancelled). A completed request keeps Delete at the end of the column, where red doesn't read as an alarm.
  The sentence is a focus target without a ring. Order numbers show, on the boxes and the Signers rows, only where the
  order holds (ordered, two or more signers); otherwise a row shows the signer's initials.
  Signers is left out when the viewer signs alone; others whose turn is open read "Their turn", and whether they were
  emailed is said once: in the card when one person's turn is open, otherwise on their row. Delivery shows only while
  the request is in progress, and Activity leaves out what the card and the rows already say. A PDF signed elsewhere
  can't be uploaded: PoliNetwork eSign is the only way to sign.
  Phones and tablets review only: every way to sign gives way to "Signing needs your computer with the card reader and
  PoliNetwork eSign. This document will be waiting in To sign.", the box doesn't drag and no signature starts. The
  server render goes by the User-Agent; a Mac's may be an iPad's, so there both variants render until hydration, behind
  `(hover: none) and (pointer: coarse)`.
  The signer's box is blue and draggable, other pending signers' boxes are dashed. Until their first signature, "Move
  box" in the viewer's toolbar (a menu of "Signature · p. 2" with several places; only the icon below a 420px toolbar)
  works like the composer's: the next click on any page puts the box there, the toolbar says so in place of the page
  counter, and Esc or Cancel stops it and returns focus to Move box. A box also drags to any page: over another page
  it is drawn there and moves to it when dropped, re-measured for that page (same size in points) and kept inside it;
  near the viewer's top or bottom edge the drag scrolls the pages; between pages or off them it turns red with "Drop it
  on a page", and a drop there leaves it where it last was on a page. A box the backend would refuse (off the
  document, under 3% a side, sticking out of its page: `placement.ts`, the backend's rules) is red with the reason, and
  Sign with CIE (Send request in New request) stays off with that reason under it. With two boxes or more, "‹ Spot 2
  of 5 ›" in the viewer's toolbar (and `[` / `]` outside a field) steps through them in reading order, bringing each to
  the middle of the viewer and ringing it for a moment: the viewer's own boxes still to sign here, every box in New
  request. The viewer opens on the spot that matters (the
  viewer's box, the spot they just signed, else the box of whoever's turn it is), jumps without scrolling smoothly, and
  zooming keeps the middle of the view in place.
  Signature boxes use the light palette in both themes, because they sit on white paper. "Sign with CIE" opens the
  PoliNetwork eSign's own page in a popup: the PIN is typed there, never in the dashboard. The dialog behind it
  (`useSignWithCie`, rules in `signing-state.ts`) has one 40px tile, one title, at most one line or a batch's list, and
  a footer of "Cancel signature" ("Stop here" once part of a batch is signed) or "Close" and one primary; states swap
  without motion inside one live region; a quiet action under the words (a ghost button with its icon, in the text
  colour) is the other way on, never part of the description. It waits for the agent's `ready` (or an older agent
  fetching its job): without it after 2.5 s (4 s in a browser that has never run it) it closes the window and says
  PoliNetwork eSign isn't running, offering "Start PoliNetwork eSign" to a browser that has run it and "Install
  PoliNetwork eSign" with "It's already installed: start it" otherwise; a Start that got no answer says "PoliNetwork
  eSign didn't start" with Try again. An agent too old to sign gets "Update PoliNetwork eSign" with the download for
  the computer's system (on Linux, the package or the download page). Errors the agent window can retry stay there; the dialog shows
  only what ends the attempt. Once everything is signed the page updates behind the dialog: the card turns into the
  outcome, the viewer stays on the signed spot and draws the new version, then the agent window and the dialog close
  together (1 to 4 s after the signature) and the blue box dissolves into the stamp. A batch that signed only some
  documents stays open until Close. New request and the batch hand off to another page, so their dialog lives above the
  routes (`EsignSigningHost`): the batch opens To sign under it and toasts once it closes; New request opens the new
  request's page under it, with the request and its signed PDF fetched first, and closes once that page has drawn the
  signed spot, where the box then dissolves as above, with no toast and focus on the card's sentence.
  The signing dialog is 520px wide, wider than a confirmation, so every title holds one line.
  A person appears once however many places they sign: their places are buttons under their name
  ("Signature · p. 2", "Mark · p. 1") whose menu switches the kind, moves or removes the place and rings its box on
  the page; marks have a dashed border.
  With several documents waiting, "Sign N together" opens a strip of up to ten documents in the page bar's toolbar row,
  led by the one it came from, already checked and with the boxes moved there. Each is checked by opening it (a check
  replaces its number) and can be left out; the card's primary stays "Next document" until all are checked, then
  becomes "Sign N documents" (one agent window, one PIN). The icon beside the title opens the request in a new tab,
  because the review lives only in this page.
  The requests list names whom an in-progress request waits on ("Waiting for X"); To sign has no Status column (every
  row is the viewer's turn) and no way to start a request: "New request" lives in Requests. `?status=` keeps the
  status segment across Back. Phones and tablets can't sign (`useCanSignHere`): on them an info note takes the place of
  "Sign N together". Setup preselects the computer's system. Its install step opens with the primary, which downloads
  that system's installer at once ("Download for macOS", release page for Linux), and a quiet "Other systems and
  versions" link under it; what to do with the file follows. On a phone an info alert leads: open the page on
  the computer, or choose its system to read the steps; no system is preselected and the download is an outline
  button. A Mac's User-Agent may be an iPad's, so the server renders both until hydration, as the request page does.
  Signatures › Drives (`esign:drives:manage`) has a card per drive with two rules, "Request signatures" and "Be asked
  to sign": chips for roles (people icon) and permissions (key icon), an inline picker listing both, a "Default: …"
  line while empty, and Save/Discard per drive. Unknown keys show as warning chips. On a new request, signers who may
  not sign the documents of the chosen drives are left out of the list, which says why when that leaves nobody. The
  signer picker lists people only once a search is typed, each with the email under the name; the viewer is the
  exception, listed as soon as the list opens, and carries a blue "You" chip here and in signer lists.
  New request is a workspace (§3). Before there is a document it offers only ways to choose one: the drive browser
  where the viewer will be and a dropzone where the column will be. Then the PDF fills the left ("Change PDF" in its
  toolbar opens the same choice in a dialog) and the column holds the title as a quiet field, the signers and the
  delivery, with no headings or hints. Signers are always open: one 40px row each (the order number while ordered
  with two or more people, in a column kept from the second row on so the roles never move, the role, the name, and a
  "More actions" menu for moving, adding a place and removing);
  place buttons show only with several places. Hovering a row rings its boxes and hovering a box tints its row. The
  signature labels in the PDF's text ("Il Segretario", "Il Presidente") become spots: a row with the label as its role
  and a "Choose signer…" picker, and a dashed box on the label's signature line, under the label or above it, else
  beside it on its line, that covers no text, no other label and no signature already on the page and never sits past
  another label; labels stacked too close for a box between them get their boxes beside them, lined up; clicking the box opens the picker, and picking
  a person turns it into their box. Labels match whole and keep their qualifiers, also when a narrow cell wraps them
  ("Il Vice" over "Presidente"): "Vicepresidente" and "Vice Presidente" are never the Presidente spot. A label with no
  room to sign, a field filled in on its line ("Presidente: Mario Rossi"), a sentence ending on a line of its own and
  a label already signed are not spots. The focus starts in the first spot and moves on to the next one. "Add signer"
  under the spots, and the free picker when there are none, add someone without a spot; a free row's role that names
  an empty spot moves the person into it, and one that names a label elsewhere moves their box under it, only where it
  covers nothing. Boxes of people without a spot share the foot of the last page in signing order, laid out again as
  people are added; someone added while the user has scrolled to an earlier page gets a box on that page instead, in
  clear space on screen. "Add spot" under a signer adds another box at once on the page in view (the page in the
  middle of the viewer), in clear space on screen when there is room: a mark by default (their one signature shown
  again, drawn by it), a full signature from the chip's menu. However many spots, the signer signs them in one go with
  one PIN, as the row says ("One PIN signs all 3 spots."). The picker highlights its first person, so Enter picks the viewer before anything is typed. "Me"
  at the end of the first empty spot ("Add me as Segretario"), else of the free picker, adds the viewer in one click.
  An empty spot blocks sending until it is filled or removed. Delivery is two summary rows in the request page's words
  ("Will be saved to OneDrive: Verbali/… - firmato.pdf", always in full, and "No email" or the recipients): each opens
  its fields under it, and opens by itself when its check fails. After an upload the save row starts open on the
  folder browser at the drive root ("Choose where to save the signed PDF", with "Save here" demoted to outline and
  "Don't save to OneDrive"). The browser's bar has Up and a breadcrumb from the drive's root (the drive's name, or a
  house beside the drive picker; deeper than three levels, the folders between the root and the open one sit in a "…"
  menu) and, when choosing a folder, "New folder": a name field at the top of the list (Enter creates, Escape closes,
  OneDrive's name rules and names already in the folder checked on Enter), which opens the new folder with the focus on
  "Save here". A folder that won't list shows its error with "Try again". A blocked submit shows each problem at its control, never in a banner, and focuses the
  first one (the folder browser's first row for a missing folder). The primary reads "Sign with CIE" when the viewer is
  the only signer and "Sign and send" when the viewer signs first, creating the request and opening PoliNetwork eSign
  in one click; otherwise, and on phones and tablets, "Send request". It carries a `Kbd` hint: ⌘/Ctrl+Enter runs it
  from anywhere on the page, after an open field has finished what its blur does, and plain Enter never submits.
  `?from=<request id>` starts New request from an earlier request in any status ("Send again"): title, signers in
  order with their roles, the order, folder, file name and email come filled in, and leaving asks to discard only after
  an edit. The PDF is the same OneDrive file read again, so a corrected file saved over the original is the one sent;
  an upload, or a file OneDrive no longer gives, is the request's first version. While it opens the viewer shows blank
  pages with "Opening the PDF…", the signers group keeps its final height and the primary waits. Under the title a
  declined request says who declined and why, then "Same PDF as before." when nothing changed ("Check again" re-reads
  a OneDrive file); a cancelled one says nothing. A signer who may no longer sign reads "Can't sign anymore." and
  blocks sending until removed. A request that can't be read opens the empty composer with "Couldn't load that
  request.".
- **Account**: permissions are grouped by area (Dashboard, Telegram, WhatsApp, group labels, Microsoft 365, Web) with
  the service icon.
- **People**: one record per person whether or not they have an account; Overview, Admins, Teams, Census and
  Linking all open the same record (`/dashboard/people/$personId`). The record reads as one person: header, then
  Account and, for `soci:read`, Socio side by side from 900px, then Roles and Past roles beside Contacts, Profile and
  HR notes, then Activity. Overview and Admins filter by Telegram linked and, for `soci:read`, show a Socio column (the
  member number). Account status always shows a badge,
  Not linked included. Mobile list cards replace unlabelled column values with one line of role chips or status
  badges in the name cell. Dialogs that need fields and are destructive (End admin role, End membership, I'm leaving)
  use `FormDialog` with `tone="danger"`; plain confirmations stay `ConfirmDialog`. Delete record and Merge records are
  also `FormDialog`s with `tone="danger"`, since each first shows the backend's dry run; they sit in a Manage record card
  after Activity, Delete replaced by the reason when the record can't be deleted.
- **Soci › Register** (`docs/people/soci.md`): the Libro Soci, one record per admission. Status segments (Active /
  Ended / All) scope the table; Number leads on desktop, the name on mobile. Alerts above the table list the Soci
  group's accounts without a record (with Register) and each kind of mismatch, and a Fee filter menu narrows by this
  year's fee. From 24 December to 6 January, one more alert has Send greetings, for `soci:write`. Rows open the socio page (`/dashboard/people/soci/$number`), a deep page with Edit, Change number, a
  Volunteer roles row in the account card linking to the person page (for `people:read`) and a Fees card (one row per fee year, View receipt or Review, Mark as paid; the card's Mark as paid also opens a year
  that has no fee yet).
- **Soci › Fees** (`docs/people/soci.md`): a queue for one fee year (the Year menu, `?year=`), receipts to review first:
  segments To review / Due / Paid / Exempt with totals, and the To review count in the panel. The row's first action is
  Review for a receipt to review, an empty slot otherwise, then Mark as paid. Review is an `lg` `FormDialog` with the
  receipt (eSign's `PdfViewer` in its compact mode, or the image), the declared transfer and the last rejection;
  Reject switches it to a required reason with three one-click starts (`tone="danger"`, Back on the left), and after
  31 December warns that the socio lapses. Amounts are `formatEuro` ("€5.00") with tabular numbers.
- **Socio card** (My area): the membership, this year's fee (bank details with a copy button per value and Upload
  transfer receipt while Due, the review state and Replace receipt once uploaded, the last rejection in a danger
  alert), past fees, and My details with Complete your details while fields are missing. A socio without a People
  record sees only the Socio card.
- **Admins**: Groups, Capo Admin of reference, Member and Census never hide; the rest follow the table width. The four
  quick filters scroll sideways on phones.
- **Teams**: index cards then all members; a Team Lead without `people:read` sees only their team, as the section
  itself. Team-field columns come from `TEAMS` in `src/features/people/types.ts`.
- **Census**: answer segments become a filter menu on phones. The import wizard skips steps with nothing to settle and
  saves nothing before Confirm. Reminders report sent and skipped counts after sending.
- **Linking**: segments Not linked, Invites and Recently linked (last 30 days), each with its total. Send invite
  needs a contact email (an empty slot otherwise); Unlink is left out while a change for the record waits for Auth.
  The invite landing page (`/people/invite`) is a centred card outside the shell, like Unauthorized.
- **Setup checklist** (My area, `docs/people/decisions.md`): a flush `SectionCard` "Set up your account", "{n} of {m}
  steps done", one row per item with a success `CircleCheck` or a muted `Circle`, the step's text, and its actions (ghost
  "Not a socio" / "Dismiss" before the outline step in Auth). Done, it shrinks to one "Account set up" line.
- **Capo Admin** (Telegram) and **My area** (Account): self-service pages that open with `people:self` and a role on
  the person's own record; no personal emails of others, only phone, Telegram and PoliNetwork addresses.
- **Regolamenti**: Documenti has a section per kind (Regolamenti, Documenti generali, Privati, Sola consultazione),
  each a `SectionHeading` with a one-line description, as on Labels and for the same reason: the kinds are easy to
  confuse. A document is a card that opens it: a 36px tile with the kind's icon (a lock for private ones, a book for
  sola consultazione), the title and one 12px line (version in force, open drafts) whose parts wrap whole. A
  repository document still being created is a card that doesn't open: "In creazione" (brand) or "Non creato"
  (danger), its pull request as an icon button and, when it failed, the error and "Crea di nuovo" (under the text on
  phones). The document page shows the kind as a `Chip` ("Privato", "Sola consultazione") next to the title and one
  sentence on its rules; sola consultazione puts "Apri il PDF" and "Scarica il PDF" in the page header and has no
  drafts, an uploaded PDF has "Carica nuova versione" and no drafts. A document page lists its versions and its
  drafts. A version row
  is the label with "In vigore" on the newest (the label truncates, the badge never shrinks) over its origin as the
  12px line, then Pubblicata and five action slots, empty where a version lacks one so the icons align: Apri il PDF,
  Scarica il PDF, Differenze (RRI only), the GitHub release (repository documents) and "Nuova bozza da qui" (documents
  that take drafts); the set of slots is the document's, so every row has the same. PDFs open in `PdfDialog`
  (`pdf-dialog.tsx`): a dialog as tall as the window (a full-height sheet on phones) around eSign's pdf.js
  `PdfViewer`, with the page counter, zoom and Download in its toolbar; the pages take the focus, so the keyboard
  scrolls them, and Esc closes it. The differences page opens its PDF there, and the editor's preview has "Apri a tutta
  altezza". Bozze adds "Il tuo accesso" for people
  admitted only by an assignment, who see no other section. The editor is a workspace (`PageContent fill`); the
  procedure page is a record with the states as a stepper, disabled transitions showing why, and the emanation's steps
  live (a documento's card is "Pubblicazione", without the notices, and a private one's is a single sentence); the differences page is read-only (category summary, then old and new side by side for changed articles only).
  Deleghe is a list with a segmented Attive/Tutte filter.

Transfer receipt previews use eSign’s `PdfViewer` in its compact mode.
