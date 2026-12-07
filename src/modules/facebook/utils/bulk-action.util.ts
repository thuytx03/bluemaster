import i18n from "i18next"
import { toast } from "sonner"

import {
  takeFbBlockingError,
  type FbBlockingError
} from "src/modules/facebook/services/fb-graphql.service"
import type { BulkState } from "src/modules/facebook/types/bulk.types"
import { getDelayConfig } from "src/modules/facebook/utils/delay-config.util"
import { delay } from "src/utils/common.util"

export type { BulkState }

type TFunction = (key: string, params?: Record<string, unknown>) => string

export interface BulkActionOptions<T, A extends string = string> {
  targets: T[]
  actionType: A
  bulkStopRef: React.MutableRefObject<boolean> | { current: boolean }
  setBulkRunning: (state: BulkState<A> | null) => void
  executeSingle: (item: T) => Promise<boolean>
  onSuccessItem?: (item: T) => void
  onFailureItem?: (item: T) => void
  onFinished?: (successCount: number, failCount: number) => void
  /**
   * Extra stop condition checked before every item and every delay tick, e.g.
   * a ref tripped on unmount (`useBulkStopOnUnmount`) or an AbortSignal
   * (`() => signal.aborted`).
   */
  shouldStop?: () => boolean
  /** Stops the run when it aborts. */
  signal?: AbortSignal
  /** Called once when the run stops early because Facebook blocked it. */
  onBlocked?: (error: FbBlockingError) => void
  /** Translator; defaults to the app's i18next instance. */
  t?: TFunction
}

export interface BulkActionResult {
  success: number
  fail: number
  /** Targets left out because of the "Total actions" limit */
  skipped: number
  /** Set when the run stopped early because Facebook blocked the session */
  blocked: FbBlockingError | null
}

const BLOCK_KEY: Record<FbBlockingError["kind"], string> = {
  login_required: "facebook_bulk_blocked_login",
  checkpoint: "facebook_bulk_blocked_checkpoint",
  rate_limited: "facebook_bulk_blocked_rate_limit",
  no_response: "facebook_bulk_blocked_no_response"
}

export async function runFacebookBulkAction<T, A extends string = string>({
  targets,
  actionType,
  bulkStopRef,
  setBulkRunning,
  executeSingle,
  onSuccessItem,
  onFailureItem,
  onFinished,
  shouldStop,
  signal,
  onBlocked,
  t
}: BulkActionOptions<T, A>): Promise<BulkActionResult> {
  const tr: TFunction = t ?? ((key, params) => i18n.t(key, params) as string)
  const delayConfig = getDelayConfig()
  const stopped = () =>
    bulkStopRef.current || !!signal?.aborted || !!shouldStop?.()

  // Slice targets based on Total Actions configuration
  const limitTargets = targets.slice(0, delayConfig.totalActions)
  const skipped = targets.length - limitTargets.length

  if (limitTargets.length === 0) {
    toast.error(tr("facebook_bulk_no_targets"))
    return { success: 0, fail: 0, skipped, blocked: null }
  }

  if (skipped > 0) {
    toast.info(
      tr("facebook_bulk_skipped_over_limit", {
        skipped,
        limit: delayConfig.totalActions,
        total: targets.length
      })
    )
  }

  bulkStopRef.current = false
  // a block noted by an earlier run must not stop this one
  takeFbBlockingError()

  let success = 0
  let fail = 0
  let blocked: FbBlockingError | null = null

  setBulkRunning({
    type: actionType,
    total: limitTargets.length,
    current: 0,
    success: 0,
    fail: 0
  })

  for (let i = 0; i < limitTargets.length; i++) {
    if (stopped()) break

    const item = limitTargets[i]

    setBulkRunning({
      type: actionType,
      total: limitTargets.length,
      current: i + 1,
      success,
      fail
    })

    let ok = false
    try {
      ok = await executeSingle(item)
    } catch (e) {
      console.error("Error while performing the action:", e)
    }

    if (ok) {
      success++
      if (onSuccessItem) onSuccessItem(item)
    } else {
      fail++
      if (onFailureItem) onFailureItem(item)
    }

    setBulkRunning({
      type: actionType,
      total: limitTargets.length,
      current: i + 1,
      success,
      fail
    })

    // Checkpoint / logged out / action-blocked: stop at once, whatever maxFailures says
    blocked = takeFbBlockingError()
    if (blocked) {
      toast.error(tr(BLOCK_KEY[blocked.kind]), {
        description: blocked.message,
        duration: Infinity
      })
      onBlocked?.(blocked)
      break
    }

    // Check if Max Failures limit reached
    if (fail >= delayConfig.maxFailures) {
      toast.error(
        tr("facebook_bulk_stopped_max_failures", {
          max: delayConfig.maxFailures
        })
      )
      break
    }

    // Delay logic for next items
    if (i < limitTargets.length - 1 && !stopped()) {
      const isSleepTime = (i + 1) % delayConfig.sleepAfter === 0
      const waitTime = isSleepTime
        ? Math.floor(
            Math.random() * (delayConfig.maxSleep - delayConfig.minSleep + 1)
          ) + delayConfig.minSleep
        : Math.floor(
            Math.random() * (delayConfig.maxDelay - delayConfig.minDelay + 1)
          ) + delayConfig.minDelay

      const message = (seconds: number) =>
        tr(
          isSleepTime ? "facebook_bulk_resting" : "facebook_bulk_safe_delay",
          { seconds }
        )
      const toastId = toast.loading(message(waitTime))

      for (let remaining = waitTime; remaining > 0; remaining--) {
        if (stopped()) break
        await delay(1000)
        toast.loading(message(remaining), { id: toastId })
      }
      toast.dismiss(toastId)
    }
  }

  setBulkRunning(null)
  if (onFinished) {
    onFinished(success, fail)
  }
  return { success, fail, skipped, blocked }
}
