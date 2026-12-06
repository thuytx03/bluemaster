import {
  fetchFollowings,
  getCollectionId
} from "src/modules/account/services/following.service"
import { fetchAllFriends } from "src/modules/account/services/friends.service"
import {
  getGroups,
  syncJoinedGroups
} from "src/modules/facebook/services/synced-groups.service"
import type { FeedFocusEntry } from "src/modules/feed-focus/types/feed-focus.types"
import { slugFromUrl } from "src/modules/feed-focus/utils/feed-filter.util"

/**
 * Builds the Feed Focus lists from data Bluemaster already knows how to read
 * (friends, joined groups, following). Nothing is sent anywhere but Facebook.
 */

type Entry = Omit<FeedFocusEntry, "allowed">

/**
 * Fresh list with each entry's previous tick kept (matched by id, or by vanity
 * slug for entries imported from a version-1 backup); first-time entries are ticked.
 */
export function mergeEntries(
  previous: FeedFocusEntry[],
  fresh: Entry[]
): FeedFocusEntry[] {
  const byId = new Map(previous.map((e) => [e.id, e.allowed]))
  const bySlug = new Map(
    previous
      .filter((e) => e.slug)
      .map((e) => [e.slug!.toLowerCase(), e.allowed])
  )
  const seen = new Set<string>()
  const out: FeedFocusEntry[] = []
  for (const e of fresh) {
    if (!e.id || seen.has(e.id)) continue
    seen.add(e.id)
    const allowed =
      byId.get(e.id) ??
      (e.slug ? bySlug.get(e.slug.toLowerCase()) : undefined) ??
      true
    out.push({ ...e, allowed })
  }
  return out
}

/** Every friend of the logged-in profile. Throws if Facebook stops answering mid-way. */
export async function fetchFriendEntries(
  uid: string,
  onProgress?: (count: number) => void
): Promise<Entry[]> {
  const { list, complete } = await fetchAllFriends(uid, null, [], (items) =>
    onProgress?.(items.length)
  )
  if (!complete)
    throw new Error(`Friend list stopped after ${list.length} friends`)
  return list.map((f) => ({
    id: f.id,
    name: f.name,
    slug: slugFromUrl(f.url),
    avatar: f.profilePic
  }))
}

/** Joined groups, re-synced from Facebook into the shared synced-groups store. */
export async function fetchGroupEntries(
  profile: { uid: string; name?: string; avatar?: string },
  onProgress?: (count: number) => void
): Promise<Entry[]> {
  await syncJoinedGroups(profile, onProgress)
  const { groups } = await getGroups(profile.uid)
  return groups.map((g) => ({
    id: g.groupId,
    name: g.groupName,
    avatar: g.avatarUrl
  }))
}

/** People and pages the profile follows. */
export async function fetchFollowingEntries(
  uid: string,
  onProgress?: (count: number) => void
): Promise<Entry[]> {
  const collectionId = await getCollectionId(uid, "following", "following")
  if (!collectionId) throw new Error("Following list not found")
  const { items, completed } = await fetchFollowings({
    collectionId,
    statusLabel: "",
    onPage: (list) => onProgress?.(list.length)
  })
  if (!completed)
    throw new Error(`Following list stopped after ${items.length} entries`)
  return items.map((f) => ({
    id: f.uid || f.id,
    name: f.name,
    avatar: f.avatar
  }))
}

const feedFocusSyncService = {
  mergeEntries,
  fetchFriendEntries,
  fetchGroupEntries,
  fetchFollowingEntries
}
export default feedFocusSyncService
