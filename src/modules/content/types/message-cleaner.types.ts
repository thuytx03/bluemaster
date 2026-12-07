import type { MessageThread } from "src/modules/content/types/download-messages.types"

/**
 * Message Cleaner: archive or delete whole Messenger conversations in bulk.
 * The work is done on facebook.com/messages by driving each chat's
 * "More options" menu (Archive chat / Delete chat), the way a person would.
 */

/** Archive is reversible (the chat moves to Archived); delete is not */
export type CleanerAction = "archive" | "delete"

export type CleanerThread = MessageThread & {
  /** Read from the Messenger page only: 1:1 or group is not known */
  typeUnknown?: boolean
}

export type ThreadAgeFilter = "any" | "30" | "90" | "180" | "365"

export interface CleanerFilters {
  type: "all" | "ONE_TO_ONE" | "PAGE" | "GROUP"
  /** Only chats with no activity for at least N days */
  olderThan: ThreadAgeFilter
  unread: "any" | "skip_unread" | "only_unread"
  query: string
}

export interface CleanerSafety {
  /** Seconds between two chats */
  delayMin: number
  delayMax: number
  /** Stop for the day after this many chats on this account (0 = no cap) */
  dailyCap: number
  /** Stop after this many failures in a row */
  maxConsecutiveFails: number
}

export interface CleanerConfig {
  action: CleanerAction
  /** Download each chat's messages (HTML) before archiving / deleting it */
  backup: boolean
  /** Chat ids that are never touched */
  protectedIds: string[]
  filters: CleanerFilters
  safety: CleanerSafety
}

export type CleanerRunState = "idle" | "running" | "paused" | "done"

export type CleanerStopReason = "completed" | "daily_cap" | "too_many_fails" | "stopped" | "need_messages_page"

export interface CleanerLog {
  ts: number
  threadId: string
  threadName: string
  action: CleanerAction
  ok: boolean
  /** Messages saved to a file before the action */
  backedUp: boolean
  msg: string
}

export interface CleanerProgress {
  done: number
  total: number
  ok: number
  failed: number
  /** Today's total on this account */
  today: number
}

/** A chat archived / deleted by the tool (kept for the history view) */
export interface CleanerHistoryEntry {
  ts: number
  threadId: string
  threadName: string
  action: CleanerAction
  backedUp: boolean
}

