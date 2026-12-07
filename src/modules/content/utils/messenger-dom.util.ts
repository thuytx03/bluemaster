/**
 * Drives the chat list of facebook.com/messages for the Message Cleaner: find
 * a chat's row, open its "More options" menu, pick Archive / Delete chat,
 * confirm, and check that the row is gone. Runs from the sidebar (same
 * document, its own shadow root), like the Page Inviter's on-page engine.
 * Labels are matched in several languages, accent-insensitive.
 */
import { normalizeForSearch } from "src/configs/tools.config"
import type { CleanerAction, CleanerThread } from "src/modules/content/types/message-cleaner.types"
import { delay } from "src/utils/common.util"

const norm = (s: string | null | undefined) => normalizeForSearch((s ?? "").trim())

const MENU_LABELS: Record<CleanerAction, string[]> = {
  archive: ["luu tru doan chat", "archive chat", "luu tru"],
  delete: ["xoa doan chat", "delete chat"]
}
/** Confirm button of the "Delete chat?" dialog */
const CONFIRM_DELETE = ["xoa doan chat", "delete chat", "xoa", "delete"]
const CANCEL = new Set(["huy", "cancel", "dong", "close"])

/** `/messages/t/<id>`, `/messages/e2ee/t/<id>`, and community chats `/messages/c/<community>/t/<id>` */
const THREAD_HREF = /\/messages\/(?:e2ee\/|c\/\d+\/)?t\/(\d+)/

/** The page is facebook.com/messages (the only place the chat list exists) */
export const isMessagesPage = () => location.pathname.startsWith("/messages")

export const threadIdFromHref = (href: string | null) => href?.match(THREAD_HREF)?.[1] ?? null

/** Rendered and inside the viewport (Messenger slides the list it hides off-screen to the left) */
const isShown = (el: HTMLElement) => {
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth && getComputedStyle(el).visibility !== "hidden"
}

const ARCHIVED_TITLES = new Set(["doan chat da luu tru", "archived chats"])

/**
 * The "Archived chats" list is the one on screen. Messenger keeps the main list
 * mounted and slides it off-screen, so the visible title tells which one is shown.
 */
export const viewingArchived = () =>
  Array.from(document.querySelectorAll<HTMLElement>('h1, h2, [role="heading"]')).some(
    (h) => ARCHIVED_TITLES.has(norm(h.innerText)) && isShown(h)
  )

/**
 * The chat list on screen. Messenger keeps the main list mounted when another
 * list (e.g. "Archived chats") is shown over it, so the last visible grid with
 * thread links is the one the user sees.
 */
function chatGrid(): HTMLElement | null {
  const grids = Array.from(document.querySelectorAll<HTMLElement>('[role="grid"]')).filter((g) =>
    g.querySelector('a[href*="/t/"]')
  )
  return grids.findLast(isShown) ?? grids.at(-1) ?? null
}

const isScrollBox = (n: HTMLElement) =>
  /(auto|scroll)/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 4

/**
 * The scrollable box of the chat list (it loads more chats when scrolled).
 * Facebook puts it inside the list's panel, below the grid's own wrappers;
 * outer boxes are checked as a fallback.
 */
function chatScroller(grid: HTMLElement): HTMLElement | null {
  const panel = (grid.closest('[role="tabpanel"]') as HTMLElement | null) ?? grid.parentElement ?? grid
  const inner = Array.from(panel.querySelectorAll<HTMLElement>("*")).find(
    (n) => n.clientHeight > 100 && isScrollBox(n) && n.querySelector('a[href*="/t/"]')
  )
  if (inner) return inner
  for (let n: HTMLElement | null = grid; n; n = n.parentElement) if (isScrollBox(n)) return n
  return null
}

/**
 * Facebook's "enter your PIN to restore your chats" dialog (end-to-end
 * encrypted chat history). While it is open the chat list stops loading older
 * chats; only the user can enter the PIN.
 */
export const pinDialogOpen = () =>
  Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).some((d) => {
    const text = norm(d.innerText)
    return /\bpin\b/.test(text) && /(khoi phuc|restore|nhap|enter)/.test(text)
  })

const threadLinks = (root: ParentNode) =>
  Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href*="/t/"]')).filter((a) =>
    THREAD_HREF.test(a.getAttribute("href") ?? "")
  )

const rowOf = (a: HTMLElement) => (a.closest('[role="row"]') as HTMLElement | null) ?? a.parentElement

function linkFor(grid: ParentNode, threadId: string): HTMLAnchorElement | null {
  return threadLinks(grid).find((a) => threadIdFromHref(a.getAttribute("href")) === threadId) ?? null
}

/** Scrolls the list one screen; true when new rows appeared */
async function scrollOnce(grid: HTMLElement): Promise<boolean> {
  const scroller = chatScroller(grid)
  if (!scroller) return false
  const before = threadLinks(grid).length
  const lastHref = threadLinks(grid).at(-1)?.getAttribute("href")
  scroller.scrollTop = scroller.scrollTop + scroller.clientHeight
  await delay(1200)
  const after = threadLinks(grid)
  return after.length !== before || after.at(-1)?.getAttribute("href") !== lastHref
}

function scrollToTop(grid: HTMLElement) {
  const scroller = chatScroller(grid)
  if (scroller) scroller.scrollTop = 0
}

/**
 * Reads every chat of the list by scrolling it to the end: id, name, last
 * message preview, and whether it is end-to-end encrypted (those are missing
 * from the API listing). Needs a visible tab.
 */
export async function scanChatList(opts: {
  isAborted: () => boolean
  onProgress?: (count: number) => void
  maxScrolls?: number
}): Promise<CleanerThread[] | null> {
  const grid = chatGrid()
  if (!grid) return null
  const archived = viewingArchived()
  scrollToTop(grid)
  await delay(800)
  const found = new Map<string, CleanerThread>()
  const collect = () => {
    for (const a of threadLinks(grid)) {
      const href = a.getAttribute("href") ?? ""
      const id = threadIdFromHref(href)
      if (!id || found.has(id)) continue
      // text spans: name, then the preview pieces (the "Active now" badge is not one of them)
      const texts = Array.from(a.querySelectorAll<HTMLElement>('span[dir="auto"]'))
        .map((s) => s.innerText.replace(/\s+/g, " ").trim())
        .filter((x) => x && x !== "·")
      found.set(id, {
        id,
        name: texts[0] ?? id,
        messagesCount: 0,
        // the list does not tell a 1:1 chat from a group: the type filters leave these out
        threadType: "ONE_TO_ONE",
        typeUnknown: true,
        image: a.querySelector("img")?.getAttribute("src") ?? null,
        participants: [],
        snippet: texts.slice(1).join(" · "),
        e2ee: href.includes("/e2ee/"),
        archived
      })
    }
    opts.onProgress?.(found.size)
  }
  collect()
  let stalls = 0
  for (let i = 0; i < (opts.maxScrolls ?? 400) && !opts.isAborted(); i++) {
    const grew = await scrollOnce(grid)
    collect()
    if (grew) stalls = 0
    else if (++stalls >= 3) break
  }
  scrollToTop(grid)
  return Array.from(found.values())
}

/** Finds the row of a chat, scrolling down (then once from the top) until it shows up */
async function findRow(threadId: string, isAborted: () => boolean): Promise<HTMLElement | null> {
  const grid = chatGrid()
  if (!grid) return null
  for (let pass = 0; pass < 2 && !isAborted(); pass++) {
    if (pass === 1) {
      scrollToTop(grid)
      await delay(800)
    }
    let stalls = 0
    for (let i = 0; i < 400 && !isAborted(); i++) {
      const link = linkFor(grid, threadId)
      if (link) return rowOf(link)
      if (await scrollOnce(grid)) stalls = 0
      else if (++stalls >= 3) break
    }
  }
  return null
}

async function waitFor<T>(fn: () => T | null | undefined, timeout: number, interval = 250): Promise<T | null> {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const v = fn()
    if (v) return v
    await delay(interval)
  }
  return null
}

const visibleMenuItems = () => Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'))

function menuItemFor(action: CleanerAction): HTMLElement | null {
  const items = visibleMenuItems()
  for (const label of MENU_LABELS[action]) {
    const hit = items.find((i) => norm(i.innerText.split("\n")[0]) === label)
    if (hit) return hit
  }
  return null
}

/** The confirm button of the delete dialog (never a Cancel / Close button) */
function confirmButton(): HTMLElement | null {
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"]'))
  for (const d of dialogs.reverse()) {
    const buttons = Array.from(d.querySelectorAll<HTMLElement>('[role="button"], button')).filter((b) => {
      const text = norm(b.innerText || b.getAttribute("aria-label"))
      return text && !CANCEL.has(text) && b.getAttribute("aria-disabled") !== "true"
    })
    for (const label of CONFIRM_DELETE) {
      const hit = buttons.find((b) => norm(b.innerText || b.getAttribute("aria-label")) === label)
      if (hit) return hit
    }
  }
  return null
}

const closeMenus = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))

export type ChatActionResult =
  | { kind: "done" }
  | { kind: "not_found" }
  | { kind: "tab_hidden" }
  /** Facebook asks for the encrypted-chats PIN: older chats will not load until the user enters it */
  | { kind: "pin_required" }
  | { kind: "error"; msg: string }

/**
 * Archives or deletes one chat through its row menu. Success only when the
 * chat's row has left the list afterwards.
 */
export async function actOnChat(threadId: string, action: CleanerAction, isAborted: () => boolean): Promise<ChatActionResult> {
  // Facebook freezes its UI in a hidden tab: nothing would react
  if (document.hidden) return { kind: "tab_hidden" }
  if (!isMessagesPage()) return { kind: "error", msg: "not_messages_page" }

  const row = await findRow(threadId, isAborted)
  if (isAborted()) return { kind: "error", msg: "aborted" }
  if (!row) return pinDialogOpen() ? { kind: "pin_required" } : { kind: "not_found" }

  row.scrollIntoView({ block: "center" })
  row.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }))
  const menuButton = row.querySelector<HTMLElement>('[aria-haspopup="menu"]')
  if (!menuButton) return { kind: "error", msg: "menu_button_not_found" }
  menuButton.click()

  const item = await waitFor(() => menuItemFor(action), 5000)
  if (!item) {
    closeMenus()
    return { kind: "error", msg: "menu_item_not_found" }
  }
  if (isAborted()) {
    closeMenus()
    return { kind: "error", msg: "aborted" }
  }
  item.click()

  if (action === "delete") {
    const confirm = await waitFor(confirmButton, 6000)
    if (!confirm) {
      closeMenus()
      return { kind: "error", msg: "confirm_not_found" }
    }
    confirm.click()
  }

  const grid = chatGrid()
  const gone = await waitFor(() => (grid && !linkFor(grid, threadId) ? true : null), 12000, 400)
  return gone ? { kind: "done" } : { kind: "error", msg: "not_confirmed" }
}
