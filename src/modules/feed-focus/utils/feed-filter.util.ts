import type {
  FeedFocusSettings,
  FeedPostSource
} from "src/modules/feed-focus/types/feed-focus.types"
import { parseFbLink } from "src/modules/facebook/utils/fb-link.util"

export { parseFbLink } from "src/modules/facebook/utils/fb-link.util"
export type { ParsedFbLink } from "src/modules/facebook/utils/fb-link.util"

/** Vanity slug from a stored profile URL (`facebook.com/<slug>`), if it has one. */
export function slugFromUrl(url?: string): string | undefined {
  if (!url) return undefined
  const parsed = parseFbLink(url)
  return parsed.kind === "profile" ? parsed.slug : undefined
}

export const normalizeName = (name?: string) =>
  (name ?? "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase()

export interface AllowIndex {
  ids: Set<string>
  slugs: Set<string>
  names: Set<string>
  groupIds: Set<string>
  groupSlugs: Set<string>
  groupNames: Set<string>
}

/** Lookup sets built once per settings change from the ticked entries. */
export function buildAllowIndex(
  settings: FeedFocusSettings,
  myUid?: string | null
): AllowIndex {
  const index: AllowIndex = {
    ids: new Set(),
    slugs: new Set(),
    names: new Set(),
    groupIds: new Set(),
    groupSlugs: new Set(),
    groupNames: new Set()
  }
  for (const e of [
    ...settings.friends,
    ...(settings.sources.pages ? settings.pages : [])
  ]) {
    if (!e.allowed) continue
    index.ids.add(e.id)
    if (e.slug) index.slugs.add(e.slug.toLowerCase())
    if (e.name) index.names.add(normalizeName(e.name))
  }
  for (const g of settings.sources.groups ? settings.groups : []) {
    if (!g.allowed) continue
    index.groupIds.add(g.id)
    if (g.slug) index.groupSlugs.add(g.slug.toLowerCase())
    if (g.name) index.groupNames.add(normalizeName(g.name))
  }
  if (settings.showOwnPosts && myUid) index.ids.add(myUid)
  return index
}

const actorAllowed = (a: FeedPostSource["actors"][number], index: AllowIndex) =>
  (!!a.id && index.ids.has(a.id)) ||
  (!!a.slug && index.slugs.has(a.slug)) ||
  // names are a fallback for links that carry neither id nor vanity
  (!a.id && !a.slug && !!a.name && index.names.has(normalizeName(a.name)))

const groupAllowed = (
  g: NonNullable<FeedPostSource["group"]>,
  index: AllowIndex
) =>
  (!!g.id && index.groupIds.has(g.id)) ||
  (!!g.slug && index.groupSlugs.has(g.slug)) ||
  (!!g.name && index.groupNames.has(normalizeName(g.name)))

/**
 * Allowlist decision for one feed post: sponsored posts are always hidden; a
 * group post shows when its group is allowed (or its author is), any other
 * post shows only when one of its header actors is allowed.
 */
export function shouldShowPost(
  source: FeedPostSource,
  index: AllowIndex
): boolean {
  if (source.sponsored) return false
  if (source.group && groupAllowed(source.group, index)) return true
  return source.actors.some((a) => actorAllowed(a, index))
}

/** Story card: kept when its owner (id from the story URL, or one of the names on the card) is allowed. */
export function shouldShowStory(
  owner: { id?: string; names?: string[] },
  index: AllowIndex
): boolean {
  if (owner.id && index.ids.has(owner.id)) return true
  return (owner.names ?? []).some((n) => index.names.has(normalizeName(n)))
}
