import { isRunBlocked } from "src/modules/automation/utils/run-block.util"
import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import {
  buildSearchFilters,
  commentHuntPost,
  reactHuntPost,
  searchHuntPosts,
  uploadCommentImage
} from "src/modules/automation/services/comment-hunter.service"
import type {
  CkCategoryFilter,
  CkImage,
  CkLogEntry,
  CkPost,
  CkProgress,
  CkResult,
  CkRunOptions,
  CkSearchOptions,
  CkState
} from "src/modules/automation/types/comment-hunter.types"
import {
  dedupePostsForRun,
  filterPostsByCategory,
  parseCommentLines,
  pickRandom,
  postLink,
  randomDelayMs
} from "src/modules/automation/utils/comment-hunter.util"
import {
  DEFAULT_MAX_CONSECUTIVE_FAILS
} from "src/modules/automation/utils/fb-errors.util"
import { waitWithCountdown } from "src/utils/run-control.util"

const EMPTY_PROGRESS: CkProgress = { done: 0, fail: 0, total: 0, current: 0 }

/** Run controller of one job; a new run / reset gets a new token so a stopped loop can never resume. */
interface RunToken {
  aborted: boolean
}

/** Port of xthuy-social `comment-hunter/use-comment-hunter.ts`. */
export const useCommentHunter = () => {
  const { t } = useTranslation()

  const [state, setState] = useState<CkState>("idle")
  const [searchStatus, setSearchStatus] = useState("")
  const [posts, setPosts] = useState<CkPost[]>([])
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [categoryFilter, setCategoryFilter] = useState<CkCategoryFilter>("all")
  const [logs, setLogs] = useState<CkLogEntry[]>([])
  const [results, setResults] = useState<CkResult[]>([])
  const [progress, setProgress] = useState<CkProgress>(EMPTY_PROGRESS)
  const [images, setImages] = useState<CkImage[]>([])

  const runRef = useRef<RunToken>({ aborted: true })
  const unmountedRef = useRef(false)
  const logIdRef = useRef(0)

  // Leaving the page stops a running job (there would be no stop button left).
  useEffect(() => {
    unmountedRef.current = false
    return () => {
      unmountedRef.current = true
      runRef.current.aborted = true
    }
  }, [])

  const errMsg = useCallback(
    (e: unknown) =>
      e instanceof Error ? e.message : t("comment_hunter_generic_error"),
    [t]
  )

  const addLog = useCallback(
    (
      text: string,
      type: CkLogEntry["type"] = "info",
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

  const searchPosts = useCallback(
    async ({ keyword, limit, recentPosts, authorFilter }: CkSearchOptions) => {
      if (!keyword.trim()) return
      setState("searching")
      setSearchStatus(t("comment_hunter_status_searching", { keyword }))
      setPosts([])
      setSelected(new Set())
      setCategoryFilter("all")

      let found: CkPost[]
      try {
        found = await searchHuntPosts(
          keyword,
          limit,
          buildSearchFilters(recentPosts, authorFilter),
          (n) =>
            setSearchStatus(
              t("comment_hunter_status_found_progress", { found: n, limit })
            ),
          () => unmountedRef.current
        )
      } catch (e) {
        setSearchStatus(
          t("comment_hunter_status_search_error", {
            message: e instanceof Error ? e.message : "Unknown error"
          })
        )
        setState("idle")
        return
      }

      setPosts(found)
      setSearchStatus(
        found.length
          ? t("comment_hunter_status_found_total", { count: found.length })
          : t("comment_hunter_status_not_found")
      )
      setState("idle")
    },
    [t]
  )

  const toggleSelect = useCallback((idx: number) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }, [])

  const selectAll = useCallback(
    (allPosts: CkPost[], filter: CkCategoryFilter, checked: boolean) => {
      setSelected((prev) => {
        const next = new Set(prev)
        filterPostsByCategory(allPosts, filter).forEach(({ i }) =>
          checked ? next.add(i) : next.delete(i)
        )
        return next
      })
    },
    []
  )

  /** Waits `delayMs` with a countdown log row (deadline based, see waitWithCountdown); false when stopped. */
  const delayWithCountdown = useCallback(
    async (delayMs: number, token: RunToken) => {
      const signals = { isAborted: () => token.aborted, isPaused: () => false }
      if (delayMs < 2000) return waitWithCountdown(delayMs, signals)
      const live = () => runRef.current === token
      const rowId = addLog(
        t("comment_hunter_log_countdown", { seconds: Math.ceil(delayMs / 1000) }),
        "countdown"
      )
      const cont = await waitWithCountdown(delayMs, signals, (left) => {
        if (live() && left !== null)
          updateLog(rowId, t("comment_hunter_log_countdown", { seconds: left }))
      })
      removeLog(rowId)
      return cont
    },
    [addLog, updateLog, removeLog, t]
  )

  const run = useCallback(
    async ({
      commentText,
      posts: selectedPosts,
      images: imgs,
      doReact,
      delayMin,
      delayMax,
      stopAfterErrors = DEFAULT_MAX_CONSECUTIVE_FAILS
    }: CkRunOptions) => {
      if (!commentText.trim() || !selectedPosts.length) return

      runRef.current.aborted = true
      const token: RunToken = { aborted: false }
      runRef.current = token
      /** false once reset / a newer run replaced this run: it must not write into their UI */
      const live = () => runRef.current === token
      const log: typeof addLog = (...args) => (live() ? addLog(...args) : -1)
      const report = (p: CkProgress) => {
        if (live()) setProgress(p)
      }
      let stoppedLogged = false
      /** Stop pressed: logs it once; true when the loop must end */
      const stopped = () => {
        if (!token.aborted) return false
        if (!stoppedLogged) log(t("comment_hunter_log_stopped_by_user"), "error")
        stoppedLogged = true
        return true
      }

      const { posts: postsToRun, skipped } = dedupePostsForRun(selectedPosts)

      const total = postsToRun.length
      setState("running")
      setLogs([])
      setResults([])
      setProgress({ done: 0, fail: 0, total, current: 0 })

      if (skipped > 0) {
        log(t("comment_hunter_log_dedupe_warn", { skipped, total }), "warn")
      }

      const lineItems = parseCommentLines(commentText)

      let doneCount = 0
      let failCount = 0
      let consecutiveFails = 0
      /** Why the run ended early: account blocked / too many failures */
      let haltMsg = ""

      for (let i = 0; i < postsToRun.length; i++) {
        if (stopped()) break

        const p = postsToRun[i]
        const index = i + 1
        report({ done: doneCount, fail: failCount, total, current: index })

        let photoId: string | null = null
        if (imgs.length) {
          const chosen = pickRandom(imgs)
          log(
            t("comment_hunter_log_uploading_image", {
              index,
              total,
              postId: p.postId
            })
          )
          try {
            photoId = await uploadCommentImage(chosen)
            if (photoId)
              log(
                t("comment_hunter_log_upload_success", { id: photoId }),
                "success"
              )
            else log(t("comment_hunter_log_upload_no_id"), "warn")
          } catch (e) {
            log(
              t("comment_hunter_log_upload_failed", { message: errMsg(e) }),
              "warn"
            )
          }
        }

        // Stop pressed during the upload: nothing is sent
        if (stopped()) break

        const text =
          lineItems.length > 1
            ? pickRandom(lineItems)
            : lineItems[0] ?? commentText.trim()

        if (doReact) {
          log(
            t("comment_hunter_log_reacting", { index, total, postId: p.postId })
          )
          try {
            await reactHuntPost(p)
            log(
              t("comment_hunter_log_react_success", { index, total }),
              "success"
            )
          } catch (e) {
            log(
              t("comment_hunter_log_react_failed", {
                index,
                total,
                message: errMsg(e)
              }),
              "warn"
            )
          }
        }

        if (stopped()) break
        let failMsg: string | null = null
        try {
          log(
            t("comment_hunter_log_sending_comment", {
              index,
              total,
              preview: text.substring(0, 40) + (text.length > 40 ? "..." : "")
            })
          )
          await commentHuntPost(p, text, photoId)
          doneCount++
          consecutiveFails = 0
          const linkUrl = postLink(p)
          const order = doneCount
          log(
            t("comment_hunter_log_comment_success", { index, total }),
            "success",
            linkUrl
          )
          if (live())
            setResults((prev) => [
              ...prev,
              {
                order,
                postId: p.postId,
                linkUrl,
                commentText: text,
                time: Date.now() / 1000
              }
            ])
        } catch (e) {
          failCount++
          failMsg = errMsg(e)
          log(
            t("comment_hunter_log_comment_failed", {
              index,
              total,
              message: errMsg(e)
            }),
            "error",
            p.postUrl
          )
        }

        report({ done: doneCount, fail: failCount, total, current: index })

        // Facebook limits / blocks the account, or too many failures in a row: stop the job
        if (failMsg !== null) {
          consecutiveFails++
          if (isRunBlocked(failMsg)) {
            haltMsg = t("comment_hunter_log_stopped_blocked")
            break
          }
          if (stopAfterErrors > 0 && consecutiveFails >= stopAfterErrors) {
            haltMsg = t("comment_hunter_log_stopped_consecutive_errors", { count: consecutiveFails })
            break
          }
        }

        if (i < postsToRun.length - 1 && !token.aborted) {
          await delayWithCountdown(randomDelayMs(delayMin, delayMax), token)
        }
      }

      if (!live()) return
      // finished: a later Stop has nothing to wait for
      token.aborted = true
      if (haltMsg) log(haltMsg, "error")
      log(
        t("comment_hunter_log_finished", { done: doneCount, total }),
        doneCount === total ? "success" : "info"
      )
      setProgress({ done: doneCount, fail: failCount, total, current: total })
      setState("done")
    },
    [addLog, delayWithCountdown, errMsg, t]
  )

  /** The job finishes the request in flight, then state becomes "done" */
  const stop = useCallback(() => {
    runRef.current.aborted = true
  }, [])

  const reset = useCallback(() => {
    runRef.current.aborted = true
    // detach the old run: whatever it still finishes no longer reaches this screen
    runRef.current = { aborted: true }
    setState("idle")
    setSearchStatus("")
    setPosts([])
    setSelected(new Set())
    setCategoryFilter("all")
    setLogs([])
    setResults([])
    setProgress(EMPTY_PROGRESS)
    setImages([])
  }, [])

  return {
    state,
    searchStatus,
    posts,
    selected,
    categoryFilter,
    setCategoryFilter,
    logs,
    results,
    progress,
    images,
    setImages,
    searchPosts,
    toggleSelect,
    selectAll,
    run,
    stop,
    reset
  }
}

export type CommentHunter = ReturnType<typeof useCommentHunter>
