# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- **Page Inviter** (Automation): invite friends to like / follow your Pages in three steps (Pages → people → start). Pages come from the ones you manage, the open tab, or an id / username / link. Invite everyone not invited yet (optional name, gender and never-invite filters) or pick people from the list Facebook's own invite dialog shows, paste UIDs or profile links (usernames are converted to UIDs), and reuse saved lists, including the people invited by the last run. Invites go through Facebook's invite API (built in, and refreshed from the page whenever Facebook changes it) or by driving the invite dialog on the open Page; Auto falls back to the dialog when the API keeps failing. A queue of Pages, batch size, random delays, long rests, per-Page and daily caps, a stop on repeated failures or on Facebook's limit, pause / resume, a live log, per-Page history and CSV export. Rewritten from scratch (inspired by a third-party extension without a license; none of its code is used).
- **Message Cleaner** (Content): archive or delete many Messenger chats in three steps (chats → action → start). Chats come from Facebook's API (inbox and archived, with type, last activity and unread count) plus the Messenger page's own list for end-to-end encrypted chats; filter by type, age, unread and name / id, and protect chats so they are never touched. Optionally every message is saved to an HTML file first, and a chat is only touched once Chrome confirms the file is saved. Deleting asks you to type the number of chats. Random delays, a daily cap, a stop on repeated failures, pause / resume / stop, waits (instead of failing) while the tab is hidden or Facebook asks for the chats PIN, a live log, CSV export and a history tab. Rewritten from scratch (inspired by a third-party extension; none of its code is used).
- The panel reopens on the screen you used last.
- Shared helpers: `run-control.util` (pause / countdown / visible-tab waits), `createDailyCounter`, `chromeUtils.withStorageLock`, `formatLogTime`.
- Shared helpers: `randomInt` (utils/common.util), `chromeUtils.onStorageChange`, `parseFbLink` moved to `facebook/utils/fb-link.util` (Feed Focus re-exports it), and the shared UI `LabelTip` (label + help tooltip, now also used by the delay settings) and `Disclosure` (foldable section).

### Changed
- The managed-Pages list (Inbox) also returns each Page's profile id, which invite / follow APIs need.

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
