/**
 * Feed Focus (isolated world): keeps only posts and stories from the friends,
 * groups and pages ticked in the Feed Focus tool and hides everything else on
 * the home feed (ads, reels, suggestions, strangers). Does nothing while it is
 * switched off or the tab is hidden, and reacts live to settings changes. *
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
import feedFocusStorage from "src/modules/feed-focus/services/feed-focus-storage.service"
import type {
  FeedFocusSettings,
  FeedPostSource
} from "src/modules/feed-focus/types/feed-focus.types"
import {
  findFeedPosts,
  findHeaderLinks,
  findStoryCards,
  isCreateStoryCard,
  isMemoryPost,
  storyCardNames
} from "src/modules/feed-focus/utils/feed-dom.util"
import {
  AllowIndex,
  buildAllowIndex,
  parseFbLink,
  shouldShowPost,
  shouldShowStory
} from "src/modules/feed-focus/utils/feed-filter.util"

const ATTR = "data-bm-ff"
const STYLE_ID = "bm-feed-focus-style"
/** A post with no readable header after this long is a reels / suggestions block, not a person's post */
const UNDECIDED_GRACE_MS = 1500
/** A feed child still without author or text after this long is given up on (shown) */
const UNDECIDED_MAX_AGE_MS = 10_000
const FLUSH_MS = 5000
const SPONSORED_LABELS = new Set(["sponsored", "được tài trợ"])

const isHomeFeed = () =>
  location.pathname === "/" || location.pathname === "/home.php"
const myUid = () => document.cookie.match(/(?:^|;\s*)c_user=(\d+)/)?.[1] ?? null

/** Hiding only the post's first child (not the post itself) keeps Facebook's infinite scroll stable. */
const CSS = `
[${ATTR}="hide"] > :first-child { display: none !important; }
[${ATTR}="hide-story"] { width: 0 !important; overflow: hidden !important; }
`

function readSource(post: Element, links: HTMLAnchorElement[]): FeedPostSource {
  const source: FeedPostSource = { actors: [], sponsored: false }
  for (const a of links) {
    const link = parseFbLink(a.href)
    const name = a.textContent?.trim() || undefined
    if (link.kind === "group" && !source.group)
      source.group = { id: link.id, slug: link.slug, name }
    else if (link.kind === "profile")
      source.actors.push({ id: link.id, slug: link.slug, name })
  }
  source.sponsored =
    !!post.querySelector('a[href*="/ads/about"]') ||
    Array.from(post.querySelectorAll("[aria-label]"))
      .slice(0, 40)
      .some((el) =>
        SPONSORED_LABELS.has(el.getAttribute("aria-label")?.toLowerCase() ?? "")
      )
  return source
}

export function activate(): () => void {
  let settings: FeedFocusSettings | null = null
  let index: AllowIndex | null = null
  let pendingHidden = 0
  const firstSeen = new WeakMap<Element, number>()
  /** Posts / stories already counted: re-filtering after a settings change must not count them again */
  const counted = new WeakSet<Element>()
  let scheduled = 0
  let flushTimer = 0

  const active = () => !!settings?.enabled && isHomeFeed() && !document.hidden

  const ensureStyle = () => {
    if (document.getElementById(STYLE_ID)) return
    const style = document.createElement("style")
    style.id = STYLE_ID
    style.textContent = CSS
    ;(document.head || document.documentElement).appendChild(style)
  }

  const flush = () => {
    flushTimer = 0
    const n = pendingHidden
    pendingHidden = 0
    if (n > 0) void feedFocusStorage.addHidden(n)
  }

  const mark = (el: Element, value: "show" | "hide" | "hide-story") => {
    if (el.getAttribute(ATTR) === value) return
    el.setAttribute(ATTR, value)
    if (value !== "show" && !counted.has(el)) {
      counted.add(el)
      pendingHidden++
      if (!flushTimer) flushTimer = window.setTimeout(flush, FLUSH_MS)
    }
  }

  const processFeed = () => {
    if (!index) return
    const now = Date.now()
    for (const post of findFeedPosts()) {
      if (post.hasAttribute(ATTR)) continue
      if (isMemoryPost(post)) {
        mark(post, "show")
        continue
      }
      const links = findHeaderLinks(post)
      if (links) {
        mark(
          post,
          shouldShowPost(readSource(post, links), index) ? "show" : "hide"
        )
        continue
      }
      // still rendering, or a block without an author (reels tray, "people you may know"…)
      if (!firstSeen.has(post)) firstSeen.set(post, now)
      const age = now - (firstSeen.get(post) ?? now)
      const loaded = (post.textContent?.length ?? 0) > 40
      if (loaded && age > UNDECIDED_GRACE_MS) mark(post, "hide")
      // near-empty blocks (spacers, placeholders) that never fill in: leave them visible and stop polling
      else if (!loaded && age > UNDECIDED_MAX_AGE_MS) mark(post, "show")
      else schedule(UNDECIDED_GRACE_MS)
    }
  }

  const processStories = () => {
    if (!index || !settings?.filterStories) return
    for (const card of findStoryCards()) {
      if (card.hasAttribute(ATTR)) continue
      if (isCreateStoryCard(card)) {
        card.setAttribute(ATTR, "show")
        continue
      }
      const id = card
        .querySelector<HTMLAnchorElement>('a[href*="/stories/"]')
        ?.href.match(/\/stories\/(\d{5,})/)?.[1]
      const names = storyCardNames(card)
      if (!id && !names.length) continue // not rendered yet
      mark(card, shouldShowStory({ id, names }, index) ? "show" : "hide-story")
    }
  }

  const run = () => {
    scheduled = 0
    if (active()) {
      ensureStyle()
      processFeed()
      processStories()
    }
  }

  function schedule(delay = 150) {
    if (!scheduled) scheduled = window.setTimeout(run, delay)
  }

  /** Forget every decision so the page is re-filtered with new settings, or restored when switched off. */
  const reset = () => {
    for (const el of Array.from(document.querySelectorAll(`[${ATTR}]`)))
      el.removeAttribute(ATTR)
  }

  const apply = (next: FeedFocusSettings) => {
    settings = next
    index = buildAllowIndex(next, myUid())
    reset()
    schedule(0)
  }

  // SPA navigation, infinite scroll and lazy rendering all show up as DOM mutations
  const observer = new MutationObserver(() => schedule())
  observer.observe(document, { childList: true, subtree: true })
  const onVisibility = () => schedule(0)
  document.addEventListener("visibilitychange", onVisibility)
  const stopWatching = feedFocusStorage.onSettingsChanged(apply)
  void feedFocusStorage.getSettings().then(apply)

  return () => {
    observer.disconnect()
    document.removeEventListener("visibilitychange", onVisibility)
    stopWatching()
    if (scheduled) clearTimeout(scheduled)
    flush()
    reset()
    document.getElementById(STYLE_ID)?.remove()
  }
}
