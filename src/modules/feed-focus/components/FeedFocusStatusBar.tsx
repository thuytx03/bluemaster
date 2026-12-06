import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { OPEN_SIDEBAR_EVENT } from "src/constants/app.constants"
import { APP_ROUTES } from "src/constants/route.constants"
import feedFocusStorage from "src/modules/feed-focus/services/feed-focus-storage.service"
import { cn } from "src/modules/shared/ui"

/** How long the bar stays after a new post is blocked (unless hovered) */
const AUTO_HIDE_MS = 2000

const isHomeFeed = () =>
  location.pathname === "/" || location.pathname === "/home.php"

/**
 * Floating "blocked today" indicator on the home feed: a thin bar with a
 * moving light that appears whenever a post is blocked; hover shows today's
 * count, click opens Feed Focus in the sidebar. *
 * Portions of this file are adapted from work licensed under the MIT License:
 *
 * Copyright (c) 2026 Percy Pham
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
export default function FeedFocusStatusBar() {
  const { t } = useTranslation()
  const [enabled, setEnabled] = useState(false)
  const [onHome, setOnHome] = useState(isHomeFeed())
  const [blockedToday, setBlockedToday] = useState(0)
  const [visible, setVisible] = useState(false)
  const [hovered, setHovered] = useState(false)
  const lastCount = useRef<number | null>(null)

  useEffect(() => {
    const read = (s: { enabled: boolean; showStatusBar: boolean }) =>
      setEnabled(s.enabled && s.showStatusBar)
    void feedFocusStorage.getSettings().then(read)
    return feedFocusStorage.onSettingsChanged(read)
  }, [])

  useEffect(() => {
    const update = (count: number) => {
      // show the bar only when the count grows, not on first load
      if (lastCount.current !== null && count > lastCount.current)
        setVisible(true)
      lastCount.current = count
      setBlockedToday(count)
    }
    void feedFocusStorage.getTodayStats().then((s) => update(s.hidden))
    return feedFocusStorage.onHiddenChanged(update)
  }, [])

  // Facebook is a single-page app: follow route changes
  useEffect(() => {
    const id = window.setInterval(() => setOnHome(isHomeFeed()), 1000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    if (!visible || hovered) return
    const id = window.setTimeout(() => setVisible(false), AUTO_HIDE_MS)
    return () => clearTimeout(id)
  }, [visible, hovered, blockedToday])

  if (!enabled || !onHome || (!visible && !hovered)) return null

  return (
    <div
      role="status"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={() =>
        window.dispatchEvent(
          new CustomEvent(OPEN_SIDEBAR_EVENT, {
            detail: { path: APP_ROUTES.FACEBOOK.FEED_FOCUS }
          })
        )
      }
      className="bm-pointer-events-auto bm-fixed bm-bottom-5 bm-left-0 bm-right-0 bm-mx-auto bm-w-fit bm-cursor-pointer bm-p-2">
      {hovered ? (
        <div className="bm-flex bm-items-center bm-gap-3 bm-rounded-full bm-border bm-border-line bm-bg-surface bm-px-4 bm-py-2 bm-shadow-pop">
          <span className="bm-text-[20px] bm-leading-none">🎯</span>
          <div className="bm-flex bm-flex-col">
            <span className="bm-text-[10px] bm-font-medium bm-leading-tight bm-text-fg-muted">
              {t("feed_focus_status_blocked_today")}
            </span>
            <span className="bm-text-[16px] bm-font-bold bm-leading-tight bm-text-brand-ink">
              {blockedToday.toLocaleString()}
            </span>
          </div>
        </div>
      ) : (
        <div className="bm-relative bm-h-[3px] bm-w-[34px] bm-overflow-hidden bm-rounded-full bm-bg-brand bm-shadow-card">
          <div
            className={cn(
              "bm-absolute bm-inset-y-0 bm-w-1/2 bm-bg-white/70 bm-animate-[bm-ff-beam_1.2s_ease-in-out_infinite]"
            )}
          />
        </div>
      )}
    </div>
  )
}
