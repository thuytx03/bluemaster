import { takeFbBlockingError } from "src/modules/facebook/services/fb-graphql.service"
import { isBlockedMessage } from "src/modules/automation/utils/fb-errors.util"

/**
 * True when a failed step means the account is blocked / rate-limited / at a
 * checkpoint: either the error text says so, or a Facebook request made in the
 * last minute came back as a block (checkpoint page, error 368 …), even when
 * the service only reported a generic failure.
 */
export function isRunBlocked(msg: string | null | undefined): boolean {
  const recent = takeFbBlockingError(60_000)
  return isBlockedMessage(msg) || !!recent
}
