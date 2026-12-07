import { delay, randomInt } from "src/utils/common.util"

/**
 * Next cursor for a list walker, or null when the walk should stop: no next
 * page, a cursor already seen (Facebook looping), or a page that added nothing.
 * Adds the returned cursor to `seen`.
 */
export function nextPageCursor(
  pageInfo: { has_next_page?: boolean; end_cursor?: string | null } | undefined,
  seen: Set<string>,
  added: number
): string | null {
  const next = pageInfo?.has_next_page ? pageInfo.end_cursor : null
  if (!next || seen.has(next) || added === 0) return null
  seen.add(next)
  return next
}

/** Short random pause between list pages so walks do not hammer Facebook. */
export const pagePause = () => delay(randomInt(300, 800))
