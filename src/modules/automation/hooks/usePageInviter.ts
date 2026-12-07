import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { EStorageKey } from "src/constants/enum"
import {
  fetchCandidates,
  clearInvitableCache,
  fetchInvitableFriends,
  resolveInviteeText,
  sendInvitesApi
} from "src/modules/automation/services/page-inviter.service"
import {
  addRunSummary,
  addTodayCount,
  getConfig,
  getPageHistory,
  getTemplates,
  getTodayCount,
  markInvited,
  LAST_INVITED_LIST_ID,
  pageKey,
  saveConfig,
  saveList
} from "src/modules/automation/services/page-inviter-storage.service"
import type {
  CapturedInviteTemplate,
  InviteCandidate,
  InviteLog,
  InviteTargetPage,
  PageInviterConfig,
  PageInviterProgress,
  PageInviterRunState,
  PageStopReason
} from "src/modules/automation/types/page-inviter.types"
import { inviteBatchDom } from "src/modules/automation/utils/page-invite-dom.util"
import {
  filterCandidates,
  isOnPage,
  nameAllowed,
  parseInviteeTokens,
  parseUidList
} from "src/modules/automation/utils/page-inviter.util"
import { pickTemplate } from "src/modules/automation/utils/page-invite-template.util"
import { chromeUtils } from "src/utils/chrome.util"
import { delay, randomInt } from "src/utils/common.util"
import { useFacebook } from "src/modules/facebook/hooks/useFacebookSession"

const EMPTY_PROGRESS: PageInviterProgress = {
  pageIndex: 0,
  pageTotal: 0,
  pageSent: 0,
  pageTarget: null,
  sent: 0,
  failedBatches: 0,
  today: 0
}

interface RunToken {
  aborted: boolean
}

/** Engine a Page will use, or why it cannot run. */
export function resolveEngine(
  config: PageInviterConfig,
  page: InviteTargetPage
): "api" | "dom" | "need_template" | "need_open_page" {
  const onPage = isOnPage(location.href, page)
  // A picked uid list can only be honoured by the api engine (the dialog shows names, not uids)
  if (config.audience.source === "list") return page.id ? "api" : "need_template"
  if (config.engine === "api") return page.id ? "api" : "need_template"
  if (config.engine === "dom") return onPage ? "dom" : "need_open_page"
  if (page.id) return "api"
  return onPage ? "dom" : "need_open_page"
}

/**
 * The on-page engine only sees names: it can stand in for the api engine only
 * when nothing in the audience is uid-based (picked people, never-invite uids)
 * or needs data the dialog lacks (gender).
 */
export const domCanHonour = (audience: PageInviterConfig["audience"]) =>
  audience.source === "all" && parseUidList(audience.excludeUids).length === 0 && audience.gender === "all"

/** Last config read in this page: reopening the tool renders at once instead of flashing a spinner */
let cachedConfig: PageInviterConfig | null = null

export function usePageInviter() {
  const { t } = useTranslation()
  const { profile } = useFacebook()

  const [config, setConfigState] = useState<PageInviterConfig | null>(cachedConfig)
  const [templates, setTemplates] = useState<CapturedInviteTemplate[]>([])
  const [runState, setRunState] = useState<PageInviterRunState>("idle")
  const [progress, setProgress] = useState<PageInviterProgress>(EMPTY_PROGRESS)
  const [logs, setLogs] = useState<InviteLog[]>([])
  const [statusMsg, setStatusMsg] = useState("")
  const [countdown, setCountdown] = useState<number | null>(null)
  const [stopReason, setStopReason] = useState<PageStopReason | null>(null)
  const [todayCount, setTodayCount] = useState(0)

  const pausedRef = useRef(false)
  const runRef = useRef<RunToken>({ aborted: true })

  // Leaving the tool stops the run
  useEffect(() => () => void (runRef.current.aborted = true), [])

  useEffect(() => {
    getConfig().then((c) => {
      cachedConfig = c
      setConfigState(c)
    })
    getTemplates().then(setTemplates)
    // A template learnt while the tool is open is used at once
    return chromeUtils.onStorageChange<CapturedInviteTemplate[]>(EStorageKey.PAGE_INVITER_TEMPLATES, (v) => setTemplates(v ?? []))
  }, [])

  useEffect(() => {
    if (profile?.uid) getTodayCount(profile.uid).then(setTodayCount)
  }, [profile?.uid, runState])

  /** Accepts a value or an updater: async callers use `prev => …` so they never write back a stale config */
  const setConfig = useCallback(
    (next: PageInviterConfig | ((prev: PageInviterConfig) => PageInviterConfig)) => {
      setConfigState((prev) => {
        const value = typeof next === "function" ? (prev ? next(prev) : prev) : next
        if (value && value !== prev) {
          cachedConfig = value
          saveConfig(value)
        }
        return value
      })
    },
    []
  )

  const template = pickTemplate(templates)

  const run = useCallback(
    async (cfg: PageInviterConfig) => {
      const uid = profile?.uid
      if (!uid || !cfg.pages.length) return

      runRef.current.aborted = true
      const token: RunToken = { aborted: false }
      runRef.current = token
      pausedRef.current = false
      const aborted = () => token.aborted
      /** false once Back / a new run replaced this run: it must not write into their UI */
      const live = () => runRef.current === token

      const waitIfPaused = async () => {
        while (pausedRef.current && !token.aborted) await delay(200)
        return !token.aborted
      }
      /**
       * Waits `ms` with a visible countdown. Measured against a deadline, not by
       * adding 1 s ticks: Chrome slows timers in background tabs, and counted
       * ticks would stretch a 45 s pause into minutes. Paused time is added back.
       */
      const sleep = async (ms: number, label: string) => {
        let deadline = Date.now() + ms
        while (!token.aborted) {
          if (pausedRef.current) {
            const pausedAt = Date.now()
            setCountdown(null)
            while (pausedRef.current && !token.aborted) await delay(200)
            deadline += Date.now() - pausedAt
            continue
          }
          const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
          if (live()) {
            setCountdown(left)
            setStatusMsg(t("page_inviter_status_countdown", { label, seconds: left }))
          }
          if (left === 0) break
          await delay(Math.min(1000, deadline - Date.now()))
        }
        setCountdown(null)
        return !token.aborted
      }

      const { safety } = cfg
      const audience = { ...cfg.audience }
      let audienceChanged = false
      setRunState("running")
      setLogs([])
      setStopReason(null)

      // Username links left in the uid boxes: convert them before filtering
      for (const field of ["includeUids", "excludeUids"] as const) {
        if (!parseInviteeTokens(audience[field]).usernames.length) continue
        setStatusMsg(t("page_inviter_uid_resolve"))
        const res = await resolveInviteeText(audience[field])
        audience[field] = res.text
        audienceChanged = true
        const note = (msg: string, ok: boolean) =>
          setLogs((prev) => [{ ts: Date.now(), pageId: "", pageName: "", invitees: [], ok, engine: "api", msg }, ...prev])
        if (res.resolved) note(t("page_inviter_log_uids_resolved", { count: res.resolved }), true)
        if (res.failed.length) note(t("page_inviter_log_uids_unresolved", { list: res.failed.join(", ") }), false)
      }
      if (audienceChanged) {
        const next = { ...cfg, audience }
        cachedConfig = next
        setConfigState(next)
        saveConfig(next)
      }
      if (token.aborted) return
      let today = await getTodayCount(uid)
      let sent = 0
      let failedBatches = 0
      setProgress({ ...EMPTY_PROGRESS, pageTotal: cfg.pages.length, today })

      let friends: InviteCandidate[] | null = null
      /** People invited in this run (api sends: uid + name), saved as "last invited" */
      const runInvited = new Map<string, InviteCandidate>()
      let runReason: PageStopReason = "completed"

      for (let pi = 0; pi < cfg.pages.length && !token.aborted; pi++) {
        const page = cfg.pages[pi]
        const key = pageKey(page)
        setProgress((p) => ({ ...p, pageIndex: pi, pageSent: 0, pageTarget: null }))

        let engine = resolveEngine(cfg, page)
        const pushLog = (log: Omit<InviteLog, "ts" | "pageId" | "pageName">) =>
          live() &&
          setLogs((prev) => [
            { ts: Date.now(), pageId: page.id, pageName: page.name, ...log },
            ...prev
          ])

        if (engine === "need_template" || engine === "need_open_page") {
          pushLog({
            invitees: [],
            ok: false,
            engine: "dom",
            msg: t(`page_inviter_skip_${engine}`)
          })
          continue
        }

        const history = await getPageHistory(key)
        let queue: InviteCandidate[] = []
        if (engine === "api") {
          const loadAllFriends = async () => {
            if (!friends) {
              setStatusMsg(t("page_inviter_status_loading_friends"))
              friends = await fetchCandidates(uid, (n) =>
                setStatusMsg(t("page_inviter_status_loading_friends_count", { count: n }))
              )
            }
            return friends
          }

          // Facebook's own list: only friends not invited yet and not following
          setStatusMsg(t("page_inviter_status_loading_invitable", { page: page.name }))
          const invitable = await fetchInvitableFriends(page.id)
          if (token.aborted) break
          if (invitable && !invitable.canInvite) {
            pushLog({ invitees: [], ok: false, engine, msg: t("page_inviter_reason_not_allowed") })
            await addRunSummary(key, { ts: Date.now(), pageId: page.id, pageName: page.name, engine, sent: 0, reason: "not_allowed" })
            continue
          }
          let pool: InviteCandidate[]
          if (invitable) {
            pool = invitable.friends
            // the dialog list has no gender: borrow it from the friends list
            if (audience.gender !== "all") {
              const genders = new Map((await loadAllFriends()).map((f) => [f.id, f.gender]))
              pool = pool.map((f) => ({ ...f, gender: genders.get(f.id) ?? "Other" }))
            }
          } else {
            pushLog({ invitees: [], ok: true, engine, msg: t("page_inviter_log_invitable_fallback") })
            pool = await loadAllFriends()
          }
          if (token.aborted) break
          queue = filterCandidates(pool, audience, history.invited)
          if (!queue.length) {
            pushLog({ invitees: [], ok: true, engine, msg: t("page_inviter_reason_exhausted") })
            await addRunSummary(key, { ts: Date.now(), pageId: page.id, pageName: page.name, engine, sent: 0, reason: "exhausted" })
            continue
          }
        }

        let pageSent = 0
        // how many this Page should get, for the progress bar (unknown for the dom engine without a cap)
        const target = engine === "api" ? queue.length : 0
        const capped = safety.perPageCap > 0 ? (target ? Math.min(target, safety.perPageCap) : safety.perPageCap) : target
        setProgress((p) => ({ ...p, pageTarget: capped || null }))
        let batches = 0
        let consecutiveFails = 0
        let reason: PageStopReason = "completed"

        while (!token.aborted) {
          if (!(await waitIfPaused())) break
          if (safety.dailyCap > 0 && today >= safety.dailyCap) {
            reason = "daily_cap"
            break
          }
          if (safety.perPageCap > 0 && pageSent >= safety.perPageCap) {
            reason = "page_cap"
            break
          }
          const room = Math.min(
            safety.batchSize,
            safety.dailyCap > 0 ? safety.dailyCap - today : Infinity,
            safety.perPageCap > 0 ? safety.perPageCap - pageSent : Infinity
          )

          if (live()) setStatusMsg(t("page_inviter_status_sending", { page: page.name, engine: engine.toUpperCase() }))
          let ok = false
          let blocked = false
          let msg = ""
          let invitedKeys: string[] = []
          let invitedLabels: string[] = []

          if (engine === "api") {
            const batch = queue.splice(0, room)
            if (!batch.length) {
              reason = "exhausted"
              break
            }
            const res = await sendInvitesApi(template, page.id, batch.map((c) => c.id))
            ok = res.ok
            blocked = res.blocked
            msg = res.msg
            if (ok) {
              // trust Facebook's list of invited people when it returns one
              const confirmed = res.invitedIds?.length ? new Set(res.invitedIds) : null
              const done = confirmed ? batch.filter((c) => confirmed.has(c.id)) : batch
              invitedKeys = done.map((c) => c.id)
              invitedLabels = done.map((c) => c.name)
              done.forEach((c) => runInvited.set(c.id, c))
              if (!done.length) {
                ok = false
                msg = t("page_inviter_log_none_confirmed")
              }
            } else if (!blocked) {
              // put them back so another engine / attempt can try them
              queue.unshift(...batch)
            }
          } else {
            let res = await inviteBatchDom({
              batchSize: room,
              allow: (name) => nameAllowed(name, audience, history.invited),
              isAborted: aborted,
              onStatus: (name) => live() && setStatusMsg(t("page_inviter_status_ticked", { name }))
            })
            if (res.kind === "exhausted") {
              reason = "exhausted"
              break
            }
            if (res.kind === "error" && res.msg === "tab_hidden") {
              // wait for the user to bring the tab back, then retry (not a failure)
              if (live()) setStatusMsg(t("page_inviter_status_wait_visible"))
              while (document.hidden && !token.aborted) await delay(1000)
              continue
            }
            if (res.kind === "error" && res.msg === "send_not_confirmed" && res.names?.length && page.id) {
              // the dialog did not react: ask Facebook whom it still lists as invitable
              const fresh = await fetchInvitableFriends(page.id)
              if (fresh) {
                const stillInvitable = new Set(fresh.friends.map((f) => f.name))
                const gone = res.names.filter((n) => !stillInvitable.has(n))
                if (gone.length) res = { kind: "sent", names: gone }
              }
            }
            ok = res.kind === "sent"
            blocked = res.kind === "blocked"
            msg = res.kind === "sent" ? "OK" : res.kind === "blocked" ? res.msg : t(`page_inviter_dom_${res.msg}`, { defaultValue: res.msg })
            if (res.kind === "sent") {
              invitedLabels = res.names
              invitedKeys = res.names.map((n) => `name:${n}`)
            }
          }
          // a send that finished is recorded even if Stop was pressed meanwhile:
          // the invites went out and must count toward caps and history
          if (token.aborted && !ok) break

          batches++
          if (ok) {
            consecutiveFails = 0
            pageSent += invitedKeys.length
            sent += invitedKeys.length
            invitedKeys.forEach((k) => (history.invited[k] = Date.now()))
            await markInvited(key, invitedKeys)
            today = await addTodayCount(uid, invitedKeys.length)
          } else {
            consecutiveFails++
            failedBatches++
          }
          pushLog({ invitees: invitedLabels, ok, engine, msg: ok ? t("page_inviter_log_sent", { count: invitedKeys.length }) : msg })
          if (live()) setProgress((p) => ({ ...p, pageIndex: pi, pageTotal: cfg.pages.length, sent, failedBatches, today, pageSent }))
          if (token.aborted) break

          if (blocked) {
            reason = "blocked"
            break
          }
          if (consecutiveFails >= Math.max(1, safety.maxConsecutiveFails)) {
            // auto: a stale api template falls back to the dialog when the Page is open
            if (cfg.engine === "auto" && engine === "api" && isOnPage(location.href, page)) {
              if (domCanHonour(audience)) {
                engine = "dom"
                consecutiveFails = 0
                pushLog({ invitees: [], ok: false, engine: "dom", msg: t("page_inviter_log_fallback_dom") })
                continue
              }
              // switching would ignore the picked people / uid filters and invite anyone
              pushLog({ invitees: [], ok: false, engine, msg: t("page_inviter_log_no_fallback") })
            }
            reason = "too_many_fails"
            break
          }

          // Nothing left or a cap reached: finish now instead of waiting a delay first
          if (engine === "api" && ok && queue.length === 0) {
            reason = "exhausted"
            break
          }
          if (safety.perPageCap > 0 && pageSent >= safety.perPageCap) {
            reason = "page_cap"
            break
          }
          if (safety.dailyCap > 0 && today >= safety.dailyCap) {
            reason = "daily_cap"
            break
          }

          if (safety.restAfterBatches > 0 && safety.restMinutes > 0 && batches % safety.restAfterBatches === 0) {
            if (!(await sleep(safety.restMinutes * 60000, t("page_inviter_label_rest")))) break
          } else if (!(await sleep(randomInt(safety.delayMin, safety.delayMax) * 1000, t("page_inviter_label_delay")))) {
            break
          }
        }

        if (token.aborted) reason = "stopped"
        await addRunSummary(key, {
          ts: Date.now(),
          pageId: page.id,
          pageName: page.name,
          engine: engine as "api" | "dom",
          sent: pageSent,
          reason
        })
        pushLog({ invitees: [], ok: reason !== "blocked" && reason !== "too_many_fails", engine: engine as "api" | "dom", msg: t(`page_inviter_reason_${reason}`) })

        // Limits of the account stop the whole queue, not just this Page
        if (reason === "daily_cap" || reason === "blocked") {
          runReason = reason
          break
        }
        // rest before the next Page that will really send (skipped Pages need no pause)
        const nextRunnable = cfg.pages
          .slice(pi + 1)
          .some((p) => ["api", "dom"].includes(resolveEngine({ ...cfg, audience }, p)))
        if (nextRunnable && !token.aborted) {
          if (!(await sleep(randomInt(safety.delayMin, safety.delayMax) * 1000, t("page_inviter_label_next_page")))) break
        }
      }

      // the people just invited must disappear from the picker's list
      clearInvitableCache()

      // Reusable for the next run or for other Pages, even after a manual stop
      if (runInvited.size) {
        await saveList({
          id: LAST_INVITED_LIST_ID,
          name: t("page_inviter_list_last_invited"),
          people: Array.from(runInvited.values()),
          updatedAt: Date.now(),
          auto: true
        })
      }

      if (runRef.current !== token) return
      setStatusMsg("")
      setCountdown(null)
      setStopReason(token.aborted ? "stopped" : runReason)
      // stay on the summary (log + CSV) until the user goes back
      setRunState("done")
    },
    [profile?.uid, template, t]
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
    setCountdown(null)
    setStatusMsg("")
  }, [])
  const reset = useCallback(() => {
    runRef.current.aborted = true
    // detach the old run: whatever it still finishes no longer reaches this screen
    runRef.current = { aborted: true }
    pausedRef.current = false
    setRunState("idle")
    setLogs([])
    setProgress(EMPTY_PROGRESS)
    setStopReason(null)
    setCountdown(null)
    setStatusMsg("")
  }, [])

  return {
    config,
    setConfig,
    templates,
    template,
    todayCount,
    runState,
    progress,
    logs,
    statusMsg,
    countdown,
    stopReason,
    run,
    pause,
    resume,
    stop,
    reset
  }
}
