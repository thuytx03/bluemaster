import { isRunBlocked } from "src/modules/automation/utils/run-block.util"
import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import {
  parseSourceFromInput,
  publishRadarPost,
  scanSourcePosts
} from "src/modules/automation/services/post-radar.service"
import type {
  RadarLogEntry,
  RadarPost,
  RadarProgress,
  RadarResult,
  RadarRunOptions,
  RadarState,
  RadarTargetGroup,
  RadarTypeFilter
} from "src/modules/automation/types/post-radar.types"
import {
  DEFAULT_MAX_CONSECUTIVE_FAILS
} from "src/modules/automation/utils/fb-errors.util"
import { waitWithCountdown } from "src/utils/run-control.util"

const EMPTY_PROGRESS: RadarProgress = { done: 0, fail: 0, total: 0, current: 0 }

/** Run controller of one job; a new run / reset gets a new token so a stopped loop can never resume. */
interface RunToken {
  aborted: boolean
}

/** Rows of `allPosts` matching `filter`, keeping their index in `allPosts`. */
export function filterRadarPosts(
  allPosts: RadarPost[],
  filter: RadarTypeFilter
) {
  return allPosts
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => filter === "all" || p.postType === filter)
}

export function radarStats(allPosts: RadarPost[]) {
  const totalLike = allPosts.reduce((s, p) => s + p.likeCount, 0)
  const totalComment = allPosts.reduce((s, p) => s + p.commentCount, 0)
  const totalShare = allPosts.reduce((s, p) => s + p.shareCount, 0)
  return { totalLike, totalComment, totalShare }
}

/**
 * State of the Post Radar tool: scanned posts, selection, and the
 * share / clone run with its log, results and progress.
 */
export const usePostRadar = () => {
  const { t } = useTranslation()
  const [state, setState] = useState<RadarState>("idle")
  const [scanStatus, setScanStatus] = useState("")
  const [posts, setPosts] = useState<RadarPost[]>([])
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [typeFilter, setTypeFilter] = useState<RadarTypeFilter>("all")
  const [logs, setLogs] = useState<RadarLogEntry[]>([])
  const [results, setResults] = useState<RadarResult[]>([])
  const [progress, setProgress] = useState<RadarProgress>(EMPTY_PROGRESS)

  const runRef = useRef<RunToken>({ aborted: true })
  const logIdRef = useRef(0)

  // Leaving the tool stops a running job instead of posting in the background
  useEffect(() => () => void (runRef.current.aborted = true), [])

  // ─── log helpers ──────────────────────────────────────────────────────────

  const addLog = useCallback(
    (
      text: string,
      type: RadarLogEntry["type"] = "info",
      linkUrl?: string
    ): number => {
      const id = ++logIdRef.current
      setLogs((prev) => [...prev, { id, text, type, linkUrl }])
      return id
    },
    []
  )

  const updateLog = useCallback((id: number, text: string) => {
    setLogs((prev) => prev.map((e) => (e.id === id ? { ...e, text } : e)))
  }, [])

  const removeLog = useCallback((id: number) => {
    setLogs((prev) => prev.filter((e) => e.id !== id))
  }, [])

  // ─── scan ─────────────────────────────────────────────────────────────────

  const scan = useCallback(
    async (sourceInput: string, limit: number) => {
      const source = parseSourceFromInput(sourceInput)
      if (!source.id) return

      setState("scanning")
      setScanStatus("")
      setPosts([])
      setSelected(new Set())
      setTypeFilter("all")

      try {
        const mapped = await scanSourcePosts(source, limit)
        setPosts(mapped)
        setScanStatus(
          mapped.length
            ? t("post_radar_scan_found", { count: mapped.length })
            : t("post_radar_scan_not_found")
        )
      } catch (e) {
        setScanStatus(
          t("post_radar_scan_error", {
            message: e instanceof Error ? e.message : "Unknown error"
          })
        )
      } finally {
        setState("idle")
      }
    },
    [t]
  )

  // ─── selection ────────────────────────────────────────────────────────────

  const toggleSelect = useCallback((idx: number) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }, [])

  const selectAll = useCallback(
    (allPosts: RadarPost[], filter: RadarTypeFilter, checked: boolean) => {
      setSelected((prev) => {
        const next = new Set(prev)
        const rows = filterRadarPosts(allPosts, filter).map(({ i }) => i)
        if (checked) rows.forEach((i) => next.add(i))
        else rows.forEach((i) => next.delete(i))
        return next
      })
    },
    []
  )

  const clearSelection = useCallback(() => setSelected(new Set()), [])

  // ─── delay with countdown ─────────────────────────────────────────────────

  /** Waits `delayMs` with a countdown log row (deadline based, see waitWithCountdown); false when stopped. */
  const delayWithCountdown = useCallback(
    async (delayMs: number, token: RunToken) => {
      const signals = { isAborted: () => token.aborted, isPaused: () => false }
      if (delayMs < 2000) return waitWithCountdown(delayMs, signals)
      const live = () => runRef.current === token
      const rowId = addLog(
        t("post_radar_log_countdown", { seconds: Math.ceil(delayMs / 1000) }),
        "countdown"
      )
      const cont = await waitWithCountdown(delayMs, signals, (left) => {
        if (live() && left !== null)
          updateLog(rowId, t("post_radar_log_countdown", { seconds: left }))
      })
      removeLog(rowId)
      return cont
    },
    [addLog, updateLog, removeLog, t]
  )

  // ─── run (share / clone to groups) ────────────────────────────────────────

  const run = useCallback(
    async (
      selectedPosts: RadarPost[],
      targetGroups: RadarTargetGroup[],
      {
        delayMin,
        delayMax,
        isAnonymous,
        postMode,
        cloneCaption,
        stopAfterErrors = DEFAULT_MAX_CONSECUTIVE_FAILS
      }: RadarRunOptions
    ) => {
      if (!selectedPosts.length || !targetGroups.length) return

      runRef.current.aborted = true
      const token: RunToken = { aborted: false }
      runRef.current = token
      /** false once reset / a newer run replaced this run: it must not write into their UI */
      const live = () => runRef.current === token
      const log: typeof addLog = (...args) => (live() ? addLog(...args) : -1)
      const report = (p: RadarProgress) => {
        if (live()) setProgress(p)
      }
      const addResult = (r: RadarResult) => {
        if (live()) setResults((prev) => [...prev, r])
      }

      const total = selectedPosts.length * targetGroups.length
      setState("running")
      setLogs([])
      setResults([])
      setProgress({ done: 0, fail: 0, total, current: 0 })

      log(
        t("post_radar_log_start", {
          posts: selectedPosts.length,
          groups: targetGroups.length,
          min: delayMin,
          max: delayMax
        }),
        "info"
      )

      const anonCache: Record<string, string | null> = {}
      let doneCount = 0
      let failCount = 0
      let current = 0
      let consecutiveFails = 0
      /** Why the run ended early: account blocked / too many failures */
      let haltMsg = ""

      outer: for (const post of selectedPosts) {
        for (const group of targetGroups) {
          if (token.aborted) {
            if (!live()) return
            log(t("post_radar_log_stopped_by_user"), "error")
            report({ done: doneCount, fail: failCount, total, current })
            token.aborted = true
            setState("done")
            return
          }

          current++
          const order = current
          let failNote: string | undefined
          report({ done: doneCount, fail: failCount, total, current })
          log(
            t("post_radar_log_posting", {
              postId: post.postId,
              groupName: group.groupName
            }),
            "info"
          )

          try {
            const res = await publishRadarPost({
              post,
              group,
              postMode,
              cloneCaption,
              isAnonymous,
              anonCache
            })
            const note =
              res.reason === "no_anonymous_support"
                ? t("post_radar_note_no_anonymous_support")
                : res.note
            if (res.success) {
              doneCount++
              consecutiveFails = 0
              log(
                t("post_radar_log_success", {
                  id: res.postUrl.match(/permalink\/(\d+)/)?.[1] || res.postUrl
                }),
                "success",
                res.postUrl
              )
              addResult({
                order,
                postId: post.postId,
                postUrl: res.postUrl,
                groupName: group.groupName,
                status: "ok",
                note
              })
            } else {
              failCount++
              failNote = note || ""
              log(
                t("post_radar_log_failed", {
                  reason: note || t("post_radar_log_unknown_error")
                }),
                "error"
              )
              addResult({
                order,
                postId: post.postId,
                postUrl: post.permalink,
                groupName: group.groupName,
                status: "fail",
                note
              })
            }
          } catch (e) {
            failCount++
            failNote = e instanceof Error ? e.message : ""
            log(
              t("post_radar_log_error", {
                message:
                  e instanceof Error
                    ? e.message
                    : t("post_radar_log_unidentified_error")
              }),
              "error"
            )
            addResult({
              order,
              postId: post.postId,
              postUrl: post.permalink,
              groupName: group.groupName,
              status: "fail",
              note: e instanceof Error ? e.message : undefined
            })
          }

          report({ done: doneCount, fail: failCount, total, current })

          // Facebook limits / blocks the account, or too many failures in a row: stop the job
          if (failNote !== undefined) {
            consecutiveFails++
            if (isRunBlocked(failNote)) {
              haltMsg = t("post_radar_log_stopped_blocked")
              break outer
            }
            if (stopAfterErrors > 0 && consecutiveFails >= stopAfterErrors) {
              haltMsg = t("post_radar_log_stopped_consecutive_errors", { count: consecutiveFails })
              break outer
            }
          }

          if (current < total && !token.aborted) {
            const lo = Math.min(delayMin, delayMax)
            const hi = Math.max(delayMin, delayMax)
            const delayMs = (lo + Math.random() * (hi - lo)) * 1000
            await delayWithCountdown(delayMs, token)
          }
        }
      }

      if (!live()) return
      // finished: a later Stop has nothing to wait for
      token.aborted = true
      if (haltMsg) {
        log(haltMsg, "error")
        setProgress({ done: doneCount, fail: failCount, total, current })
      } else {
        log(
          t("post_radar_log_complete", { done: doneCount, total }),
          doneCount === total ? "success" : "info"
        )
        setProgress({ done: doneCount, fail: failCount, total, current: total })
      }
      setState("done")
    },
    [addLog, delayWithCountdown, t]
  )

  /** The job finishes the post in flight, then state becomes "done" */
  const stop = useCallback(() => {
    runRef.current.aborted = true
  }, [])

  const reset = useCallback(() => {
    runRef.current.aborted = true
    // detach the old run: whatever it still finishes no longer reaches this screen
    runRef.current = { aborted: true }
    setState("idle")
    setScanStatus("")
    setPosts([])
    setSelected(new Set())
    setTypeFilter("all")
    setLogs([])
    setResults([])
    setProgress(EMPTY_PROGRESS)
  }, [])

  /** Appends imported posts, skipping ids already in the list. */
  const loadPosts = useCallback((newPosts: RadarPost[]) => {
    setPosts((prev) => {
      const seenIds = new Set(prev.map((p) => p.postId))
      const fresh = newPosts.filter((p) => !seenIds.has(p.postId))
      return [...prev, ...fresh]
    })
    setScanStatus("")
    setState("idle")
  }, [])

  return {
    state,
    scanStatus,
    posts,
    selected,
    typeFilter,
    setTypeFilter,
    logs,
    results,
    progress,
    scan,
    loadPosts,
    toggleSelect,
    selectAll,
    clearSelection,
    run,
    stop,
    reset
  }
}

export type PostRadarController = ReturnType<typeof usePostRadar>
