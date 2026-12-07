import { EStorageKey } from "src/constants/enum"
import type {
  CleanerConfig,
  CleanerHistoryEntry
} from "src/modules/content/types/message-cleaner.types"
import { chromeUtils } from "src/utils/chrome.util"
import { createDailyCounter } from "src/utils/daily-counter.util"

/** History entries kept (newest first) */
const MAX_HISTORY = 2000

export const DEFAULT_CLEANER_CONFIG: CleanerConfig = {
  action: "archive",
  backup: true,
  protectedIds: [],
  filters: { type: "all", olderThan: "any", unread: "skip_unread", query: "" },
  safety: { delayMin: 4, delayMax: 10, dailyCap: 200, maxConsecutiveFails: 3 }
}

export async function getCleanerConfig(): Promise<CleanerConfig> {
  const saved = await chromeUtils.getStorage<Partial<CleanerConfig>>(EStorageKey.MESSAGE_CLEANER_CONFIG)
  return {
    ...DEFAULT_CLEANER_CONFIG,
    ...saved,
    filters: { ...DEFAULT_CLEANER_CONFIG.filters, ...saved?.filters },
    safety: { ...DEFAULT_CLEANER_CONFIG.safety, ...saved?.safety }
  }
}

export const saveCleanerConfig = (config: CleanerConfig) =>
  chromeUtils.setStorage(EStorageKey.MESSAGE_CLEANER_CONFIG, config)

export async function getCleanerHistory(): Promise<CleanerHistoryEntry[]> {
  return (await chromeUtils.getStorage<CleanerHistoryEntry[]>(EStorageKey.MESSAGE_CLEANER_HISTORY)) ?? []
}

export const addCleanerHistory = (entry: CleanerHistoryEntry) =>
  chromeUtils.withStorageLock(EStorageKey.MESSAGE_CLEANER_HISTORY, async () => {
    const list = await getCleanerHistory()
    await chromeUtils.setStorage(EStorageKey.MESSAGE_CLEANER_HISTORY, [entry, ...list].slice(0, MAX_HISTORY))
  })

export const clearCleanerHistory = () =>
  chromeUtils.withStorageLock(EStorageKey.MESSAGE_CLEANER_HISTORY, () =>
    chromeUtils.removeStorage(EStorageKey.MESSAGE_CLEANER_HISTORY)
  )

const cleanerCounter = createDailyCounter(EStorageKey.MESSAGE_CLEANER_DAILY)
/** Chats archived / deleted today by this account */
export const getCleanerTodayCount = (uid: string) => cleanerCounter.get(uid)
export const addCleanerTodayCount = (uid: string, n: number) => cleanerCounter.add(uid, n)
