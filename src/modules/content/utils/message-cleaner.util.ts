import dayjs from "dayjs"

import type { CleanerAction, CleanerFilters, CleanerThread } from "src/modules/content/types/message-cleaner.types"
import { filterThreads } from "src/modules/content/utils/download-messages.util"

const DAY = 24 * 60 * 60 * 1000

/**
 * One list from the API (dates, types, unread counts) and the Messenger page
 * (adds the end-to-end encrypted chats the API does not return). API data
 * wins for chats present in both; order: most recent activity first.
 */
export function mergeThreadLists(api: CleanerThread[], page: CleanerThread[]): CleanerThread[] {
  const byId = new Map(api.map((t) => [t.id, t]))
  for (const t of page) {
    const known = byId.get(t.id)
    if (known) byId.set(t.id, { ...known, e2ee: known.e2ee || t.e2ee })
    else byId.set(t.id, t)
  }
  return Array.from(byId.values()).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
}

/**
 * Chats matching the filters (type and text search reuse the downloader's
 * `filterThreads`). Chats without a known date (encrypted ones) are kept by
 * the age filter only when it is off, chats of unknown type (read from the
 * page) only when the type filter is off. Protected chats are never returned.
 */
export function filterCleanerThreads(
  threads: CleanerThread[],
  filters: CleanerFilters,
  protectedIds: string[]
): CleanerThread[] {
  const keep = new Set(protectedIds)
  const minAgeDays = filters.olderThan === "any" ? 0 : Number(filters.olderThan)
  const cutoff = Date.now() - minAgeDays * DAY
  // a number searches chat ids (several chats can share a display name like "Facebook user")
  const query = filters.query.trim()
  const byId = /^\d{5,}$/.test(query)
  const base = byId ? threads.filter((t) => t.id.includes(query)) : threads
  return filterThreads(base, byId ? "" : filters.query, filters.type).filter((t) => {
    if (keep.has(t.id)) return false
    if (filters.type !== "all" && t.typeUnknown) return false
    if (minAgeDays && (!t.updatedAt || t.updatedAt > cutoff)) return false
    if (filters.unread === "skip_unread" && (t.unreadCount ?? 0) > 0) return false
    if (filters.unread === "only_unread" && !(t.unreadCount ?? 0)) return false
    return true
  })
}

/**
 * Splits the ticked chats by what the run can reach: it works on the chat list
 * shown on facebook.com/messages, so a chat must be in that list (the main one
 * or "Archived chats"), and archiving skips chats already archived.
 */
export function splitByReach(
  threads: CleanerThread[],
  action: CleanerAction,
  viewingArchived: boolean
): { reachable: CleanerThread[]; otherList: CleanerThread[]; alreadyArchived: CleanerThread[] } {
  const reachable: CleanerThread[] = []
  const otherList: CleanerThread[] = []
  const alreadyArchived: CleanerThread[] = []
  for (const t of threads) {
    if (action === "archive" && t.archived) alreadyArchived.push(t)
    else if (!!t.archived === viewingArchived) reachable.push(t)
    else otherList.push(t)
  }
  return { reachable, otherList, alreadyArchived }
}

/** `DD/MM/YYYY` of a chat's last activity, or "" when unknown */
export const formatLastActivity = (ts?: number) => (ts ? dayjs(ts).format("DD/MM/YYYY") : "")

export { formatLogTime } from "src/utils/date-time.util"
