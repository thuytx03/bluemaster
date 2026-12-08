/**
 * Acting as a Page means swapping the global `i_user` cookie for one request.
 * The swap is recorded in chrome.storage.session so that:
 * - requests made as the profile meanwhile wait until it is restored (the
 *   cookie applies to every request of the browser, not just the relay's), and
 * - a service worker killed mid-request restores the previous value when it
 *   starts again, instead of leaving the browser acting as the Page.
 */

const SWAP_KEY = "BM_I_USER_SWAP"
/** A swap older than this is stale (the relay itself gives up long before) */
const MAX_SWAP_MS = 120_000

export interface PageSwap {
  /** `i_user` value before the swap (null = no cookie) */
  old: string | null
  pageId: string
  at: number
}

const session = () => (typeof chrome !== "undefined" ? chrome.storage?.session : undefined)

export async function readPageSwap(): Promise<PageSwap | null> {
  try {
    const store = session()
    if (!store) return null
    const res = await store.get(SWAP_KEY)
    return (res?.[SWAP_KEY] as PageSwap | undefined) ?? null
  } catch {
    return null
  }
}

export async function markPageSwap(swap: PageSwap): Promise<void> {
  await session()?.set({ [SWAP_KEY]: swap })
}

export async function clearPageSwap(): Promise<void> {
  await session()?.remove(SWAP_KEY)
}

/** Waits (up to `timeoutMs`) while a Page swap is in progress, so a profile request is not sent as the Page. */
export async function waitForPageSwap(timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const swap = await readPageSwap()
    if (!swap || Date.now() - swap.at > MAX_SWAP_MS || Date.now() > deadline) return
    await new Promise((r) => setTimeout(r, 150))
  }
}
