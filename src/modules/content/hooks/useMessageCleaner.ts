import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import {
  addCleanerHistory,
  addCleanerTodayCount,
  getCleanerConfig,
  getCleanerTodayCount,
  saveCleanerConfig
} from "src/modules/content/services/message-cleaner-storage.service"
import {
  fetchAllMessageThreads,
  fetchThreadMessagesChecked
} from "src/modules/content/services/download-messages.service"
import type {
  CleanerConfig,
  CleanerLog,
  CleanerProgress,
  CleanerRunState,
  CleanerStopReason,
  CleanerThread
} from "src/modules/content/types/message-cleaner.types"
import { BACKUP_TOO_LARGE, saveConversationFileConfirmed } from "src/modules/content/utils/download-messages.util"
import { mergeThreadLists } from "src/modules/content/utils/message-cleaner.util"
import {
  actOnChat,
  isMessagesPage,
  pinDialogOpen,
  scanChatList,
  viewingArchived
} from "src/modules/content/utils/messenger-dom.util"
import { useFacebook } from "src/modules/facebook/hooks/useFacebookSession"
import { delay, randomInt } from "src/utils/common.util"
import { waitForVisibleTab, waitWhilePaused, waitWithCountdown } from "src/utils/run-control.util"

const EMPTY_PROGRESS: CleanerProgress = { done: 0, total: 0, ok: 0, failed: 0, today: 0 }

/** Every message of a chat is saved before it is removed (the downloader's own cap) */
const BACKUP_MESSAGE_LIMIT = 100_000

interface RunToken {
  aborted: boolean
}

/** Which page / chat list is on screen (Messenger switches lists without changing the URL) */
export interface MessengerView {
  onMessagesPage: boolean
  archived: boolean
}

const readView = (): MessengerView => ({ onMessagesPage: isMessagesPage(), archived: isMessagesPage() && viewingArchived() })

/** Last config read in this page: reopening the tool renders at once */
let cachedConfig: CleanerConfig | null = null

export function useMessageCleaner() {
  const { t } = useTranslation()
  const { profile } = useFacebook()

  const [config, setConfigState] = useState<CleanerConfig | null>(cachedConfig)
  const [threads, setThreads] = useState<CleanerThread[]>([])
  const [loading, setLoading] = useState<string | null>(null)
  const [loadError, setLoadError] = useState(false)
  /** The tab was hidden while loading: the page list (encrypted chats) was not read */
  const [pageSkipped, setPageSkipped] = useState(false)
  const [view, setView] = useState<MessengerView>(readView)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [runState, setRunState] = useState<CleanerRunState>("idle")
  const [progress, setProgress] = useState<CleanerProgress>(EMPTY_PROGRESS)
  const [logs, setLogs] = useState<CleanerLog[]>([])
  const [statusMsg, setStatusMsg] = useState("")
  const [stopReason, setStopReason] = useState<CleanerStopReason | null>(null)
  const [todayCount, setTodayCount] = useState(0)

  const pausedRef = useRef(false)
  const runRef = useRef<RunToken>({ aborted: true })
  const loadRef = useRef<RunToken>({ aborted: true })

  // Leaving the tool stops the run and the list loading
  useEffect(
    () => () => {
      runRef.current.aborted = true
      loadRef.current.aborted = true
    },
    []
  )

  // follow the list the user opens on the page (main / Archived chats)
  useEffect(() => {
    const id = setInterval(() => {
      const next = readView()
      setView((prev) => (prev.onMessagesPage === next.onMessagesPage && prev.archived === next.archived ? prev : next))
    }, 1000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    getCleanerConfig().then((c) => {
      cachedConfig = c
      setConfigState(c)
    })
  }, [])

  useEffect(() => {
    if (profile?.uid) getCleanerTodayCount(profile.uid).then(setTodayCount)
  }, [profile?.uid, runState])

  /** Accepts a value or an updater (`prev => …`) so async callers never write back a stale config */
  const setConfig = useCallback((next: CleanerConfig | ((prev: CleanerConfig) => CleanerConfig)) => {
    setConfigState((prev) => {
      const value = typeof next === "function" ? (prev ? next(prev) : prev) : next
      if (value && value !== prev) {
        cachedConfig = value
        saveCleanerConfig(value)
      }
      return value
    })
  }, [])

  /** Loads the chats: the API list, plus the Messenger page's list (encrypted chats) when it is open */
  const loadThreads = useCallback(async () => {
    const uid = profile?.uid
    if (!uid) return
    loadRef.current.aborted = true
    const token: RunToken = { aborted: false }
    loadRef.current = token
    const live = () => loadRef.current === token
    const shouldStop = () => token.aborted
    let failed = false
    const onError = () => void (failed = true)
    setLoadError(false)
    setLoading(t("message_cleaner_loading_api", { count: 0 }))
    const fallbacks = {
      participant: t("download_messages_tool_default_participant_name"),
      oneToOne: t("download_messages_tool_type_personal"),
      group: t("download_messages_tool_type_group")
    }
    const onProgress = (n: number) => live() && setLoading(t("message_cleaner_loading_api", { count: n }))
    // a failing page keeps what was read so far, and the list says it may be incomplete
    const inbox = await fetchAllMessageThreads(uid, fallbacks, { onProgress, shouldStop, onError }).catch(() => {
      failed = true
      return [] as CleanerThread[]
    })
    // archived chats too, so they keep their real names and can be deleted from the Archived view
    const archived = await fetchAllMessageThreads(uid, fallbacks, {
      tag: "ARCHIVED",
      onProgress: (n) => onProgress(inbox.length + n),
      shouldStop,
      onError
    }).catch(() => {
      failed = true
      return [] as CleanerThread[]
    })
    const inboxIds = new Set(inbox.map((i) => i.id))
    const api = [...inbox, ...archived.filter((a) => !inboxIds.has(a.id))]
    let page: CleanerThread[] = []
    const skipPage = isMessagesPage() && document.hidden
    if (!token.aborted && isMessagesPage() && !document.hidden) {
      if (live()) setLoading(t("message_cleaner_loading_page", { count: 0 }))
      page =
        (await scanChatList({
          isAborted: shouldStop,
          onProgress: (n) => live() && setLoading(t("message_cleaner_loading_page", { count: n }))
        })) ?? []
    }
    if (!live()) return
    setThreads(mergeThreadLists(api, page))
    setLoadError(failed)
    setPageSkipped(skipPage)
    setLoading(null)
  }, [profile?.uid, t])

  const run = useCallback(
    async (cfg: CleanerConfig, targets: CleanerThread[]) => {
      const uid = profile?.uid
      if (!uid || !targets.length) return

      runRef.current.aborted = true
      const token: RunToken = { aborted: false }
      runRef.current = token
      pausedRef.current = false
      const live = () => runRef.current === token
      const signals = { isAborted: () => token.aborted, isPaused: () => pausedRef.current }
      const viewer = { uid, name: profile?.name }

      setRunState("running")
      setLogs([])
      setStopReason(null)
      let today = await getCleanerTodayCount(uid)
      let ok = 0
      let failed = 0
      let consecutiveFails = 0
      let reason: CleanerStopReason = "completed"
      setProgress({ done: 0, total: targets.length, ok, failed, today })

      const pushLog = (log: Omit<CleanerLog, "ts" | "action">) =>
        live() && setLogs((prev) => [{ ts: Date.now(), action: cfg.action, ...log }, ...prev])

      if (!isMessagesPage()) {
        setStopReason("need_messages_page")
        setRunState("done")
        return
      }

      for (let i = 0; i < targets.length && !token.aborted; i++) {
        if (!(await waitWhilePaused(signals))) break
        if (cfg.safety.dailyCap > 0 && today >= cfg.safety.dailyCap) {
          reason = "daily_cap"
          break
        }
        const thread = targets[i]
        const name = thread.name || thread.id

        // 1. backup first: if it cannot be saved, the chat is left alone
        let backedUp = false
        if (cfg.backup) {
          if (thread.e2ee) {
            pushLog({ threadId: thread.id, threadName: name, ok: false, backedUp, msg: t("message_cleaner_log_e2ee_no_backup") })
            failed++
            if (live()) setProgress((p) => ({ ...p, done: i + 1, failed }))
            continue
          }
          if (live()) setStatusMsg(t("message_cleaner_status_backup", { name }))
          const fetched = await fetchThreadMessagesChecked(uid, {
            threadId: thread.id,
            limit: BACKUP_MESSAGE_LIMIT,
            shouldStop: () => token.aborted
          }).catch(() => null)
          if (token.aborted) break
          const messages = fetched?.messages ?? []
          // only a backup holding every message allows the chat to be removed
          if (!fetched?.complete || !messages.length) {
            const msg =
              fetched?.reason === "limit"
                ? t("message_cleaner_log_backup_too_large")
                : messages.length
                  ? t("message_cleaner_log_backup_incomplete")
                  : t("message_cleaner_log_backup_failed")
            pushLog({ threadId: thread.id, threadName: name, ok: false, backedUp, msg })
            failed++
            consecutiveFails++
            if (live()) setProgress((p) => ({ ...p, done: i + 1, failed }))
            if (consecutiveFails >= Math.max(1, cfg.safety.maxConsecutiveFails)) {
              reason = "too_many_fails"
              break
            }
            continue
          }
          // the chat is only touched once Chrome confirms the file is saved
          if (live()) setStatusMsg(t("message_cleaner_status_saving", { name }))
          const saveError = await saveConversationFileConfirmed(thread, messages, viewer, t).then(
            () => null,
            (e: unknown) => (e instanceof Error ? e.message : "error")
          )
          if (token.aborted) break
          if (saveError) {
            const msg = saveError === BACKUP_TOO_LARGE ? t("message_cleaner_log_backup_too_large") : t("message_cleaner_log_backup_not_saved")
            pushLog({ threadId: thread.id, threadName: name, ok: false, backedUp, msg })
            failed++
            consecutiveFails++
            if (live()) setProgress((p) => ({ ...p, done: i + 1, failed }))
            if (consecutiveFails >= Math.max(1, cfg.safety.maxConsecutiveFails)) {
              reason = "too_many_fails"
              break
            }
            continue
          }
          backedUp = true
          // a pause pressed during the backup holds before the chat is touched
          if (!(await waitWhilePaused(signals))) break
        }

        // 2. archive / delete through the chat's menu (waits while the tab is hidden)
        if (live()) setStatusMsg(t(`message_cleaner_status_${cfg.action}`, { name }))
        let res = await actOnChat(thread.id, cfg.action, signals.isAborted)
        // wait (not a failure) while the tab is hidden or Facebook asks for the chats PIN
        while ((res.kind === "tab_hidden" || res.kind === "pin_required") && !token.aborted) {
          if (res.kind === "tab_hidden") {
            if (live()) setStatusMsg(t("message_cleaner_status_wait_visible"))
            await waitForVisibleTab(signals)
          } else {
            if (live()) setStatusMsg(t("message_cleaner_status_wait_pin"))
            while (pinDialogOpen() && !token.aborted) await delay(1500)
          }
          if (token.aborted) break
          res = await actOnChat(thread.id, cfg.action, signals.isAborted)
        }

        if (res.kind === "done") {
          ok++
          consecutiveFails = 0
          today = await addCleanerTodayCount(uid, 1)
          await addCleanerHistory({ ts: Date.now(), threadId: thread.id, threadName: name, action: cfg.action, backedUp })
          pushLog({ threadId: thread.id, threadName: name, ok: true, backedUp, msg: t(`message_cleaner_log_${cfg.action}_ok`) })
          if (live()) {
            // an archived chat stays in the list (it can still be deleted from the Archived view)
            setThreads((prev) =>
              cfg.action === "archive" ? prev.map((x) => (x.id === thread.id ? { ...x, archived: true } : x)) : prev.filter((x) => x.id !== thread.id)
            )
            setSelected((prev) => {
              const next = new Set(prev)
              next.delete(thread.id)
              return next
            })
          }
        } else if (res.kind !== "tab_hidden" && res.kind !== "pin_required") {
          failed++
          consecutiveFails++
          const msg = res.kind === "not_found" ? t("message_cleaner_dom_not_found") : t(`message_cleaner_dom_${res.msg}`, { defaultValue: res.msg })
          pushLog({ threadId: thread.id, threadName: name, ok: false, backedUp, msg })
        }
        if (live()) setProgress({ done: i + 1, total: targets.length, ok, failed, today })
        if (token.aborted) break
        if (consecutiveFails >= Math.max(1, cfg.safety.maxConsecutiveFails)) {
          reason = "too_many_fails"
          break
        }
        if (i < targets.length - 1) {
          const waited = await waitWithCountdown(randomInt(cfg.safety.delayMin, cfg.safety.delayMax) * 1000, signals, (left) => {
            if (live() && left !== null) setStatusMsg(t("message_cleaner_status_next", { seconds: left }))
          })
          if (!waited) break
        }
      }

      if (!live()) return
      setStatusMsg("")
      setStopReason(token.aborted ? "stopped" : reason)
      setRunState("done")
    },
    [profile?.uid, profile?.name, t]
  )

  const pause = useCallback(() => {
    pausedRef.current = true
    setRunState("paused")
  }, [])
  const resume = useCallback(() => {
    pausedRef.current = false
    setRunState("running")
  }, [])
  const stop = useCallback(() => {
    runRef.current.aborted = true
    pausedRef.current = false
    setRunState("done")
    setStopReason("stopped")
    setStatusMsg("")
  }, [])
  const reset = useCallback(() => {
    runRef.current.aborted = true
    runRef.current = { aborted: true }
    pausedRef.current = false
    setRunState("idle")
    setLogs([])
    setProgress(EMPTY_PROGRESS)
    setStopReason(null)
    setStatusMsg("")
  }, [])

  return {
    config,
    setConfig,
    threads,
    loading,
    loadError,
    pageSkipped,
    loadThreads,
    view,
    selected,
    setSelected,
    todayCount,
    runState,
    progress,
    logs,
    statusMsg,
    stopReason,
    run,
    pause,
    resume,
    stop,
    reset
  }
}
