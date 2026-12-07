import { delay, fetchGraphQl, parseSafe } from "src/modules/facebook/services/fb-graphql.service"
import type {
  FetchThreadMessagesOptions,
  MessageThread,
  MessagesQueryResult,
  Participant,
  RawMessage,
  RawParticipant,
  RawThread,
  ThreadNameFallbacks,
  ThreadsQueryResult
} from "src/modules/content/types/download-messages.types"

const DATA_GRAPHQL = {
  THREADS: {
    name: "MessagesDownloaderThreadsQuery",
    docId: "1475048592613093",
    limit: 50
  },
  MESSAGES: {
    name: "MessagesDownloaderMessagesQuery",
    docId: "1526314457427586",
    pageSize: 500,
    /** Pause between pages to avoid spamming Facebook */
    pageDelayMs: 800
  }
}

/** Normalizes one raw Messenger thread (participants without the viewer, name/image/type fallbacks). */
export function formatThread(node: RawThread, uid: string, fallbacks: ThreadNameFallbacks): MessageThread {
  let rawParticipants: RawParticipant[] = node?.all_participants?.nodes ?? []
  if (node?.all_participants?.edges) {
    rawParticipants = node.all_participants.edges.map((e) => e.node)
  }

  const participants: Participant[] = rawParticipants
    .map((p) => {
      const actor = p?.messaging_actor ?? p
      const pic = actor?.profile_picture
      const profilePicUri = typeof pic === "object" ? pic?.uri : pic
      const avatarUrl = actor?.big_image_src?.uri ?? profilePicUri ?? ""
      return {
        id: actor?.id ?? "",
        name: actor?.name ?? fallbacks.participant,
        avatar: avatarUrl,
        type: actor?.__typename ?? ""
      }
    })
    .filter((p) => Boolean(p.id) && p.id !== uid)

  const threadId = node?.id ?? node?.thread_key?.thread_fbid ?? node?.thread_key?.other_user_id ?? ""

  let threadName: string | null = node?.name ?? null
  if (!threadName && node?.thread_type === "ONE_TO_ONE") {
    threadName = participants.map((p) => p.name).join(", ") || fallbacks.oneToOne
  } else if (!threadName) {
    threadName = fallbacks.group
  }

  const rawImg = node?.image
  let threadImage: string | null = typeof rawImg === "object" ? (rawImg?.uri ?? null) : (rawImg ?? null)
  if (!threadImage && node?.thread_type === "ONE_TO_ONE") {
    threadImage = participants[0]?.avatar ?? null
  }

  let threadType = node?.thread_type ?? "ONE_TO_ONE"
  const hasPageParticipant = participants.some((p) => p.type === "Page")
  if (threadType === "ONE_TO_ONE" && hasPageParticipant) {
    threadType = "PAGE"
  }

  return {
    id: threadId,
    name: threadName,
    messagesCount: node?.messages_count ?? node?.unread_count ?? 0,
    threadType,
    image: threadImage,
    participants,
    updatedAt: Number(node?.updated_time_precise) || undefined,
    unreadCount: node?.unread_count ?? 0,
    snippet: node?.last_message?.nodes?.[0]?.snippet ?? ""
  }
}

/** One page (50) of threads of a folder tag (INBOX, ARCHIVED …), newest first, updated before `before` (ms epoch; null = latest). */
async function fetchThreadsPage(uid: string, before: number | null, tag = "INBOX"): Promise<RawThread[]> {
  const response = await fetchGraphQl({
    fb_api_req_friendly_name: DATA_GRAPHQL.THREADS.name,
    fb_api_caller_class: "RelayModern",
    av: uid,
    doc_id: DATA_GRAPHQL.THREADS.docId,
    variables: {
      limit: DATA_GRAPHQL.THREADS.limit,
      before,
      tags: [tag],
      includeDeliveryReceipts: true,
      includeSeqID: false
    }
  })
  const parsed = parseSafe(response?.data?.body) as ThreadsQueryResult | null
  return (
    parsed?.data?.viewer?.message_threads?.nodes ??
    parsed?.data?.viewer?.message_threads?.edges?.map((e) => e.node) ??
    []
  )
}

/** Latest 50 INBOX threads of the viewer. */
export async function fetchMessageThreads(uid: string, fallbacks: ThreadNameFallbacks): Promise<MessageThread[]> {
  return (await fetchThreadsPage(uid, null)).map((node) => formatThread(node, uid, fallbacks))
}

/**
 * Every thread the API lists in a folder (INBOX by default, or ARCHIVED; end-to-end
 * encrypted chats are not among them), paging back by last-activity time, up to `maxThreads`.
 * With `onError`, a failing page ends the listing and the threads read so far are returned.
 */
export async function fetchAllMessageThreads(
  uid: string,
  fallbacks: ThreadNameFallbacks,
  {
    maxThreads = 2000,
    tag = "INBOX",
    onProgress,
    shouldStop,
    onError
  }: {
    maxThreads?: number
    tag?: "INBOX" | "ARCHIVED"
    onProgress?: (count: number) => void
    shouldStop?: () => boolean
    onError?: (error: unknown) => void
  } = {}
): Promise<MessageThread[]> {
  const all = new Map<string, MessageThread>()
  let before: number | null = null
  for (;;) {
    if (all.size >= maxThreads || shouldStop?.()) break
    let page: RawThread[]
    try {
      page = await fetchThreadsPage(uid, before, tag)
    } catch (error) {
      if (!onError) throw error
      onError(error)
      break
    }
    if (!page.length) break
    for (const node of page) {
      const thread = formatThread(node, uid, fallbacks)
      if (thread.id) all.set(thread.id, tag === "ARCHIVED" ? { ...thread, archived: true } : thread)
    }
    onProgress?.(all.size)
    const oldest = Number(page[page.length - 1]?.updated_time_precise)
    // a cursor that does not move back in time would refetch the same page forever
    if (!oldest || (before !== null && oldest >= before) || page.length < DATA_GRAPHQL.THREADS.limit) break
    before = oldest - 1
    await delay(DATA_GRAPHQL.MESSAGES.pageDelayMs)
  }
  return Array.from(all.values())
}

/** Why a paged read of a thread ended. Only "end" means every message was read. */
export type ThreadMessagesEndReason = "end" | "limit" | "stopped" | "error"

export interface ThreadMessagesResult {
  /** Messages oldest → newest, deduplicated by message id. */
  messages: RawMessage[]
  /** True only when Facebook reported no older page and no page failed. */
  complete: boolean
  reason: ThreadMessagesEndReason
}

const messageKey = (m: RawMessage) => m.message_id ?? m.id ?? ""

async function fetchMessagesPage(uid: string, threadId: string, count: number, before: number) {
  try {
    const response = await fetchGraphQl({
      fb_api_req_friendly_name: DATA_GRAPHQL.MESSAGES.name,
      fb_api_caller_class: "RelayModern",
      av: uid,
      doc_id: DATA_GRAPHQL.MESSAGES.docId,
      variables: {
        id: threadId,
        message_limit: count,
        load_messages: true,
        load_read_receipts: true,
        before
      }
    })
    const parsed = parseSafe(response?.data?.body) as MessagesQueryResult | null
    return parsed?.data?.message_thread?.messages ?? null
  } catch (e) {
    console.error("Failed to fetch a messages page:", e)
    return null
  }
}

/**
 * Pages backwards through a thread (newest first, 500 per request) until
 * `limit` messages are collected, Facebook reports no previous page, or
 * `shouldStop` returns true. A failing page is retried once; if it fails
 * again the read stops with `complete: false, reason: "error"`.
 */
export async function fetchThreadMessagesChecked(
  uid: string,
  { threadId, limit, onProgress, shouldStop }: FetchThreadMessagesOptions
): Promise<ThreadMessagesResult> {
  let allMessages: RawMessage[] = []
  const seen = new Set<string>()
  let beforeTimestamp: number = Date.now()
  let pagesRead = 0

  while (true) {
    if (allMessages.length >= limit) return { messages: allMessages, complete: false, reason: "limit" }
    if (shouldStop?.()) return { messages: allMessages, complete: false, reason: "stopped" }

    // +1 so an inclusive `before` cursor (boundary message returned again) still yields a new message.
    const count = Math.min(limit - allMessages.length + 1, DATA_GRAPHQL.MESSAGES.pageSize)
    // An empty page after Facebook said older messages exist is treated as a failure, like a broken response.
    const isBad = (c: Awaited<ReturnType<typeof fetchMessagesPage>>) =>
      !c || ((c.nodes ?? []).length === 0 && pagesRead > 0)

    let connection = await fetchMessagesPage(uid, threadId, count, beforeTimestamp)
    if (isBad(connection)) {
      await delay(DATA_GRAPHQL.MESSAGES.pageDelayMs * 2)
      if (shouldStop?.()) return { messages: allMessages, complete: false, reason: "stopped" }
      connection = await fetchMessagesPage(uid, threadId, count, beforeTimestamp)
    }
    if (!connection || isBad(connection)) return { messages: allMessages, complete: false, reason: "error" }

    const nodes: RawMessage[] = connection.nodes ?? []
    pagesRead++
    if (nodes.length === 0) return { messages: allMessages, complete: true, reason: "end" }

    // The `before` cursor may be inclusive, so the boundary message can come back twice.
    const fresh = nodes.filter((m) => {
      const key = messageKey(m)
      if (!key) return true
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    allMessages.unshift(...fresh)
    const trimmed = allMessages.length > limit
    if (trimmed) allMessages = allMessages.slice(-limit)
    onProgress?.(allMessages.length, limit)
    if (trimmed) return { messages: allMessages, complete: false, reason: "limit" }

    if (!connection.page_info?.has_previous_page) {
      return { messages: allMessages, complete: true, reason: "end" }
    }

    const nextBefore = parseInt(nodes[0]?.timestamp_precise ?? "0", 10)
    // Guard: a cursor that does not move back in time would refetch the same page forever.
    if (!nextBefore || nextBefore >= beforeTimestamp || fresh.length === 0) {
      return { messages: allMessages, complete: false, reason: "error" }
    }
    beforeTimestamp = nextBefore

    await delay(DATA_GRAPHQL.MESSAGES.pageDelayMs)
  }
}

/** Same read as `fetchThreadMessagesChecked`, returning only the messages (may be partial). */
export async function fetchThreadMessages(uid: string, options: FetchThreadMessagesOptions): Promise<RawMessage[]> {
  return (await fetchThreadMessagesChecked(uid, options)).messages
}

const downloadMessagesService = {
  formatThread,
  fetchMessageThreads,
  fetchAllMessageThreads,
  fetchThreadMessages,
  fetchThreadMessagesChecked
}

export default downloadMessagesService
