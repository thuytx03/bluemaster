import { isRunBlocked } from "src/modules/automation/utils/run-block.util"
import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import {
  previewLink,
  shareToGroup,
  shareToTimeline
} from "src/modules/automation/services/max-power-share.service"
import type {
  MaxPowerShareConfig,
  MaxPowerShareProgress,
  MaxPowerShareRunState,
  ShareLog
} from "src/modules/automation/types/max-power-share.types"
import {
  nowTs,
  randInt
} from "src/modules/automation/utils/max-power-share.util"
import {
  DEFAULT_MAX_CONSECUTIVE_FAILS
} from "src/modules/automation/utils/fb-errors.util"
import { useFacebook } from "src/modules/facebook/hooks/useFacebookSession"
import { waitWhilePaused, waitWithCountdown } from "src/utils/run-control.util"
import { spinBare } from "src/utils/spin-text.util"

const EMPTY_PROGRESS: MaxPowerShareProgress = {
  current: 0,
  total: 0,
  success: 0,
  fail: 0
}

/** Run controller of one share job; a new run gets a new token so a stopped loop can never resume. */
interface RunToken {
  aborted: boolean
}

export function useMaxPowerShare() {
  const { t } = useTranslation()
  const { profile } = useFacebook()

  const [runState, setRunState] = useState<MaxPowerShareRunState>("idle")
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] =
    useState<MaxPowerShareProgress>(EMPTY_PROGRESS)
  const [logs, setLogs] = useState<ShareLog[]>([])
  const [countdown, setCountdown] = useState<number | null>(null)
  const [statusMsg, setStatusMsg] = useState("")
  /** Stop was pressed and the share in flight is still finishing */
  const [stopping, setStopping] = useState(false)

  const pausedRef = useRef(false)
  const runRef = useRef<RunToken>({ aborted: true })

  // Leaving the page stops the job
  useEffect(() => () => void (runRef.current.aborted = true), [])

  const fetchPreview = useCallback((url: string) => previewLink(url), [])

  const run = useCallback(
    async (config: MaxPowerShareConfig) => {
      if (!config.shareUrl.trim()) {
        setError(t("max_power_share_error_enter_link"))
        setRunState("error")
        return
      }
      if (!config.groups.length && !config.shareToTimelines.length) {
        setError(t("max_power_share_error_add_group"))
        setRunState("error")
        return
      }
      if (!profile?.fb_dtsg) {
        setError(t("max_power_share_error_not_logged_in"))
        setRunState("error")
        return
      }

      runRef.current.aborted = true
      const token: RunToken = { aborted: false }
      runRef.current = token
      pausedRef.current = false
      /** false once reset / a newer run replaced this run: it must not write into their UI */
      const live = () => runRef.current === token

      const signals = { isAborted: () => token.aborted, isPaused: () => pausedRef.current }
      const waitIfPaused = () => waitWhilePaused(signals)
      /** Waits with a visible countdown (deadline based, pause aware; see waitWithCountdown) */
      const sleepWithCountdown = (ms: number, label: string) =>
        waitWithCountdown(ms, signals, (left) => {
          if (!live()) return
          setCountdown(left)
          if (left !== null)
            setStatusMsg(
              t("max_power_share_status_label_countdown", { label, seconds: left })
            )
        })
      const addLog = (entry: ShareLog) => {
        if (live()) setLogs((prev) => [...prev, entry])
      }
      const maxFails = config.stopAfterErrors ?? DEFAULT_MAX_CONSECUTIVE_FAILS
      let consecutiveFails = 0
      /** Counts a share result; true when the run must stop (account blocked / too many failures) */
      const shouldStop = (ok: boolean, failMsg?: string) => {
        if (ok) {
          consecutiveFails = 0
          return false
        }
        consecutiveFails++
        const blocked = isRunBlocked(failMsg)
        if (!blocked && !(maxFails > 0 && consecutiveFails >= maxFails)) return false
        addLog({
          groupId: "",
          groupName: "",
          identityName: "",
          ok: false,
          msg: blocked
            ? t("max_power_share_log_stopped_blocked")
            : t("max_power_share_log_stopped_consecutive_errors", { count: consecutiveFails }),
          postUrl: "",
          ts: nowTs()
        })
        return true
      }

      const spacingDelay = () => {
        const lo = Math.max(1, config.delayMin)
        const hi = Math.max(lo, config.delayMax)
        return sleepWithCountdown(
          randInt(lo, hi) * 1000,
          t("max_power_share_label_spacing_delay")
        )
      }

      let groupsSinceRest = 0
      setRunState("running")
      setStopping(false)
      setError(null)
      setLogs([])
      const totalTasks = config.groups.length + config.shareToTimelines.length
      setProgress({ current: 0, total: totalTasks, success: 0, fail: 0 })
      setStatusMsg(t("max_power_share_status_loading_preview"))

      // One preview for the whole run: its scrape data is reused for every share
      const previewResult = await previewLink(config.shareUrl)
      const scrapeData = previewResult?.shareScrapeData ?? null

      let success = 0
      let fail = 0
      let halted = false

      for (let i = 0; i < config.groups.length; i++) {
        if (!(await waitIfPaused())) break

        const group = config.groups[i]
        const ts = nowTs()
        if (live())
          setStatusMsg(
          t("max_power_share_status_turn_group", {
            current: i + 1,
            total: config.groups.length,
            group: group.groupName || group.groupId
          })
        )

        const result = await shareToGroup(
          group.groupId,
          spinBare(config.content),
          config.shareUrl,
          scrapeData,
          group.identityType === "page" ? group.identityUid : null
        )
        if (token.aborted) break
        if (result.ok) success++
        else fail++

        addLog({
          groupId: group.groupId,
          groupName: group.groupName,
          identityName: group.identityName ?? "",
          ok: result.ok,
          msg: result.ok
            ? t("max_power_share_log_share_success")
            : result.error ?? t("max_power_share_log_share_failed"),
          postUrl: result.postUrl,
          ts
        })
        if (live()) setProgress({ current: i + 1, total: totalTasks, success, fail })
        if (shouldStop(result.ok, result.error)) {
          halted = true
          break
        }

        if (result.ok) groupsSinceRest++

        // Periodic rest
        if (
          config.restAfterGroups > 0 &&
          config.restMinutes > 0 &&
          groupsSinceRest >= config.restAfterGroups &&
          i < config.groups.length - 1
        ) {
          groupsSinceRest = 0
          if (live())
            setStatusMsg(
            t("max_power_share_status_resting", { minutes: config.restMinutes })
          )
          const cont = await sleepWithCountdown(
            config.restMinutes * 60 * 1000,
            t("max_power_share_label_rest_session")
          )
          if (!cont) break
        }

        // Delay before the next group (or before the timeline shares)
        const hasMoreAfterGroup =
          i < config.groups.length - 1 || config.shareToTimelines.length > 0
        if (hasMoreAfterGroup && !token.aborted && !(await spacingDelay()))
          break
      }

      // Timeline shares for every identity with "share to timeline" enabled
      // nothing more is shared once the run halted on the groups
      const timelines = halted ? [] : config.shareToTimelines
      for (let i = 0; i < timelines.length; i++) {
        if (!(await waitIfPaused())) break

        const timeline = timelines[i]
        const ts = nowTs()
        const taskIdx = config.groups.length + i
        if (live())
          setStatusMsg(
          t("max_power_share_status_sharing_timeline", {
            current: i + 1,
            total: config.shareToTimelines.length,
            uid: timeline.name || timeline.uid
          })
        )

        const result = await shareToTimeline(
          spinBare(config.content),
          config.shareUrl,
          scrapeData,
          timeline.type === "page" ? timeline.uid : null
        )
        if (token.aborted) break
        if (result.ok) success++
        else fail++

        addLog({
          groupId: timeline.uid,
          groupName: t(
            timeline.type === "page"
              ? "max_power_share_label_page_timeline"
              : "max_power_share_label_personal_timeline"
          ),
          identityName: timeline.name || timeline.uid,
          ok: result.ok,
          msg: result.ok
            ? t("max_power_share_log_timeline_share_success")
            : result.error ?? t("max_power_share_log_share_failed"),
          postUrl: result.postUrl,
          ts
        })
        if (live()) setProgress({ current: taskIdx + 1, total: totalTasks, success, fail })
        if (shouldStop(result.ok, result.error)) break

        if (
          taskIdx + 1 < totalTasks &&
          !token.aborted &&
          !(await spacingDelay())
        )
          break
      }

      if (!live()) return
      const stopped = token.aborted
      // finished: a later Stop has nothing to wait for
      token.aborted = true
      setStatusMsg("")
      setCountdown(null)
      setStopping(false)
      setRunState(stopped ? "idle" : "done")
    },
    [profile, t]
  )

  const pause = useCallback(() => {
    pausedRef.current = true
    setRunState("paused")
  }, [])

  const resume = useCallback(() => {
    pausedRef.current = false
    setRunState("running")
  }, [])

  /** The loop finishes the share in flight, then sets runState "idle"; `stopping` is true meanwhile */
  const stop = useCallback(() => {
    if (runRef.current.aborted) return
    runRef.current.aborted = true
    pausedRef.current = false
    setStopping(true)
    setRunState("running")
    setCountdown(null)
    setStatusMsg("")
  }, [])

  const reset = useCallback(() => {
    runRef.current.aborted = true
    // detach the old run: whatever it still finishes no longer reaches this screen
    runRef.current = { aborted: true }
    pausedRef.current = false
    setStopping(false)
    setRunState("idle")
    setError(null)
    setLogs([])
    setProgress(EMPTY_PROGRESS)
    setCountdown(null)
    setStatusMsg("")
  }, [])

  return {
    runState,
    stopping,
    error,
    progress,
    logs,
    countdown,
    statusMsg,
    fetchPreview,
    run,
    pause,
    resume,
    stop,
    reset
  }
}
