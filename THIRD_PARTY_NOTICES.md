# Third-party notices

Bluemaster includes code adapted from the following projects.

## FriendFocus

- Source: https://github.com/PercyPham/FriendFocus (commit 135217a)
- Used in (ported from its TypeScript / React sources, adapted to Bluemaster's modules, UI kit and i18n):
  - `src/modules/feed-focus/utils/feed-dom.util.ts`: locating the home feed, post headers and the stories tray (`newsfeed_utils.ts`), used by `src/modules/auto-run/features/facebook/feed-focus.feature.ts` (`newsfeed_service.ts`)
  - `src/modules/feed-focus/components/FeedFocusStatusBar.tsx` + `src/contents/feed-focus-status.tsx`: floating "blocked today" bar (`FloatingStatusBar.tsx`)
  - `src/modules/feed-focus/utils/feed-picker-dom.util.ts`, `hooks/useFeedFocusPicker.ts`, `components/FeedFocusPickerBar.tsx` + `src/contents/feed-focus-picker.tsx`: picking friends / following / groups on Facebook's list pages (`friend_list`, `following_list`, `group_list` manual mode, `ManualSelectionUI.tsx`)
  - `src/modules/feed-focus/components/FeedFocusHero.tsx`, `FeedFocusSources.tsx`, `FeedFocusSetup.tsx`: dashboard and first-run layout (`DashboardView.tsx`, `FirstTimeSetupView.tsx`)
  - `src/modules/feed-focus/services/feed-focus-storage.service.ts`: reading FriendFocus backups (`data-transfer.ts`)
- License: MIT

```
MIT License

Copyright (c) 2026 Percy Pham

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
