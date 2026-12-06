import { useCallback, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { useFacebook } from "src/modules/facebook/hooks/useFacebookSession"
import feedFocusStorage, {
  DEFAULT_FEED_FOCUS
} from "src/modules/feed-focus/services/feed-focus-storage.service"
import feedFocusSync from "src/modules/feed-focus/services/feed-focus-sync.service"
import type {
  FeedFocusListKey,
  FeedFocusLog,
  FeedFocusSettings
} from "src/modules/feed-focus/types/feed-focus.types"
import { exportToJson } from "src/utils/export.util"

/** Feed Focus settings for the sidebar: live from storage, with sync / tick / import / export actions. */
export interface SetupStep {
  status: "waiting" | "running" | "done" | "error"
  count?: number
  error?: string
}

export function useFeedFocus() {
  const { t } = useTranslation()
  const { profile } = useFacebook()
  const [settings, setSettings] =
    useState<FeedFocusSettings>(DEFAULT_FEED_FOCUS)
  const [hiddenToday, setHiddenToday] = useState(0)
  const [log, setLog] = useState<FeedFocusLog>({})
  const [syncing, setSyncing] = useState<{
    list: FeedFocusListKey
    count: number
  } | null>(null)

  useEffect(() => {
    void feedFocusStorage.getSettings().then(setSettings)
    const loadLog = () => void feedFocusStorage.getHiddenLog().then(setLog)
    void feedFocusStorage.getTodayStats().then((s) => setHiddenToday(s.hidden))
    loadLog()
    const stopSettings = feedFocusStorage.onSettingsChanged(setSettings)
    const stopLog = feedFocusStorage.onHiddenChanged((today) => {
      setHiddenToday(today)
      loadLog()
    })
    return () => {
      stopSettings()
      stopLog()
    }
  }, [])

  const update = useCallback(
    (change: (s: FeedFocusSettings) => FeedFocusSettings) =>
      feedFocusStorage.updateSettings(change).then(setSettings),
    []
  )

  const setOption = useCallback(
    (
      key: "enabled" | "filterStories" | "showOwnPosts" | "showStatusBar",
      value: boolean
    ) => update((s) => ({ ...s, [key]: value })),
    [update]
  )

  /** Following / groups can be switched off as sources without losing their lists. */
  const setSource = useCallback(
    (key: "groups" | "pages", value: boolean) =>
      update((s) => ({ ...s, sources: { ...s.sources, [key]: value } })),
    [update]
  )

  const setAllowed = useCallback(
    (list: FeedFocusListKey, ids: string[], allowed: boolean) => {
      const set = new Set(ids)
      return update((s) => ({
        ...s,
        [list]: s[list].map((e) => (set.has(e.id) ? { ...e, allowed } : e))
      }))
    },
    [update]
  )

  /**
   * Loads one list from the account and merges it (ticks kept). Resolves to the
   * number of entries, or throws. `quiet` skips the toasts (used by quick start).
   */
  const sync = useCallback(
    async (list: FeedFocusListKey, quiet = false): Promise<number> => {
      if (!profile?.uid) throw new Error(t("feed_focus_need_login"))
      setSyncing({ list, count: 0 })
      const onProgress = (count: number) => setSyncing({ list, count })
      try {
        const fresh =
          list === "friends"
            ? await feedFocusSync.fetchFriendEntries(profile.uid, onProgress)
            : list === "groups"
              ? await feedFocusSync.fetchGroupEntries(
                  {
                    uid: profile.uid,
                    name: profile.name,
                    avatar: profile.avatar
                  },
                  onProgress
                )
              : await feedFocusSync.fetchFollowingEntries(
                  profile.uid,
                  onProgress
                )
        await update((s) => ({
          ...s,
          [list]: feedFocusSync.mergeEntries(s[list], fresh),
          syncedAt: { ...s.syncedAt, [list]: new Date().toISOString() }
        }))
        if (!quiet)
          toast.success(t("feed_focus_sync_done", { count: fresh.length }))
        return fresh.length
      } catch (e) {
        if (!quiet)
          toast.error(t("feed_focus_sync_failed"), {
            description: e instanceof Error ? e.message : String(e)
          })
        throw e
      } finally {
        setSyncing(null)
      }
    },
    [profile, t, update]
  )

  const [setup, setSetup] = useState<Record<
    FeedFocusListKey,
    SetupStep
  > | null>(null)

  /**
   * One-click first run: loads friends, following and groups one after the
   * other (showing each step), then switches the filter on. Following / groups
   * failing does not block; friends are required.
   */
  const quickStart = useCallback(async () => {
    const steps: Record<FeedFocusListKey, SetupStep> = {
      friends: { status: "waiting" },
      pages: { status: "waiting" },
      groups: { status: "waiting" }
    }
    const show = () => setSetup({ ...steps })
    show()
    for (const list of ["friends", "pages", "groups"] as const) {
      steps[list] = { status: "running" }
      show()
      try {
        steps[list] = { status: "done", count: await sync(list, true) }
      } catch (e) {
        steps[list] = {
          status: "error",
          error: e instanceof Error ? e.message : String(e)
        }
      }
      show()
    }
    if (steps.friends.status === "done" && (steps.friends.count ?? 0) > 0) {
      await update((s) => ({ ...s, enabled: true }))
      return true
    }
    return false
  }, [sync, update])

  /** Re-runs only a step that failed during quick start. */
  const retryStep = useCallback(
    async (list: FeedFocusListKey) => {
      setSetup((cur) => (cur ? { ...cur, [list]: { status: "running" } } : cur))
      try {
        const count = await sync(list, true)
        setSetup((cur) =>
          cur ? { ...cur, [list]: { status: "done", count } } : cur
        )
        if (list === "friends" && count > 0)
          await update((s) => ({ ...s, enabled: true }))
      } catch (e) {
        setSetup((cur) =>
          cur
            ? {
                ...cur,
                [list]: {
                  status: "error",
                  error: e instanceof Error ? e.message : String(e)
                }
              }
            : cur
        )
      }
    },
    [sync, update]
  )

  const exportSettings = useCallback(() => {
    exportToJson(
      feedFocusStorage.toExportJson(settings),
      `bluemaster-feed-focus-${Date.now()}.json`
    )
  }, [settings])

  const importSettings = useCallback(
    async (file: File) => {
      try {
        const imported = feedFocusStorage.fromExportJson(await file.text())
        await update((s) => ({ ...s, ...imported }))
        toast.success(t("feed_focus_import_done"))
      } catch (e) {
        toast.error(t("feed_focus_import_failed"), {
          description: e instanceof Error ? e.message : String(e)
        })
      }
    },
    [t, update]
  )

  return {
    settings,
    hiddenToday,
    log,
    syncing,
    setOption,
    setSource,
    setAllowed,
    sync: (list: FeedFocusListKey) => sync(list).catch(() => undefined),
    setup,
    quickStart,
    retryStep,
    exportSettings,
    importSettings
  }
}
