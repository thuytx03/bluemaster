/**
 * Waiting helpers shared by the long-running bulk tools (Page Inviter,
 * Message Cleaner …): pause / stop aware, and correct in background tabs.
 */
import { delay } from "src/utils/common.util"

export interface RunSignals {
  /** The run was stopped / replaced */
  isAborted: () => boolean
  /** The user pressed Pause */
  isPaused: () => boolean
}

/** Resolves once the run is not paused; false when it was stopped meanwhile. */
export async function waitWhilePaused({ isAborted, isPaused }: RunSignals): Promise<boolean> {
  while (isPaused() && !isAborted()) await delay(200)
  return !isAborted()
}

/**
 * Waits `ms`, calling `onTick(secondsLeft)` about once a second (null while
 * paused). Measured against a deadline instead of adding 1 s ticks: Chrome
 * slows timers in background tabs, and counted ticks would stretch a 45 s
 * pause into minutes. Time spent paused is added back. False when stopped.
 */
export async function waitWithCountdown(
  ms: number,
  { isAborted, isPaused }: RunSignals,
  onTick?: (secondsLeft: number | null) => void
): Promise<boolean> {
  let deadline = Date.now() + ms
  while (!isAborted()) {
    if (isPaused()) {
      const pausedAt = Date.now()
      onTick?.(null)
      while (isPaused() && !isAborted()) await delay(200)
      deadline += Date.now() - pausedAt
      continue
    }
    const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
    onTick?.(left)
    if (left === 0) break
    await delay(Math.min(1000, deadline - Date.now()))
  }
  onTick?.(null)
  return !isAborted()
}

/**
 * Resolves when the tab is visible again (Facebook freezes its UI in hidden
 * tabs, so tools that click through it wait here). False when stopped.
 */
export async function waitForVisibleTab({ isAborted }: Pick<RunSignals, "isAborted">): Promise<boolean> {
  while (document.hidden && !isAborted()) await delay(1000)
  return !isAborted()
}
