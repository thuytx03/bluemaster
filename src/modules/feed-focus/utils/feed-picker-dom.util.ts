/**
 * Finding friend / following / group cards on Facebook's own list pages, for
 * picking entries by hand. Adapted from FriendFocus `friendlist_service.ts`,
 * `followinglist_service.ts` and `grouplist_service.ts`
 * (https://github.com/PercyPham/FriendFocus), Copyright (c) 2026 Percy Pham,
 * MIT License — see THIRD_PARTY_NOTICES.md.
 */
import type {
  FeedFocusEntry,
  FeedFocusListKey
} from "src/modules/feed-focus/types/feed-focus.types"

/** Query parameter that turns a Facebook list page into a Feed Focus picker */
export const PICK_PARAM = "bm_ff_pick"
const PICK_SESSION_KEY = "bm_ff_pick"

/** Facebook pages that list each kind of entry */
export const PICK_PAGE_URL: Record<FeedFocusListKey, string> = {
  friends: "https://www.facebook.com/me/friends",
  pages: "https://www.facebook.com/me/following",
  groups: "https://www.facebook.com/groups/joins/"
}

export const pickerUrl = (list: FeedFocusListKey) =>
  `${PICK_PAGE_URL[list]}?${PICK_PARAM}=${list}`

const isList = (v: unknown): v is FeedFocusListKey =>
  v === "friends" || v === "pages" || v === "groups"

/**
 * Picker mode of this tab. Facebook redirects `/me/friends` to `/<you>/friends`,
 * so the mode read from the URL is kept in sessionStorage for the redirect.
 */
export function readPickMode(): FeedFocusListKey | null {
  const fromUrl = new URL(location.href).searchParams.get(PICK_PARAM)
  try {
    if (isList(fromUrl)) sessionStorage.setItem(PICK_SESSION_KEY, fromUrl)
    const saved = sessionStorage.getItem(PICK_SESSION_KEY)
    return isList(saved) ? saved : null
  } catch {
    return isList(fromUrl) ? fromUrl : null
  }
}

export function clearPickMode() {
  try {
    sessionStorage.removeItem(PICK_SESSION_KEY)
  } catch {
    /* ignore */
  }
}

/** Stable key used to match a card with a stored entry: numeric id, else `slug:<vanity>`. */
export const entryKey = (e: Pick<FeedFocusEntry, "id" | "slug">) =>
  /^\d+$/.test(e.id) || !e.slug ? e.id : `slug:${e.slug.toLowerCase()}`

export interface PickCard {
  key: string
  entry: Omit<FeedFocusEntry, "allowed">
  anchor: HTMLAnchorElement
  container: HTMLElement
}

/** Profile link with exactly one path segment (`/<vanity>` or `/profile.php?id=`) and a plain-text name span. */
function profileCard(a: HTMLAnchorElement): PickCard | null {
  let url: URL
  try {
    url = new URL(a.href)
  } catch {
    return null
  }
  const parts = url.pathname.split("/").filter(Boolean)
  if (parts.length !== 1) return null
  const span = a.querySelector("span")
  const name =
    span && span.childElementCount === 0 ? span.textContent?.trim() : ""
  if (!name) return null
  const id = parts[0] === "profile.php" ? url.searchParams.get("id") : null
  if (parts[0] === "profile.php" && !id) return null
  const entry = id
    ? { id, name }
    : {
        id: `slug:${parts[0].toLowerCase()}`,
        slug: parts[0].toLowerCase(),
        name
      }
  const container = (a.closest('div[role="article"]') ??
    a.closest('div[role="listitem"]') ??
    a.parentElement) as HTMLElement | null
  return container
    ? { key: entryKey(entry), entry, anchor: a, container }
    : null
}

function groupCard(a: HTMLAnchorElement): PickCard | null {
  const match = a.getAttribute("href")?.match(/\/groups\/([^/?#]+)/)
  const name = a.textContent?.trim()
  if (
    !match ||
    !name ||
    match[1] === "joins" ||
    match[1] === "feed" ||
    match[1] === "discover"
  )
    return null
  const key = match[1]
  const entry = /^\d+$/.test(key)
    ? { id: key, name }
    : { id: `slug:${key.toLowerCase()}`, slug: key.toLowerCase(), name }
  const container = a.closest('div[role="listitem"]') as HTMLElement | null
  return container
    ? { key: entryKey(entry), entry, anchor: a, container }
    : null
}

/** Cards currently rendered on the page (one per entry). */
export function findPickCards(list: FeedFocusListKey): PickCard[] {
  const anchors =
    list === "groups"
      ? document.querySelectorAll<HTMLAnchorElement>(
          'div[role="listitem"] a[href*="/groups/"]'
        )
      : document.querySelectorAll<HTMLAnchorElement>(
          'a[href^="https://www.facebook.com"]'
        )
  const seen = new Set<string>()
  const cards: PickCard[] = []
  for (const a of Array.from(anchors)) {
    const card = list === "groups" ? groupCard(a) : profileCard(a)
    if (!card || seen.has(card.key)) continue
    seen.add(card.key)
    cards.push(card)
  }
  return cards
}
