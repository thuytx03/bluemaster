export type FeedFocusListKey = "friends" | "groups" | "pages"

/** A friend, group or followed page / person that can appear in the focused feed. */
export interface FeedFocusEntry {
  id: string
  name: string
  /** Vanity part of the profile / group URL (`facebook.com/<slug>`), when known */
  slug?: string
  avatar?: string
  /** Unticked entries stay in the list but are filtered out of the feed */
  allowed: boolean
}

export interface FeedFocusSettings {
  enabled: boolean
  /** Only keep stories from allowed friends / pages */
  filterStories: boolean
  /** Always keep your own posts */
  showOwnPosts: boolean
  /** Groups / following can be switched off as sources; friends are always one */
  sources: { groups: boolean; pages: boolean }
  /** Floating "blocked today" bar on the home feed */
  showStatusBar: boolean
  friends: FeedFocusEntry[]
  groups: FeedFocusEntry[]
  pages: FeedFocusEntry[]
  /** ISO time of the last sync per list */
  syncedAt: Partial<Record<FeedFocusListKey, string>>
}

export interface FeedFocusStats {
  /** Local date, YYYY-MM-DD */
  date: string
  hidden: number
}

/** Posts hidden per local day, last 30 days: `{ "2026-12-06": 42 }` */
export type FeedFocusLog = Record<string, number>

/** Backup file written by the FriendFocus extension (`friendfocus-backup.json`, version 1). */
export interface FriendFocusBackup {
  version: 1
  isFriendFocus?: boolean
  isStatusIndicatorVisible?: boolean
  friendList: { slug: string; name: string }[]
  followingList: { slug: string; name: string }[]
  groupList: { slug: string; name: string }[]
  isFollowingsEnabled?: boolean
  isGroupsEnabled?: boolean
}

/** Who a feed post is from, as read from its header links. */
export interface FeedPostSource {
  /** Profile / page ids or vanity slugs found in the header */
  actors: { id?: string; slug?: string; name?: string }[]
  /** Group the post was published in, if any */
  group?: { id?: string; slug?: string; name?: string }
  sponsored: boolean
}
