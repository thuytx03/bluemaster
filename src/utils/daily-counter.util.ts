import dayjs from "dayjs"

import { chromeUtils } from "src/utils/chrome.util"

/** Count stored per day (local time) and per account; resets on a new day */
interface DailyCount {
  /** YYYY-MM-DD */
  date: string
  byAccount: Record<string, number>
}

export const todayKey = () => dayjs().format("YYYY-MM-DD")

/**
 * A per-account counter for today, kept in one chrome.storage key: the daily
 * caps of the bulk tools (Page Inviter, Message Cleaner …). Increments are
 * serialized across tabs with `chromeUtils.withStorageLock`.
 */
export function createDailyCounter(storageKey: string) {
  const read = async (): Promise<DailyCount> => {
    const saved = await chromeUtils.getStorage<DailyCount>(storageKey)
    const date = todayKey()
    return saved?.date === date ? saved : { date, byAccount: {} }
  }
  return {
    /** Today's count of the account */
    async get(accountUid: string): Promise<number> {
      return (await read()).byAccount[accountUid] ?? 0
    },
    /** Adds `n` to today's count of the account and returns the new total */
    add(accountUid: string, n: number): Promise<number> {
      return chromeUtils.withStorageLock(storageKey, async () => {
        const daily = await read()
        daily.byAccount[accountUid] = (daily.byAccount[accountUid] ?? 0) + n
        await chromeUtils.setStorage(storageKey, daily)
        return daily.byAccount[accountUid]
      })
    }
  }
}
