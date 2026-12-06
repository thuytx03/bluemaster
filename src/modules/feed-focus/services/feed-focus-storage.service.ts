import { EStorageKey } from "src/constants/enum"
import type {
  FeedFocusEntry,
  FeedFocusLog,
  FeedFocusSettings,
  FeedFocusStats,
  FriendFocusBackup
} from "src/modules/feed-focus/types/feed-focus.types"
import { chromeUtils } from "src/utils/chrome.util"

export const DEFAULT_FEED_FOCUS: FeedFocusSettings = {
  enabled: false,
  filterStories: true,
  showOwnPosts: true,
  sources: { groups: true, pages: true },
  showStatusBar: true,
  friends: [],
  groups: [],
  pages: [],
  syncedAt: {}
}

/** Settings merged over the defaults, so older saves gain new options. */
export async function getSettings(): Promise<FeedFocusSettings> {
  const saved = await chromeUtils.getStorage<Partial<FeedFocusSettings>>(
    EStorageKey.FEED_FOCUS
  )
  return withDefaults(saved)
}

function withDefaults(
  saved?: Partial<FeedFocusSettings> | null
): FeedFocusSettings {
  return {
    ...DEFAULT_FEED_FOCUS,
    ...saved,
    sources: { ...DEFAULT_FEED_FOCUS.sources, ...saved?.sources },
    syncedAt: { ...saved?.syncedAt }
  }
}

let writeQueue: Promise<unknown> = Promise.resolve()

/** Read-modify-write under a queue so quick toggles never overwrite each other. */
export function updateSettings(
  change: (s: FeedFocusSettings) => FeedFocusSettings
): Promise<FeedFocusSettings> {
  const run = writeQueue.then(async () => {
    const next = change(await getSettings())
    await chromeUtils.setStorage(EStorageKey.FEED_FOCUS, next)
    return next
  })
  writeQueue = run.catch(() => undefined)
  return run
}

/** Calls `listener` whenever the settings change in any tab or in the sidebar. */
export function onSettingsChanged(
  listener: (s: FeedFocusSettings) => void
): () => void {
  const handler = (
    changes: Record<string, chrome.storage.StorageChange>,
    area: string
  ) => {
    if (area === "local" && changes[EStorageKey.FEED_FOCUS]) {
      listener({
        ...DEFAULT_FEED_FOCUS,
        ...changes[EStorageKey.FEED_FOCUS].newValue
      })
    }
  }
  chrome.storage.onChanged.addListener(handler)
  return () => chrome.storage.onChanged.removeListener(handler)
}

export const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

const LOG_DAYS = 30

/** Posts hidden per day (last 30 days). */
export async function getHiddenLog(): Promise<FeedFocusLog> {
  const log = await chromeUtils.getStorage<FeedFocusLog | FeedFocusStats>(
    EStorageKey.FEED_FOCUS_STATS
  )
  // earlier builds stored only today's { date, hidden }
  if (log && typeof (log as FeedFocusStats).date === "string") {
    const old = log as FeedFocusStats
    return { [old.date]: old.hidden }
  }
  return (log as FeedFocusLog) ?? {}
}

/** Posts hidden today (resets at local midnight). */
export async function getTodayStats(): Promise<FeedFocusStats> {
  const date = localDate()
  return { date, hidden: (await getHiddenLog())[date] ?? 0 }
}

let logQueue: Promise<unknown> = Promise.resolve()

/** Adds to today's count (queued, oldest days pruned); resolves to today's new total. */
export function addHidden(count: number): Promise<number> {
  const run = logQueue.then(async () => {
    const log = await getHiddenLog()
    const date = localDate()
    if (count > 0) {
      log[date] = (log[date] ?? 0) + count
      const keep = Object.keys(log).sort().slice(-LOG_DAYS)
      const pruned = Object.fromEntries(keep.map((k) => [k, log[k]]))
      await chromeUtils.setStorage(EStorageKey.FEED_FOCUS_STATS, pruned)
    }
    return log[date] ?? 0
  })
  logQueue = run.catch(() => undefined)
  return run
}

/** Calls `listener` with today's count whenever the log changes. */
export function onHiddenChanged(listener: (today: number) => void): () => void {
  const handler = (
    changes: Record<string, chrome.storage.StorageChange>,
    area: string
  ) => {
    if (area !== "local" || !changes[EStorageKey.FEED_FOCUS_STATS]) return
    const log = (changes[EStorageKey.FEED_FOCUS_STATS].newValue ??
      {}) as FeedFocusLog
    listener(log[localDate()] ?? 0)
  }
  chrome.storage.onChanged.addListener(handler)
  return () => chrome.storage.onChanged.removeListener(handler)
}

/** Lists + options as a portable JSON file (the on/off switch is not exported). */
export function toExportJson(s: FeedFocusSettings): string {
  const { enabled: _enabled, ...rest } = s
  return JSON.stringify(
    { app: "bluemaster-feed-focus", version: 1, ...rest },
    null,
    2
  )
}

/**
 * FriendFocus stores profiles by URL slug (`hong.ngoc`, `profile.php?id=123`)
 * and groups as `groups/<id or vanity>`; turn those into entries.
 */
function fromFriendFocusSlug(
  slug: string,
  name: string,
  kind: "profile" | "group"
): FeedFocusEntry | null {
  if (!slug) return null
  if (kind === "group") {
    const key = slug.replace(/^groups\//, "")
    return /^\d+$/.test(key)
      ? { id: key, name, allowed: true }
      : {
          id: `slug:${key.toLowerCase()}`,
          name,
          slug: key.toLowerCase(),
          allowed: true
        }
  }
  const numeric =
    slug.match(/^profile\.php\?id=(\d+)$/)?.[1] ??
    (/^\d+$/.test(slug) ? slug : undefined)
  return numeric
    ? { id: numeric, name, allowed: true }
    : {
        id: `slug:${slug.toLowerCase()}`,
        name,
        slug: slug.toLowerCase(),
        allowed: true
      }
}

const isFriendFocusBackup = (data: any): data is FriendFocusBackup =>
  data?.version === 1 &&
  Array.isArray(data.friendList) &&
  Array.isArray(data.followingList) &&
  Array.isArray(data.groupList)

/**
 * Parses a Feed Focus export, or a FriendFocus backup (`friendfocus-backup.json`)
 * so its users can move over; throws on anything else.
 */
export function fromExportJson(
  text: string
): Omit<FeedFocusSettings, "enabled"> {
  const data = JSON.parse(text)
  if (isFriendFocusBackup(data)) {
    const convert = (
      list: { slug: string; name: string }[],
      kind: "profile" | "group"
    ) =>
      list
        .map((e) =>
          fromFriendFocusSlug(
            String(e.slug ?? ""),
            String(e.name ?? e.slug),
            kind
          )
        )
        .filter((e): e is FeedFocusEntry => !!e)
    const now = new Date().toISOString()
    return {
      ...DEFAULT_FEED_FOCUS,
      showStatusBar: data.isStatusIndicatorVisible !== false,
      sources: {
        groups: data.isGroupsEnabled !== false,
        pages: data.isFollowingsEnabled !== false
      },
      friends: convert(data.friendList, "profile"),
      pages: convert(data.followingList, "profile"),
      groups: convert(data.groupList, "group"),
      syncedAt: { friends: now, pages: now, groups: now }
    }
  }
  if (data?.app !== "bluemaster-feed-focus")
    throw new Error("Not a Feed Focus or FriendFocus backup file")
  const list = (v: unknown) =>
    Array.isArray(v)
      ? v
          .filter((e) => e && typeof e.id === "string")
          .map((e) => ({
            id: e.id,
            name: String(e.name ?? e.id),
            slug: e.slug,
            avatar: e.avatar,
            allowed: e.allowed !== false
          }))
      : []
  return {
    filterStories: data.filterStories !== false,
    showOwnPosts: data.showOwnPosts !== false,
    sources: { ...DEFAULT_FEED_FOCUS.sources, ...data.sources },
    showStatusBar: data.showStatusBar !== false,
    friends: list(data.friends),
    groups: list(data.groups),
    pages: list(data.pages),
    syncedAt:
      typeof data.syncedAt === "object" && data.syncedAt ? data.syncedAt : {}
  }
}

const feedFocusStorageService = {
  getSettings,
  updateSettings,
  onSettingsChanged,
  getHiddenLog,
  getTodayStats,
  addHidden,
  onHiddenChanged,
  toExportJson,
  fromExportJson
}
export default feedFocusStorageService
