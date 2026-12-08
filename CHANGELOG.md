# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.3.0] - 2026-12-08

### Added
- **Page Inviter** (Automation): invite friends to like / follow your Pages in three steps (Pages → people → start). Pages come from the ones you manage, the open tab, or an id / username / link. Invite everyone not invited yet (optional name, gender and never-invite filters) or pick people from the list Facebook's own invite dialog shows, paste UIDs or profile links (usernames are converted to UIDs), and reuse saved lists, including the people invited by the last run. Invites go through Facebook's invite API (built in, and refreshed from the page whenever Facebook changes it) or by driving the invite dialog on the open Page; Auto falls back to the dialog when the API keeps failing. A queue of Pages, batch size, random delays, long rests, per-Page and daily caps, a stop on repeated failures or on Facebook's limit, pause / resume, a live log, per-Page history and CSV export. Rewritten from scratch (inspired by a third-party extension without a license; none of its code is used).
- **Message Cleaner** (Content): archive or delete many Messenger chats in three steps (chats → action → start). Chats come from Facebook's API (inbox and archived, with type, last activity and unread count) plus the Messenger page's own list for end-to-end encrypted chats; filter by type, age, unread and name / id, and protect chats so they are never touched. Optionally every message is saved to an HTML file first, and a chat is only touched once Chrome confirms the file is saved. Deleting asks you to type the number of chats. Random delays, a daily cap, a stop on repeated failures, pause / resume / stop, waits (instead of failing) while the tab is hidden or Facebook asks for the chats PIN, a live log, CSV export and a history tab. Rewritten from scratch (inspired by a third-party extension; none of its code is used).
- The panel reopens on the screen you used last.
- Shared helpers: `run-control.util` (pause / countdown / visible-tab waits), `createDailyCounter`, `chromeUtils.withStorageLock`, `formatLogTime`.
- Shared helpers: `randomInt` (utils/common.util), `chromeUtils.onStorageChange`, `parseFbLink` moved to `facebook/utils/fb-link.util` (Feed Focus re-exports it), and the shared UI `LabelTip` (label + help tooltip, now also used by the delay settings) and `Disclosure` (foldable section).

### Changed
- The managed-Pages list (Inbox) also returns each Page's profile id, which invite / follow APIs need.
- The "Facebook" menu group is now "Download & Extract" (bulk download, multi-URL download, UID scan) with a download icon; Access Token moved to Utilities.
- Delay settings are saved as soon as they are valid (no Apply button), so a run always uses what the panel shows.
- Bulk unfriend / unblock / unfollow / unlike, Max Power Share and large Post Radar runs ask for confirmation first; Max Power Share no longer ticks every group by default.

### Security
- The localhost bridge (`externally_connectable`) only answers `ping` in production builds. Before, any page on localhost could call `chrome.*` (every cookie of every site) and read the Facebook cookies and `fb_dtsg`.
- The Facebook cookie string is no longer stored with the account or returned by `GET_FB_USER_INFO`.
- Header-rewrite rules (Origin / Sec-Fetch-Site) only apply to Bluemaster's own requests, not to every site's requests to facebook.com.
- The background only accepts messages from Bluemaster itself; credentialed fetch relays are limited to Facebook-owned hosts, and cookie calls to Facebook unless they come from the cookie tool.
- Cookie export no longer shows other sites' cookies inside the facebook.com page; CSV exports neutralise formulas (`=`, `+`, `-`, `@`); Post Radar CSV imports keep only facebook.com links and https images.
- CI runs with read-only permissions; release actions are pinned to commit SHAs.

### Fixed
- Comments (Post Campaign comment-after-post, Comment Hunter, Auto Bot Comment) work again: Facebook's comment mutation now only accepts the post's pfbid feedback id, which is looked up from the post (numeric ids answered "field_exception"); the mutation uses Facebook's current doc_id and variables.
- Delay settings are kept across page loads (Facebook deletes unknown keys from its own localStorage a few seconds after each load, so they were silently reset); Max Power Share and Post Campaign rest ranges were inverted and are now 120–300 s and 600–900 s.
- Cached lists (friends, groups, following, liked pages, requests, posts, message threads) survive a page reload instead of being refetched on every visit; expired entries are cleaned up when the browser starts.
- Acting as a Page: profile requests wait while the `i_user` cookie is swapped, and a service worker stopped mid-request restores the cookie when it starts again instead of leaving the browser acting as the Page.
- Bulk tools also stop on a checkpoint / block returned to posting and commenting requests; Post Campaign logs a failed reaction or comment after posting instead of reporting it as done.
- Liked pages: the list walk pauses between pages and stops on a repeated cursor; Page identities synced by older builds show up again in Max Power Share.
- Image pickers skip unreadable files with a message instead of hanging.
- Posting to a group that needs admin approval no longer posts twice; a comment is never resent after an unclear response.
- Auto Bot Comment remembers commented posts per bot (7 days) instead of commenting the same posts again every round.
- Post Campaign: Stop really stops (per-run token, "Stopping…" until the loop exits); a failed media upload no longer posts text-only as a success; Pause holds before react / comment.
- Max Power Share, Post Radar, Comment Hunter, Auto Bot Comment and bulk account actions stop on checkpoint / block / rate-limit responses and after repeated failures.
- Waits use deadlines, so delays no longer stretch to minutes or hours in a background tab.
- Bulk actions (friends, groups, following, liked pages, requests, posts) only process selected rows that are still visible after search / filters, keep running safely across tab switches and stop when the tool is closed.
- The "mutual friends" request filter works in every Facebook language.
- Expired `fb_dtsg` is refreshed and the request retried; failed session scrapes are not cached; NDJSON responses with blank lines parse.
- Message download reports when it could not load every message; pages are deduped. Bulk downloads stop on a repeated cursor and count failed items.
- Inbox: stopping a campaign and starting another no longer mixes their progress; the report lists every customer and is CSV-escaped.
- Download history is merged between tabs instead of overwritten; download resume gives up after 5 tries.
- Spin text only splits on `|` for single-line options or `{a|b}` groups, so a post containing "|" is no longer cut.
- Modal traps focus and Esc closes only the top layer; the sidebar no longer steals focus while typing.

## [1.2.0] - 2026-12-07

### Added
- **Feed Focus** (Content): allowlist filter for the home feed. Only posts and stories from the friends, groups and pages you tick stay visible; ads, sponsored posts, reels, suggestions and everyone else are hidden. Friends, groups and following are synced from your account with the existing services, each entry can be unticked or picked right on Facebook's list pages, following and groups can be switched off as sources, lists export / import as JSON, a floating bar and today / 7-day / average counters show posts blocked, and first run is a single "Start" button that loads every list and switches the filter on. The sidebar can now be opened on a route from other content scripts (`OPEN_SIDEBAR_EVENT`). Off by default; everything runs locally.

### Changed
- New logo and extension icon: a white "B" with a gold crown on a blue tile. The toolbar icon (16 / 32 px) uses a bolder, pixel-aligned version so it stays readable, every icon size is rendered straight from the SVGs (`pnpm icons`), and every in-app logo comes from one `Logo` component; the floating button shows the B and crown centred on a blue gradient. The floating launcher buttons are smaller (36 / 32 px) and now lift, glow and change colour on hover.

### Fixed
- Opening the extension a few days after verifying no longer asks to verify Facebook again: an expired avatar link (Facebook CDN links are signed and expire) used to drop the saved account, and could even log you out when pressing "Verify". The saved account now loads regardless, refreshes its `fb_dtsg` / name / avatar silently in the background, and switches automatically when Facebook is logged in as a different account.

## [1.1.0] - 2026-11-07

### Added
- Account tools: **Friends** (filter, unfriend, block, restrict, block messages, poke, bulk actions, CSV; tabs for blocked / restricted / message-blocked, received and sent requests), **Groups** (leave inactive groups, cancel pending requests, join suggested groups) and **Following** (unfollow / re-follow, unlike pages).
- Content tools: **My posts** (filter, delete, hide, untag, trash, archive in bulk) and **Download messages** (HTML, CSV, TXT, Excel).
- Automation tools: **Multi-group posting**, **Bulk share** (groups and profile / Page timelines, each as its own identity), **Post Radar**, **Search & comment** and **Auto bot comment** (topic-based group library, templates, schedules).
- Shared safety settings for every bulk action (random delay, rest periods, per-run cap, stop after repeated failures).
- Groups synced from your account, bots, templates and the group library are stored in extension storage and shared across tools.
- Sidebar: the navigation rail lists tool groups with fly-out menus; up to 12 tools can be pinned, with fade hints when the rail scrolls.
- UI kit: shared `Modal`, `ConfirmDialog`, `Dropdown` dividers, and themed tooltips on every icon button.

### Changed
- Service worker: the Facebook relay (credentialed fetch, photo upload, video chunk upload, acting as a Page) is one module shared by the web bridge and the sidebar; Page-identity requests are serialised so the `i_user` cookie is always restored. Content scripts can no longer call arbitrary `chrome.*` APIs through it.
- GraphQL requests back off exponentially on HTTP 429 instead of retrying immediately.
- Nothing is pinned to the rail by default for new installs.

### Fixed
- Inputs with an icon no longer render it as a grey addon box, and inputs keep their height inside scrolling panels.

## [1.0.2] - 2026-10-31

### Added
- Auto inbox: scheduled sending now works. The campaign runs in the service worker, is persisted in extension storage and is driven by `chrome.alarms`, so it starts at the chosen time and keeps going after the panel is closed, the page is reloaded or Chrome stops the worker. Optional end time stops it ("Hết giờ gửi"); "Gửi ngay" skips the wait. Reopening Auto Inbox shows the running campaign.

## [1.0.1] - 2026-10-31

### Fixed
- Auto inbox: the request config was lost whenever the service worker restarted, so scans and sends failed with "đóng và mở lại cửa sổ trình duyệt"; it is now reloaded on demand and refreshed once on stale-token errors.
- Sidebar: no more white flash on page load when the saved panel position is "center" or "full".

### Changed
- Auto inbox: customer scan runs up to 4 parallel time-sliced lanes with work stealing, asks for larger pages, drops the fixed 20-second wait at the end of every scan and backs off faster on errors.
- Auto inbox: scan results are cached per page for 7 days; re-scanning only fetches threads updated since, with a "Quét lại từ đầu" option for a full pass.
- Auto inbox: the stop button now ends the scan and keeps what was found; progress shows elapsed time and rate instead of a fixed 100%.
- Auto inbox: page list cached for 15 minutes with a refresh button; readable template tokens (`{name}`, `{me}`, `{you}`, `{emoji}`); native emoji picker.
- Manifest: `unlimitedStorage` so large inboxes and download history fit in extension storage.
- Update check: reads `version.json` from the repository (6-hour alarm, 1-hour cache) instead of the rate-limited GitHub API; proper semver comparison; builds below `min_supported` are blocked with an update screen; system notification fixed for MV3 (bundled icon, click handler registered at worker start). Needs the `alarms` permission.

## [1.0.0] - 2026-10-31

First public release under the Bluemaster name.

### Added
- Bulk download of photos, videos, reels, highlighted stories and active stories for profiles and groups, with file-name format presets, date-range filter, concurrency and delay controls, per-highlight folders.
- Multi-URL downloader with automatic type detection (post, video/reel/watch, story, album, comment video).
- Single-ZIP save mode so the browser asks where to save only once.
- Download core with retry and resume; persisted download history with per-job retry.
- Settings page with per-type file-name presets, theme, language and layout.
- Auto-run helpers for Facebook: block story/chat "seen" (XHR, fetch and WebSocket), show hidden reaction totals, video download and native-controls buttons.
- UID scraper, bulk inbox messaging, access-token and cookie tools carried over from the previous project.
- GitHub Actions CI (type-check, lint, build) and tag-driven releases.

### Changed
- Rebranded from "Xthuy Social" / "Facebook Master Tool"; Tailwind prefix is now `bm-`, downloads go to `Downloads/bluemaster`.
- Facebook service uses current GraphQL document IDs with legacy fallbacks.

### Removed
- Instagram, Threads, X, TikTok and Zalo features; the extension is Facebook-only.

[1.0.0]: https://github.com/thuytx03/bluemaster/releases/tag/v1.0.0
[1.0.1]: https://github.com/thuytx03/bluemaster/compare/v1.0.0...v1.0.1
[1.0.2]: https://github.com/thuytx03/bluemaster/compare/v1.0.1...v1.0.2
[1.1.0]: https://github.com/thuytx03/bluemaster/compare/v1.0.2...v1.1.0
[1.2.0]: https://github.com/thuytx03/bluemaster/compare/v1.1.0...v1.2.0
[1.3.0]: https://github.com/thuytx03/bluemaster/compare/v1.2.0...v1.3.0
