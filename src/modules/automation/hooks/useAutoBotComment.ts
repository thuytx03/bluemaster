import { isRunBlocked } from "src/modules/automation/utils/run-block.util"
import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import {
  commentOnPost,
  fetchFreshGroupPosts,
  getAdsAccessTokenCached,
  reactPost,
  uploadCommentImage
} from "src/modules/automation/services/auto-bot-comment.service"
import {
  getProcessedPosts,
  markPostProcessed
} from "src/modules/automation/services/auto-bot-comment-storage.service"
import type {
  BotCommentConfig,
  BotCommentLog,
  BotRunProgress,
  BotRunState
} from "src/modules/automation/types/auto-bot-comment.types"
import {
  nowTs,
  previewText
} from "src/modules/automation/utils/auto-bot-comment.util"
import {
  errorMessage,
  isAttachmentError
} from "src/modules/automation/utils/fb-errors.util"
import { useFacebook } from "src/modules/facebook/hooks/useFacebookSession"
import { randomInt } from "src/utils/common.util"
import { waitWhilePaused, waitWithCountdown } from "src/utils/run-control.util"
import { spinBraces } from "src/utils/spin-text.util"

type LogInput = Omit<BotCommentLog, "id" | "ts">

const EMPTY_PROGRESS: BotRunProgress = {
  current: 0,
  total: 0,
  success: 0,
  fail: 0
}
const EMPTY_FEED_PAUSE_MS = 3000

/** Run controller of one bot run; a new run / reset gets a new token so a stale loop never keeps running */
interface RunToken {
  aborted: boolean
}

/** The bot runner: picks a group, a fresh post, a template and comments, forever until stopped. */
export function useAutoBotComment() {
  const { t } = useTranslation()
  const { profile } = useFacebook()

  const [runState, setRunState] = useState<BotRunState>("idle")
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<BotRunProgress>(EMPTY_PROGRESS)
  const [logs, setLogs] = useState<BotCommentLog[]>([])
  const [countdown, setCountdown] = useState<number | null>(null)
  const [statusMsg, setStatusMsg] = useState("")
  /** Stop was pressed and the current step (a request in flight) is still finishing */
  const [stopping, setStopping] = useState(false)

  const pausedRef = useRef(false)
  const runRef = useRef<RunToken>({ aborted: true })
  const logIdRef = useRef(0)

  // Leaving the tool stops the bot
  useEffect(() => () => void (runRef.current.aborted = true), [])

  const addLog = useCallback((entry: LogInput): number => {
    const id = ++logIdRef.current
    setLogs((prev) => [...prev, { ...entry, id, ts: nowTs() }])
    return id
  }, [])

  const updateLog = useCallback((id: number, msg: string) => {
    setLogs((prev) => prev.map((l) => (l.id === id ? { ...l, msg } : l)))
  }, [])

  const run = useCallback(
    async (config: BotCommentConfig) => {
      runRef.current.aborted = true
      const token: RunToken = { aborted: false }
      runRef.current = token
      const aborted = () => token.aborted
      /** false once reset / a newer run replaced this run: it must not write into their UI */
      const live = () => runRef.current === token
      // Logs of a stale loop (after reset / a newer run) are dropped
      const log = (entry: LogInput): number => (live() ? addLog(entry) : -1)
      const fail = (msg: string) => {
        token.aborted = true
        if (!live()) return
        setError(msg)
        setRunState("error")
      }

      if (!profile?.uid || !profile?.fb_dtsg) return fail(t("auto_comment_error_not_logged_in"))
      if (!config.groups.length) return fail(t("auto_comment_error_select_group"))
      if (!config.templates.length) return fail(t("auto_comment_error_select_content"))

      const accessToken = await getAdsAccessTokenCached()
      if (!accessToken) return fail(t("auto_comment_error_access_token"))
      if (token.aborted) return

      const signals = { isAborted: aborted, isPaused: () => pausedRef.current }
      const waitIfPaused = () => waitWhilePaused(signals)

      /** Visible countdown in a log line (deadline based, pause aware; see waitWithCountdown) */
      const sleepWithCountdown = async (
        ms: number,
        label: string,
        opts?: { isChild?: boolean; cycleIndex?: number }
      ): Promise<boolean> => {
        const logId = log({
          kind: "system",
          msg: t("auto_comment_log_countdown_remaining", {
            label,
            seconds: Math.ceil(ms / 1000)
          }),
          isChild: opts?.isChild,
          cycleIndex: opts?.cycleIndex
        })
        const cont = await waitWithCountdown(ms, signals, (left) => {
          if (!live()) return
          setCountdown(left)
          if (left !== null)
            updateLog(logId, t("auto_comment_log_countdown_remaining", { label, seconds: left }))
          else if (pausedRef.current && !token.aborted)
            updateLog(logId, t("auto_comment_log_countdown_paused", { label }))
        })
        if (!cont && live()) updateLog(logId, t("auto_comment_log_countdown_stopped", { label }))
        return cont
      }

      /** Silent wait that honours pause / stop; false when stopped. */
      const pauseBriefly = (ms: number) => waitWithCountdown(ms, signals)

      pausedRef.current = false
      setRunState("running")
      setStopping(false)
      setError(null)
      setLogs([])
      setStatusMsg("")

      const identityLabel = config.identities.length
        ? config.identities.map((i) => i.name).join(", ")
        : t("auto_comment_default_identity_label")
      log({
        kind: "system",
        msg: t("auto_comment_log_runner_started", {
          groups: config.groups.length,
          templates: config.templates.length,
          delayMin: config.delayMin,
          delayMax: config.delayMax,
          identity: identityLabel
        }),
        isRoot: false
      })

      let cycleIndex = 0
      let groupPtr = 0
      let success = 0
      let failCount = 0
      let consecutiveErrors = 0
      /** Groups in a row that had no post this bot has not handled yet */
      let emptyStreak = 0
      // Posts this bot already handled (kept across runs for a while): never commented twice
      const botKey = config.botId != null ? String(config.botId) : `uid:${profile.uid}`
      const processedKeys = await getProcessedPosts(botKey)
      const failedGroups = new Set<string>()
      const emptyLabel = t("auto_comment_log_empty_placeholder")

      const shuffled = [...config.groups].sort(() => Math.random() - 0.5)
      if (live()) setProgress({ current: 0, total: shuffled.length, success: 0, fail: 0 })

      const stopForErrors = () => {
        log({
          kind: "error",
          msg: t("auto_comment_log_stopped_consecutive_errors", {
            count: config.skipAfterErrors
          }),
          isRoot: false
        })
      }
      const stopForBlock = (reason: string) => {
        log({
          kind: "error",
          msg: t("auto_comment_log_stopped_blocked", { error: reason }),
          isRoot: false
        })
      }
      /** The regular wait between turns */
      const turnDelay = (cycleN: number) => {
        const lo = Math.max(5, config.delayMin)
        const hi = Math.max(lo, config.delayMax)
        const delaySec = randomInt(lo, hi)
        if (live()) setStatusMsg(t("auto_comment_status_waiting", { seconds: delaySec }))
        return sleepWithCountdown(
          delaySec * 1000,
          t("auto_comment_countdown_next_turn_label"),
          { isChild: true, cycleIndex: cycleN }
        )
      }

      while (!token.aborted) {
        if (!(await waitIfPaused())) break

        // "Skip failed groups": move past groups where commenting already failed
        if (config.skipFailedGroups && failedGroups.size > 0) {
          if (failedGroups.size >= shuffled.length) {
            log({
              kind: "error",
              msg: t("auto_comment_log_all_groups_failed"),
              isRoot: false
            })
            break
          }
          while (failedGroups.has(shuffled[groupPtr % shuffled.length].groupId))
            groupPtr++
        }
        const group = shuffled[groupPtr % shuffled.length]
        groupPtr++
        cycleIndex++
        const cycleN = cycleIndex
        const groupInfo = {
          groupName: group.groupName,
          groupId: group.groupId,
          cycleIndex: cycleN
        }

        log({
          kind: "info",
          msg: t("auto_comment_log_turn_group", {
            cycle: cycleN,
            groupName: group.groupName
          }),
          ...groupInfo,
          isRoot: true
        })
        if (live())
          setStatusMsg(
            t("auto_comment_status_fetching_posts", {
              cycle: cycleN,
              groupName: group.groupName
            })
          )

        let posts: Awaited<ReturnType<typeof fetchFreshGroupPosts>>
        try {
          posts = await fetchFreshGroupPosts(group.groupId, processedKeys)
        } catch (e) {
          if (token.aborted) break
          const msg = errorMessage(e, t("auto_comment_error_unknown"))
          log({
            kind: "error",
            msg: t("auto_comment_log_fetch_failed", { error: msg }),
            ...groupInfo,
            isChild: true
          })
          if (isRunBlocked(msg)) {
            stopForBlock(msg)
            break
          }
          consecutiveErrors++
          if (config.skipAfterErrors > 0 && consecutiveErrors >= config.skipAfterErrors) {
            stopForErrors()
            break
          }
          if (!(await turnDelay(cycleN))) break
          continue
        }
        if (token.aborted) break

        if (!posts.length) {
          // Nothing new in this group: skip the turn (not an error)
          log({
            kind: "info",
            msg: t("auto_comment_log_no_posts"),
            ...groupInfo,
            isChild: true
          })
          emptyStreak++
          // Every group came back empty: wait a regular delay instead of hammering the feed API
          if (emptyStreak >= shuffled.length) {
            emptyStreak = 0
            if (!(await turnDelay(cycleN))) break
          } else if (!(await pauseBriefly(EMPTY_FEED_PAUSE_MS))) break
          continue
        }
        emptyStreak = 0

        log({
          kind: "info",
          msg: t("auto_comment_log_posts_fetched", { count: posts.length }),
          ...groupInfo,
          isChild: true
        })

        const post = posts[Math.floor(Math.random() * posts.length)]
        const postKey = `${group.groupId}_${post.postId}`
        // Recorded before commenting: a post is never commented twice, even when the result is unclear
        processedKeys.add(postKey)
        await markPostProcessed(botKey, postKey).catch(() => undefined)
        const purl = `https://www.facebook.com/groups/${group.groupId}/posts/${post.postId}/`
        const msgPreview = post.message
          ? previewText(post.message, emptyLabel)
          : `(ID: ${post.postId})`

        log({
          kind: "info",
          msg: t("auto_comment_log_post_picked", {
            preview: msgPreview,
            postId: post.postId
          }),
          ...groupInfo,
          postId: post.postId,
          permalink: purl,
          isChild: true
        })
        if (live())
          setStatusMsg(
            t("auto_comment_status_commenting", {
              cycle: cycleN,
              postId: post.postId,
              groupName: group.groupName
            })
          )

        // Identities rotate per turn
        const identity = config.identities.length
          ? config.identities[cycleIndex % config.identities.length]
          : null
        const pageId = identity?.type === "page" ? identity.id : null
        log({
          kind: "info",
          msg: t("auto_comment_log_identity_used", {
            identity: identity
              ? identity.name
              : t("auto_comment_default_identity_short")
          }),
          isChild: true,
          cycleIndex: cycleN
        })

        // Random template per turn
        const tpl =
          config.templates[Math.floor(Math.random() * config.templates.length)]

        let photoId: string | null = null
        if (tpl.images.length > 0) {
          const picked =
            tpl.images[Math.floor(Math.random() * tpl.images.length)]
          photoId = await uploadCommentImage(picked, pageId)
          if (photoId) {
            log({
              kind: "info",
              msg: t("auto_comment_log_image_uploaded", { photoId }),
              isChild: true,
              cycleIndex: cycleN
            })
          }
        }
        // Stop / pause pressed during the upload: nothing was sent yet
        if (!(await waitIfPaused())) break

        const text = spinBraces(tpl.content)
        const commentPrev = previewText(text, emptyLabel, 40)
        let ok = false
        let commentErr = ""

        log({
          kind: "info",
          msg: photoId
            ? t("auto_comment_log_commenting_with_image", {
                preview: commentPrev
              })
            : t("auto_comment_log_commenting", { preview: commentPrev }),
          ...groupInfo,
          postId: post.postId,
          permalink: purl,
          commentPreview: commentPrev,
          isChild: true
        })

        try {
          await commentOnPost(post.postId, group.groupId, text, photoId, pageId)
          ok = true
        } catch (e) {
          commentErr = errorMessage(e, t("auto_comment_error_unknown"))
          // Only an error that clearly blames the image is retried without it:
          // any other failure may have posted the comment, and a retry would duplicate it
          if (photoId && isAttachmentError(e) && !token.aborted) {
            try {
              log({
                kind: "info",
                msg: t("auto_comment_log_retry_without_image"),
                isChild: true,
                cycleIndex: cycleN
              })
              await commentOnPost(
                post.postId,
                group.groupId,
                text,
                null,
                pageId
              )
              ok = true
              commentErr = ""
            } catch (e2) {
              commentErr = errorMessage(e2, commentErr)
            }
          }
        }

        if (ok && config.likePost && !token.aborted) {
          try {
            await reactPost(post.postId, group.groupId)
            log({
              kind: "info",
              msg: t("auto_comment_log_post_liked"),
              isChild: true,
              cycleIndex: cycleN
            })
          } catch {
            /* non-fatal */
          }
        }

        const resultInfo = {
          ...groupInfo,
          postId: post.postId,
          permalink: purl,
          commentPreview: commentPrev,
          isChild: true
        }
        if (ok) {
          success++
          consecutiveErrors = 0
          log({
            kind: "success",
            msg: t("auto_comment_log_comment_success", {
              preview: msgPreview,
              groupName: group.groupName
            }),
            ...resultInfo
          })
        } else {
          failCount++
          consecutiveErrors++
          if (config.skipFailedGroups) failedGroups.add(group.groupId)
          log({
            kind: "fail",
            msg: t("auto_comment_log_comment_failed", {
              preview: msgPreview,
              error: commentErr || t("auto_comment_error_unknown")
            }),
            ...resultInfo
          })
        }

        if (live())
          setProgress({
            current: cycleIndex,
            total: shuffled.length,
            success,
            fail: failCount
          })

        if (!ok && isRunBlocked(commentErr)) {
          stopForBlock(commentErr)
          break
        }
        if (
          config.skipAfterErrors > 0 &&
          consecutiveErrors >= config.skipAfterErrors
        ) {
          stopForErrors()
          break
        }
        if (token.aborted) break

        // Delay / batch rest
        if (config.batchCount > 0 && cycleIndex % config.batchCount === 0) {
          const restMs = config.batchRestMinutes * 60 * 1000
          if (live())
            setStatusMsg(
              t("auto_comment_status_resting", {
                minutes: config.batchRestMinutes
              })
            )
          const cont = await sleepWithCountdown(
            restMs,
            t("auto_comment_countdown_batch_rest_label", {
              minutes: config.batchRestMinutes,
              count: cycleIndex
            })
          )
          if (!cont) break
        } else if (!(await turnDelay(cycleN))) break

        if (cycleIndex % shuffled.length === 0) {
          log({
            kind: "system",
            msg: t("auto_comment_log_round_completed", {
              count: shuffled.length
            }),
            isRoot: false
          })
        }
      }

      // A newer run / reset owns the state now
      if (!live()) return
      const reason = token.aborted
        ? t("auto_comment_log_reason_stopped")
        : t("auto_comment_log_reason_completed")
      log({
        kind: "system",
        msg: t("auto_comment_log_runner_finished", { reason, success, fail: failCount }),
        isRoot: false
      })
      setRunState(token.aborted ? "idle" : "done")
      // finished: a later Stop has nothing to wait for
      token.aborted = true
      setStopping(false)
      setStatusMsg("")
      setCountdown(null)
    },
    [profile, t, addLog, updateLog]
  )

  const pause = useCallback(() => {
    pausedRef.current = true
    setRunState("paused")
  }, [])
  const resume = useCallback(() => {
    pausedRef.current = false
    setRunState("running")
  }, [])
  /** The loop finishes its current request, then sets runState "idle"; `stopping` is true meanwhile */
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
    setRunState("idle")
    setStopping(false)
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
    run,
    pause,
    resume,
    stop,
    reset
  }
}
