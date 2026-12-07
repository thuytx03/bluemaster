import { create } from "zustand"

import { ESocialProvider, EStorageKey } from "src/constants/enum"
import { chromeUtils } from "src/utils/chrome.util"
import {
  IBulkDownloadProcess,
  ISingleDownloadProcess
} from "src/modules/download/types/download.types"

type TBulkProcessState = Record<ESocialProvider, IBulkDownloadProcess[]>

interface IPersistedHistory {
  bulkProcesses: TBulkProcessState
  singleProcesses: ISingleDownloadProcess[]
  /** process id -> id of the tab running it */
  owners?: Record<string, string>
  /** tab id -> last time that tab saved the history (a live tab saves at least every HEARTBEAT_MS) */
  heartbeats?: Record<string, number>
}

/** Keep the history bounded so storage never grows unbounded */
const MAX_HISTORY_PER_LIST = 100
const HEARTBEAT_MS = 30_000
/** A RUNNING job whose tab has not saved for this long belongs to a closed tab */
const STALE_MS = 2 * 60_000

/**
 * Every facebook.com tab has its own copy of this store over one shared storage
 * key. Each tab is authoritative only for the jobs it started (`ownIds`); the
 * other jobs come from storage, so saving merges by id instead of overwriting.
 */
const TAB_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
const ownIds = new Set<string>()
const removedIds = new Set<string>()
/** Set while applying another tab's save, so it is not saved back */
let applyingRemote = false

type TProcess = { id: string; status: string }

/** This tab's own jobs win; everything else is taken from `stored`; removed ids are dropped. */
const mergeList = <T extends TProcess>(local: T[], stored: T[]): T[] => {
  const own = new Map(local.filter((p) => ownIds.has(p.id)).map((p) => [p.id, p]))
  const storedIds = new Set(stored.map((p) => p.id))
  const merged = [...own.values()].filter((p) => !storedIds.has(p.id))
  for (const p of stored) {
    if (!removedIds.has(p.id)) merged.push(own.get(p.id) ?? p)
  }
  return merged.slice(0, MAX_HISTORY_PER_LIST)
}

const mergeBulk = (local: TBulkProcessState, stored: Partial<TBulkProcessState> = {}) =>
  Object.fromEntries(
    [...new Set([...Object.keys(local), ...Object.keys(stored)])].map((k) => [
      k,
      mergeList(local[k as ESocialProvider] ?? [], stored[k as ESocialProvider] ?? [])
    ])
  ) as TBulkProcessState

interface IDownloadProcessStore {
  bulkProcesses: TBulkProcessState
  singleProcesses: ISingleDownloadProcess[]

  addBulkProcess: (provider: ESocialProvider, process: IBulkDownloadProcess) => void
  removeBulkProcess: (provider: ESocialProvider, processId: string) => void
  updateBulkProcess: (
    provider: ESocialProvider,
    processId: string,
    payload: Partial<IBulkDownloadProcess>
  ) => void
  getBulkProcessesBySocial: (provider: ESocialProvider) => IBulkDownloadProcess[]

  addSingleProcess: (process: ISingleDownloadProcess) => void
  removeSingleProcess: (processId: string) => void
  updateSingleProcess: (processId: string, payload: Partial<ISingleDownloadProcess>) => void
  clearFinishedProcesses: () => void
  /** Load the persisted history (once, at startup) */
  hydrate: () => Promise<void>
  hydrated: boolean
}

const useDownloadProcesses = create<IDownloadProcessStore>((set, get) => ({
  bulkProcesses: {
    [ESocialProvider.FACEBOOK]: []
  },
  singleProcesses: [],
  hydrated: false,

  addBulkProcess: (provider, process) => {
    ownIds.add(process.id)
    set((state) => ({
      bulkProcesses: {
        ...state.bulkProcesses,
        [provider]: [process, ...state.bulkProcesses[provider]]
      }
    }))
  },
  removeBulkProcess: (provider, processId) => {
    removedIds.add(processId)
    set((state) => ({
      bulkProcesses: {
        ...state.bulkProcesses,
        [provider]: state.bulkProcesses[provider].filter((p) => p.id !== processId)
      }
    }))
  },
  updateBulkProcess: (provider, processId, payload) =>
    set((state) => ({
      bulkProcesses: {
        ...state.bulkProcesses,
        [provider]: state.bulkProcesses[provider].map((p) =>
          p.id === processId ? { ...p, ...payload } : p
        )
      }
    })),
  getBulkProcessesBySocial: (provider) => get().bulkProcesses[provider],

  addSingleProcess: (process) => {
    ownIds.add(process.id)
    set((state) => ({ singleProcesses: [process, ...state.singleProcesses] }))
  },
  removeSingleProcess: (processId) => {
    removedIds.add(processId)
    set((state) => ({
      singleProcesses: state.singleProcesses.filter((p) => p.id !== processId)
    }))
  },
  updateSingleProcess: (processId, payload) =>
    set((state) => ({
      singleProcesses: state.singleProcesses.map((p) =>
        p.id === processId ? { ...p, ...payload } : p
      )
    })),
  hydrate: async () => {
    if (get().hydrated) return
    try {
      await chromeUtils.withStorageLock(EStorageKey.DOWNLOAD_HISTORY, async () => {
        const stored = await chromeUtils.getStorage<IPersistedHistory>(EStorageKey.DOWNLOAD_HISTORY)
        if (!stored) return
        // A job that was RUNNING in a tab that is gone cannot resume: mark it for retry.
        // Jobs still running in another live tab are left alone.
        const now = Date.now()
        const isStale = (id: string) => {
          const owner = stored.owners?.[id]
          const beat = owner ? stored.heartbeats?.[owner] : undefined
          return !beat || now - beat > STALE_MS
        }
        let changed = false
        const settle = <T extends TProcess>(list: T[]): T[] =>
          list.map((p) => {
            if (p.status !== "RUNNING" || !isStale(p.id)) return p
            changed = true
            return { ...p, status: "FAILED" }
          })
        const next: IPersistedHistory = {
          ...stored,
          bulkProcesses: Object.fromEntries(
            Object.entries(stored.bulkProcesses ?? {}).map(([k, list]) => [k, settle(list ?? [])])
          ) as TBulkProcessState,
          singleProcesses: settle(stored.singleProcesses ?? [])
        }
        if (changed) await chromeUtils.setStorage(EStorageKey.DOWNLOAD_HISTORY, next)
        applyStored(next)
      })
    } catch (error) {
      console.warn("[Bluemaster] could not load download history", error)
    } finally {
      set({ hydrated: true })
    }
    // Follow the other tabs' saves, and keep this tab's heartbeat fresh while it runs jobs
    chromeUtils.onStorageChange<IPersistedHistory>(EStorageKey.DOWNLOAD_HISTORY, applyStored)
    setInterval(() => {
      const { bulkProcesses, singleProcesses } = get()
      const running = [...Object.values(bulkProcesses).flat(), ...singleProcesses].some(
        (p) => ownIds.has(p.id) && p.status === "RUNNING"
      )
      if (running) void persist()
    }, HEARTBEAT_MS)
  },
  clearFinishedProcesses: () => {
    const { bulkProcesses, singleProcesses } = get()
    for (const p of [...Object.values(bulkProcesses).flat(), ...singleProcesses])
      if (p.status !== "RUNNING") removedIds.add(p.id)
    set((state) => ({
      singleProcesses: state.singleProcesses.filter((p) => p.status === "RUNNING"),
      bulkProcesses: Object.fromEntries(
        Object.entries(state.bulkProcesses).map(([k, list]) => [
          k,
          list.filter((p) => p.status === "RUNNING")
        ])
      ) as TBulkProcessState
    }))
  }
}))

/** Merge another tab's (or our own) saved history into this tab's state without saving it back. */
function applyStored(stored: IPersistedHistory | null) {
  if (!stored) return
  const state = useDownloadProcesses.getState()
  applyingRemote = true
  try {
    useDownloadProcesses.setState({
      bulkProcesses: {
        ...state.bulkProcesses,
        ...mergeBulk(state.bulkProcesses, stored.bulkProcesses)
      },
      singleProcesses: mergeList(state.singleProcesses, stored.singleProcesses ?? [])
    })
  } finally {
    applyingRemote = false
  }
}

/** Read-merge-write under the shared lock, so tabs never overwrite each other's jobs. */
const persist = () =>
  chromeUtils
    .withStorageLock(EStorageKey.DOWNLOAD_HISTORY, async () => {
      const stored = await chromeUtils.getStorage<IPersistedHistory>(EStorageKey.DOWNLOAD_HISTORY)
      const { bulkProcesses, singleProcesses } = useDownloadProcesses.getState()
      const next: IPersistedHistory = {
        bulkProcesses: mergeBulk(bulkProcesses, stored?.bulkProcesses),
        singleProcesses: mergeList(singleProcesses, stored?.singleProcesses ?? [])
      }
      const ids = new Set(
        [...Object.values(next.bulkProcesses).flat(), ...next.singleProcesses].map((p) => p.id)
      )
      const owners: Record<string, string> = {}
      for (const [id, owner] of Object.entries(stored?.owners ?? {}))
        if (ids.has(id)) owners[id] = owner
      for (const id of ownIds) if (ids.has(id)) owners[id] = TAB_ID
      const now = Date.now()
      const heartbeats: Record<string, number> = {}
      for (const [tab, beat] of Object.entries(stored?.heartbeats ?? {}))
        if (now - beat < STALE_MS) heartbeats[tab] = beat
      heartbeats[TAB_ID] = now
      await chromeUtils.setStorage(EStorageKey.DOWNLOAD_HISTORY, { ...next, owners, heartbeats })
    })
    .catch((error) => console.warn("[Bluemaster] could not save download history", error))

/** Persist every change (debounced) so the history survives reloads */
let persistTimer: ReturnType<typeof setTimeout> | undefined
useDownloadProcesses.subscribe((state, prev) => {
  if (!state.hydrated || applyingRemote) return
  if (state.bulkProcesses === prev.bulkProcesses && state.singleProcesses === prev.singleProcesses) return
  clearTimeout(persistTimer)
  persistTimer = setTimeout(() => void persist(), 300)
})

export default useDownloadProcesses
