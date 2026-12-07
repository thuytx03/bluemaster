import { isRunBlocked } from "src/modules/automation/utils/run-block.util"
import { errorMessage } from "src/modules/automation/utils/fb-errors.util"
import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import postCampaignService from "src/modules/automation/services/post-campaign.service"
import type {
  LogEntry,
  MediaFile,
  PostCampaignProgress,
  PostCampaignRunState,
  PostConfig,
  PostGroup
} from "src/modules/automation/types/post-campaign.types"
import {
  extractPostIds,
  friendlyError,
  nowTs,
  processContent,
  randInt,
  shuffle
} from "src/modules/automation/utils/post-campaign.util"
import { useFacebook } from "src/modules/facebook/hooks/useFacebookSession"
import {
  commentOnPost as fbCommentOnPost,
  postShareLinkToGroup as fbPostShareLinkToGroup,
  postToGroup as fbPostToGroup,
  reactPost as fbReactPost,
  uploadImages as fbUploadImages,
  uploadVideo as fbUploadVideo,
  getGroupAnonProfileId
} from "src/modules/facebook/services/fb-post.service"
import { delay } from "src/utils/common.util"
import { waitWhilePaused, waitWithCountdown } from "src/utils/run-control.util"
import { spinBare } from "src/utils/spin-text.util"

/** Run controller of one campaign; a new run / reset gets a new token so a stopped loop can never resume. */
interface RunToken {
  aborted: boolean
}

/** Runs a post campaign: posts to each group in turn with delays, rests, pause / resume / stop and a live log. */
export function usePostCampaign() {
  const { profile } = useFacebook()
  const { t } = useTranslation()

  const [runState, setRunState] = useState<PostCampaignRunState>("idle")
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<PostCampaignProgress>({
    current: 0,
    total: 0,
    success: 0,
    fail: 0
  })
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [countdown, setCountdown] = useState<number | null>(null)
  const [statusMsg, setStatusMsg] = useState("")
  /** Stop was pressed and the current step (an upload / post in flight) is still finishing */
  const [stopping, setStopping] = useState(false)

  const pausedRef = useRef(false)
  const runRef = useRef<RunToken>({ aborted: true })

  // Leaving the tool stops the campaign instead of posting on in the background
  useEffect(() => () => void (runRef.current.aborted = true), [])

  const addLogEntry = (entry: LogEntry) =>
    setLogs((prev) => {
      const next = [...prev, entry]
      return next.length > 1000 ? next.slice(-1000) : next
    })

  async function doUploadImages(files: MediaFile[]): Promise<string[]> {
    if (!files.length) return []
    try {
      return await fbUploadImages(files)
    } catch {
      return []
    }
  }

  async function doPostToGroup(
    group: PostGroup,
    content: string,
    photoIds: string[],
    videoId: string | null,
    textFormatPresetId?: string | null,
    feeling?: { objectId: string; verbId: string } | null,
    checkinPlaceId?: string | null,
    anonymousActorId?: string | null,
    shareLinkUrl?: string | null
  ): Promise<{ ok: boolean; postUrl: string; error?: string }> {
    try {
      // Link share uses its own mutation
      if (shareLinkUrl && !photoIds.length && !videoId) {
        const result = await fbPostShareLinkToGroup({
          groupId: group.groupId,
          content,
          shareLinkUrl,
          anonymousActorId: anonymousActorId ?? null
        })
        return {
          ok: result.success,
          postUrl: result.postUrl,
          error: result.note
        }
      }
      const result = await fbPostToGroup({
        groupId: group.groupId,
        content,
        photoIds,
        videoId,
        textFormatPresetId: textFormatPresetId ?? null,
        feeling: feeling ?? null,
        checkinPlaceId: checkinPlaceId ?? null,
        anonymousActorId: anonymousActorId ?? null
      })
      return { ok: result.success, postUrl: result.postUrl, error: result.note }
    } catch (e) {
      return {
        ok: false,
        postUrl: "",
        error: String((e as Error)?.message ?? e)
      }
    }
  }

  const post = useCallback(
    async (config: PostConfig) => {
      if (!config.groups.length) {
        setError(t("campaign_manager_runner_error_no_group_selected"))
        setRunState("error")
        return
      }
      const validPosts = config.posts.filter((p) => p.content.trim())
      if (!validPosts.length) {
        setError(t("campaign_manager_runner_error_no_content"))
        setRunState("error")
        return
      }
      if (!profile?.fb_dtsg) {
        setError(t("campaign_manager_runner_error_not_logged_in"))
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
      const sleepWithCountdown = (ms: number, statusOf?: (seconds: number) => string) =>
        waitWithCountdown(ms, signals, (left) => {
          if (!live()) return
          setCountdown(left)
          if (statusOf && left !== null && left > 0) setStatusMsg(statusOf(left))
        })
      /** The short wait before a react / comment, shown in the status line only */
      const followUpWait = (statusOf: (seconds: number) => string) =>
        waitWithCountdown(5000, signals, (left) => {
          if (live() && left) setStatusMsg(statusOf(left))
        })
      const labelled = (label: string) => (seconds: number) =>
        t("campaign_manager_runner_countdown_remaining", { label, seconds })
      // Logs of a replaced run are dropped
      const addLog = (entry: LogEntry) => {
        if (live()) addLogEntry(entry)
      }
      let groupsSinceRest = 0
      let consecutiveErrors = 0

      setRunState("running")
      setStopping(false)
      setError(null)
      setLogs([])

      const systemName = t("campaign_manager_runner_system_name")
      addLog({
        name: systemName,
        kind: "system",
        icon: "▶",
        msg: t("campaign_manager_runner_log_start"),
        ts: nowTs()
      })

      let success = 0
      let fail = 0

      const ordered =
        config.groupOrder === "random" ? shuffle(config.groups) : config.groups
      const groups =
        config.maxGroups > 0 ? ordered.slice(0, config.maxGroups) : ordered
      setProgress({ current: 0, total: groups.length, success: 0, fail: 0 })
      const report = (current: number) => {
        if (live()) setProgress({ current, total: groups.length, success, fail })
      }

      // Shuffle queue: each round uses every post once in random order, so posts are spread evenly
      let queue = shuffle(validPosts)

      for (let i = 0; i < groups.length; i++) {
        if (!(await waitIfPaused())) break

        const group = groups[i]
        if (queue.length === 0) queue = shuffle(validPosts)
        const slot = queue.shift()!
        const ts = nowTs()

        if (live())
          setStatusMsg(
            t("campaign_manager_runner_status_posting_to_group", {
              groupName: group.groupName,
              current: i + 1,
              total: groups.length
            })
          )

        // Status background (random when several are selected)
        const statusBgIds = slot.statusBgIds ?? []
        const isStatusPost = statusBgIds.length > 0
        const textFormatPresetId = isStatusPost
          ? statusBgIds[Math.floor(Math.random() * statusBgIds.length)]
          : null

        // Upload images / video
        let photoIds: string[] = []
        let videoId: string | null = null
        /** The slot has media but none came back: posting would send the text alone */
        let mediaFailed = false

        let imagesToUpload = slot.images
        if (imagesToUpload.length > 1 && config.randomPickOneImage) {
          imagesToUpload = [
            imagesToUpload[Math.floor(Math.random() * imagesToUpload.length)]
          ]
        }

        if (imagesToUpload.length) {
          addLog({
            name: group.groupName,
            kind: "posting",
            icon: "⏳",
            msg: t("campaign_manager_runner_log_uploading_image_progress", {
              total: imagesToUpload.length
            }),
            ts
          })
          photoIds = await doUploadImages(imagesToUpload)
          mediaFailed = !photoIds.length
          if (photoIds.length) {
            addLog({
              name: group.groupName,
              kind: "posting",
              icon: "⏳",
              msg: t("campaign_manager_runner_log_upload_image_done", {
                done: photoIds.length,
                total: imagesToUpload.length
              }),
              ts: nowTs()
            })
          }
        } else if (!isStatusPost && slot.video) {
          addLog({
            name: group.groupName,
            kind: "posting",
            icon: "⏳",
            msg: t("campaign_manager_runner_log_uploading_video"),
            ts
          })
          videoId = await fbUploadVideo(slot.video, group.groupId).catch(
            () => null
          )
          mediaFailed = !videoId
          if (videoId) await delay(2500)
        } else if (!isStatusPost && slot.videoLinkUrl) {
          addLog({
            name: group.groupName,
            kind: "posting",
            icon: "⏳",
            msg: t("campaign_manager_runner_log_downloading_video_link"),
            ts
          })
          const fileData = await postCampaignService
            .downloadVideoFromLink(slot.videoLinkUrl)
            .catch(() => null)
          if (fileData) {
            addLog({
              name: group.groupName,
              kind: "posting",
              icon: "⏳",
              msg: t("campaign_manager_runner_log_uploading_video"),
              ts: nowTs()
            })
            videoId = await fbUploadVideo(fileData, group.groupId).catch(
              () => null
            )
            if (videoId) await delay(2500)
          }
          mediaFailed = !videoId
        }
        // Stop pressed during the upload: nothing is posted
        if (!(await waitIfPaused())) break

        // Content
        let content = processContent(
          slot.content,
          group.groupName,
          profile?.name
        )
        if (!isStatusPost) {
          if (config.signature) content += "\n\n" + config.signature
          if (config.requestAdminPermission) {
            const phrase =
              config.requestAdminPermissionTone === "warm"
                ? t("campaign_manager_runner_admin_permission_phrase_warm")
                : t("campaign_manager_runner_admin_permission_phrase_quick")
            content = phrase + "\n\n" + content
          }
        }

        // Anonymous post — needs the group's anonymous author id
        let anonymousActorId: string | null = null
        if (config.anonymous && !mediaFailed) {
          anonymousActorId = await getGroupAnonProfileId(group.groupId)
          if (!anonymousActorId) {
            addLog({
              name: group.groupName,
              kind: "fail",
              icon: "❌",
              msg: t("campaign_manager_runner_log_anonymous_not_supported"),
              ts: nowTs()
            })
            fail++
            report(i + 1)
            continue
          }
        }

        const feeling = slot.feelingObjectId
          ? { objectId: slot.feelingObjectId, verbId: "" }
          : null
        const checkinPlaceId = slot.checkinPlaceId ?? null

        if (!mediaFailed)
          addLog({
            name: group.groupName,
            kind: "posting",
            icon: "⏳",
            msg: t("campaign_manager_runner_log_start_posting_group", {
              groupName: group.groupName
            }),
            ts: nowTs()
          })

        const result = mediaFailed
          ? {
              ok: false,
              postUrl: "",
              error: t("campaign_manager_runner_log_media_failed")
            }
          : await doPostToGroup(
              group,
              content,
              photoIds,
              videoId,
              textFormatPresetId,
              feeling,
              checkinPlaceId,
              anonymousActorId,
              slot.shareLinkUrl ?? null
            )

        if (result.ok) {
          success++
          consecutiveErrors = 0
          groupsSinceRest++

          addLog({
            name: group.groupName,
            kind: "success",
            icon: "✅",
            msg: t("campaign_manager_runner_log_post_success", {
              groupName: group.groupName
            }),
            postUrl: result.postUrl,
            ts: nowTs()
          })

          // React after posting
          if (config.reactAfterPost && result.postUrl) {
            const ids = extractPostIds(result.postUrl)
            // Pause holds the countdown and the reaction (they never fire while paused)
            if (
              ids &&
              (await followUpWait((seconds) =>
                t("campaign_manager_runner_status_react_countdown", { seconds })
              )) &&
              (await waitIfPaused())
            ) {
              const reactErr = await fbReactPost(ids.pId, ids.gId).then(
                () => null,
                (e: unknown) => errorMessage(e, "error")
              )
              addLog({
                name: group.groupName,
                kind: reactErr ? "fail" : "success",
                icon: "❤️",
                msg: reactErr
                  ? t("campaign_manager_runner_log_react_failed", { error: reactErr })
                  : t("campaign_manager_runner_log_react_done"),
                ts: nowTs()
              })
            }
          }

          // Comment after posting
          if (config.commentAfterPost && result.postUrl) {
            const ids = extractPostIds(result.postUrl)
            if (
              ids &&
              (await followUpWait((seconds) =>
                t("campaign_manager_runner_status_comment_countdown", { seconds })
              )) &&
              (await waitIfPaused())
            ) {
              let commentPhotoId: string | null = null
              if (config.commentImage) {
                const ids2 = await doUploadImages([config.commentImage])
                commentPhotoId = ids2[0] ?? null
              }
              if (await waitIfPaused()) {
                const commentErr = await fbCommentOnPost(
                  ids.pId,
                  ids.gId,
                  spinBare(config.commentAfterPost),
                  commentPhotoId
                ).then(
                  () => null,
                  (e: unknown) => errorMessage(e, "error")
                )
                addLog({
                  name: group.groupName,
                  kind: commentErr ? "fail" : "success",
                  icon: "💬",
                  msg: commentErr
                    ? t("campaign_manager_runner_log_comment_failed", { error: commentErr })
                    : t("campaign_manager_runner_log_comment_done"),
                  ts: nowTs()
                })
              }
            }
          }
        } else {
          fail++
          consecutiveErrors++
          addLog({
            name: group.groupName,
            kind: "fail",
            icon: "❌",
            msg: friendlyError(
              result.error ?? t("campaign_manager_runner_error_unknown"),
              t
            ),
            ts: nowTs()
          })
        }

        report(i + 1)

        // Facebook limits / blocks the account: posting on would only make it worse
        if (!result.ok && !mediaFailed && isRunBlocked(result.error)) {
          addLog({
            name: systemName,
            kind: "system",
            icon: "🛑",
            msg: t("campaign_manager_runner_log_stop_blocked"),
            ts: nowTs()
          })
          break
        }

        // Stop after too many consecutive errors
        if (
          config.skipAfterErrors > 0 &&
          consecutiveErrors >= config.skipAfterErrors
        ) {
          addLog({
            name: systemName,
            kind: "system",
            icon: "🛑",
            msg: t("campaign_manager_runner_log_stop_too_many_errors", {
              count: config.skipAfterErrors
            }),
            ts: nowTs()
          })
          break
        }

        // Periodic rest
        if (
          config.restAfterN > 0 &&
          config.restMinutes > 0 &&
          groupsSinceRest >= config.restAfterN &&
          i < groups.length - 1
        ) {
          groupsSinceRest = 0
          addLog({
            name: systemName,
            kind: "system",
            icon: "⏸",
            msg: t("campaign_manager_runner_log_rest_time", {
              minutes: config.restMinutes
            }),
            ts: nowTs()
          })
          const cont = await sleepWithCountdown(
            config.restMinutes * 60 * 1000,
            labelled(
              t("campaign_manager_runner_rest_label", {
                minutes: config.restMinutes
              })
            )
          )
          if (!cont) break
        }

        // Delay between groups
        if (i < groups.length - 1 && !token.aborted) {
          const lo = Math.max(1, config.delayMin)
          const hi = Math.max(lo, config.delayMax)
          const delaySec = randInt(lo, hi)
          addLog({
            name: systemName,
            kind: "system",
            icon: "⏳",
            msg: t("campaign_manager_runner_log_delay_time", {
              seconds: delaySec
            }),
            ts: nowTs()
          })
          const cont = await sleepWithCountdown(
            delaySec * 1000,
            labelled(t("campaign_manager_runner_delay_label"))
          )
          if (!cont) break
        }
      }

      // A newer run / reset owns the state now
      if (!live()) return
      const stopped = token.aborted
      // finished: a later Stop has nothing to wait for
      token.aborted = true
      setStatusMsg("")
      setCountdown(null)
      setStopping(false)
      setRunState(stopped ? "idle" : "done")

      if (!stopped) {
        addLog({
          name: systemName,
          kind: "system",
          icon: "🎉",
          msg: t("campaign_manager_runner_log_completed", {
            success,
            fail
          }),
          ts: nowTs()
        })
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  /** The loop finishes the request in flight, then sets runState "idle"; `stopping` is true meanwhile */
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
    setProgress({ current: 0, total: 0, success: 0, fail: 0 })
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
    post,
    pause,
    resume,
    stop,
    reset
  }
}
