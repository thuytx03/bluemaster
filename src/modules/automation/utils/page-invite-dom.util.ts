/**
 * dom engine of the Page Inviter: drives Facebook's "Invite friends" dialog on
 * the open Page tab the way a person would. Runs from the sidebar, which lives
 * in the same document (inside its own shadow root, so these queries never
 * see Bluemaster's UI).
 *
 * Locators use roles and several label languages instead of one fixed
 * Vietnamese aria-label, so a renamed button in one locale does not break it.
 */
import { normalizeForSearch } from "src/configs/tools.config"
import { delay, randomInt } from "src/utils/common.util"

/** The "…" button of the Page header that opens the menu holding "Invite friends" */
const OPTIONS_LABELS = [
  "xem lựa chọn",
  "xem thêm tùy chọn",
  "xem thêm lựa chọn",
  "tùy chọn khác",
  "see options",
  "see more options",
  "more options",
  "profile settings see more options"
]
const INVITE_MENU_TEXTS = ["mời bạn bè", "invite friends", "invite"]
const SEND_LABELS = ["gửi lời mời", "send invitations", "send invites", "send invite", "gửi"]
/** Dialog banners that mean the account cannot invite right now */
const BLOCK_TEXTS = [
  "tạm thời bị chặn",
  "bạn tạm thời",
  "đạt giới hạn",
  "thử lại sau",
  "temporarily blocked",
  "you can't use this feature",
  "try again later",
  "reached the limit",
  "invite limit"
]

const norm = (s: string | null | undefined) => normalizeForSearch((s ?? "").trim())
const labelOf = (el: Element) => norm(el.getAttribute("aria-label"))
const isDisabled = (el: Element) => el.getAttribute("aria-disabled") === "true"
const visible = (el: Element) => {
  const r = (el as HTMLElement).getBoundingClientRect?.()
  return !!r && r.width > 0 && r.height > 0
}

async function waitFor<T>(fn: () => T | null | undefined, timeout = 15000, interval = 250): Promise<T | null> {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const v = fn()
    if (v) return v
    await delay(interval)
  }
  return null
}

const OPTIONS_NORM = OPTIONS_LABELS.map(norm)
const INVITE_NORM = INVITE_MENU_TEXTS.map(norm)
const SEND_NORM = SEND_LABELS.map(norm)
const BLOCK_NORM = BLOCK_TEXTS.map(norm)

/** The open invite dialog: a dialog that lists friend checkboxes. */
export function findInviteDialog(): HTMLElement | null {
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]'))
  return dialogs.reverse().find((d) => d.querySelector('[role="checkbox"]')) ?? null
}

function findOptionsButton(): HTMLElement | null {
  const main = document.querySelector('[role="main"]') ?? document
  const buttons = Array.from(main.querySelectorAll<HTMLElement>('[role="button"][aria-label],div[aria-label][tabindex]'))
  return buttons.find((b) => visible(b) && OPTIONS_NORM.some((l) => labelOf(b).startsWith(l))) ?? null
}

function findInviteMenuItem(): HTMLElement | null {
  const items = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'))
  // exact phrase first ("Invite friends"), then a bare "Invite"
  for (const text of INVITE_NORM) {
    const hit = items.find((i) => norm(i.innerText).includes(text))
    if (hit) return hit
  }
  return null
}

function findSendButton(dialog: HTMLElement): HTMLElement | null {
  const buttons = Array.from(dialog.querySelectorAll<HTMLElement>('[role="button"]'))
  for (const label of SEND_NORM) {
    const hit = buttons.find(
      (b) => labelOf(b).startsWith(label) || norm(b.innerText) === label
    )
    if (hit) return hit
  }
  return null
}

/**
 * The scrollable box around the friend list. The dialog loads 10 friends at a
 * time while that box is scrolled ("Xem thêm" in the dialog is a filter tab,
 * not a load-more button).
 */
function listScroller(dialog: HTMLElement): HTMLElement | null {
  const boxes = dialog.querySelectorAll<HTMLElement>('[role="checkbox"]')
  for (let n = boxes[boxes.length - 1]?.parentElement; n && n !== dialog; n = n.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 4) return n
  }
  return null
}

/** A limit / block message inside one element (the invite dialog, or an alert it raised) */
function blockedText(scope: HTMLElement | null): string | null {
  if (!scope) return null
  const text = norm(scope.innerText)
  return BLOCK_NORM.some((b) => text.includes(b)) ? scope.innerText.split("\n").slice(0, 3).join(" ") : null
}

const dialogBlocked = (dialog: HTMLElement) => blockedText(dialog)

/** An alert Facebook raised right after our send (checked only then, so unrelated page alerts are ignored) */
const alertAfterSend = () =>
  Array.from(document.querySelectorAll<HTMLElement>('[role="alertdialog"]'))
    .map(blockedText)
    .find(Boolean) ?? null

/** Name shown next to a friend checkbox */
function checkboxName(cb: HTMLElement): string {
  const own = cb.getAttribute("aria-label")
  if (own) return own.trim()
  const row = cb.closest('[role="listitem"],[data-visualcompletion],[role="row"]') ?? cb.parentElement
  return (row as HTMLElement | null)?.innerText.split("\n").map((s) => s.trim()).find(Boolean) ?? ""
}

export type DomStepResult =
  | { kind: "sent"; names: string[] }
  | { kind: "exhausted" }
  | { kind: "blocked"; msg: string }
  /** `names`: friends ticked before Send when the send could not be confirmed */
  | { kind: "error"; msg: string; names?: string[] }

/** Opens the invite dialog (… → Invite friends) unless it is already open. */
export async function openInviteDialog(isAborted: () => boolean): Promise<HTMLElement | null> {
  const open = findInviteDialog()
  if (open) return open

  const optionsBtn = await waitFor(findOptionsButton, 15000)
  if (!optionsBtn || isAborted()) return null
  optionsBtn.click()

  const menuItem = await waitFor(findInviteMenuItem, 8000)
  if (!menuItem || isAborted()) {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
    return null
  }
  menuItem.click()
  return waitFor(findInviteDialog, 20000)
}

/**
 * One send: ticks up to `batchSize` friends that `allow(name)` accepts (scrolls
 * the list to load more), then presses Send and waits for the dialog to react.
 */
export async function inviteBatchDom(opts: {
  batchSize: number
  allow: (name: string) => boolean
  isAborted: () => boolean
  onStatus?: (msg: string) => void
}): Promise<DomStepResult> {
  // Facebook freezes its UI in a hidden tab: the dialog would neither load more
  // friends nor confirm a send, so nothing is clicked until the tab is visible
  if (document.hidden) return { kind: "error", msg: "tab_hidden" }
  const dialog = await openInviteDialog(opts.isAborted)
  if (opts.isAborted()) return { kind: "error", msg: "aborted" }
  if (!dialog) return { kind: "error", msg: "invite_dialog_not_found" }
  const blockedBefore = dialogBlocked(dialog)
  if (blockedBefore) return { kind: "blocked", msg: blockedBefore }

  const picked: string[] = []
  const skipped = new Set<Element>()
  let emptyScrolls = 0
  /** the list stopped growing while the tab was hidden: Facebook only loads more friends in a visible tab */
  let stalledHidden = false

  while (picked.length < opts.batchSize && !opts.isAborted()) {
    const boxes = Array.from(
      dialog.querySelectorAll<HTMLElement>('[role="checkbox"][aria-checked="false"]')
    ).filter((b) => !isDisabled(b) && !skipped.has(b))

    if (!boxes.length) {
      // load the next friends: scroll the list box; stop when it stops growing
      const before = dialog.querySelectorAll('[role="checkbox"]').length
      const scroller = listScroller(dialog)
      if (scroller) scroller.scrollTop = scroller.scrollHeight
      await delay(1500)
      const grew = dialog.querySelectorAll('[role="checkbox"]').length > before
      if (!grew && ++emptyScrolls >= 3) {
        stalledHidden = document.hidden
        break
      }
      if (grew) emptyScrolls = 0
      continue
    }
    emptyScrolls = 0

    for (const box of boxes) {
      if (picked.length >= opts.batchSize || opts.isAborted()) break
      const name = checkboxName(box)
      if (!opts.allow(name)) {
        skipped.add(box)
        continue
      }
      box.scrollIntoView({ block: "nearest" })
      box.click()
      await delay(randomInt(300, 1100))
      // count only ticks Facebook accepted; never retry the same box
      if (box.getAttribute("aria-checked") !== "true") {
        skipped.add(box)
        continue
      }
      skipped.add(box)
      picked.push(name)
      opts.onStatus?.(name)
    }
  }

  if (opts.isAborted()) return { kind: "error", msg: "aborted" }
  if (!picked.length) {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
    // "nobody left" would be wrong: the rest of the list never loaded
    return stalledHidden ? { kind: "error", msg: "tab_hidden" } : { kind: "exhausted" }
  }

  const send = await waitFor(() => {
    const b = findSendButton(dialog)
    return b && !isDisabled(b) ? b : null
  }, 8000)
  if (!send) return { kind: "error", msg: "send_button_not_found" }
  send.click()

  // Success = the dialog closes or its ticks are cleared; a banner = blocked
  const outcome = await waitFor<"closed" | "cleared" | { blocked: string }>(() => {
    const d = findInviteDialog()
    if (!d) return "closed"
    const blocked = dialogBlocked(d)
    if (blocked) return { blocked }
    return d.querySelector('[role="checkbox"][aria-checked="true"]') ? null : "cleared"
  }, 12000, 400)

  if (outcome && typeof outcome === "object") return { kind: "blocked", msg: outcome.blocked }
  if (!outcome) return { kind: "error", msg: "send_not_confirmed", names: picked }
  // the dialog may close because Facebook refused the send: look for its alert
  await delay(800)
  const refused = alertAfterSend()
  if (refused) return { kind: "blocked", msg: refused }
  return { kind: "sent", names: picked }
}
