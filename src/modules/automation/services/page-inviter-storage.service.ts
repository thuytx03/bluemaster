import { EStorageKey } from "src/constants/enum"
import type {
  CapturedInviteTemplate,
  InviteRunSummary,
  PageInviteHistory,
  PageInviterConfig,
  SavedInviteList
} from "src/modules/automation/types/page-inviter.types"
import { chromeUtils } from "src/utils/chrome.util"
import { createDailyCounter } from "src/utils/daily-counter.util"

/** Runs kept per Page in the history view */
const MAX_RUNS_PER_PAGE = 50
/** Templates kept (newest first): one per friendly name */
const MAX_TEMPLATES = 10

export const DEFAULT_PAGE_INVITER_CONFIG: PageInviterConfig = {
  pages: [],
  engine: "auto",
  audience: {
    source: "all",
    includeUids: "",
    excludeUids: "",
    excludeKeywords: "",
    includeKeywords: "",
    gender: "all",
    skipInvited: true
  },
  safety: {
    batchSize: 10,
    delayMin: 25,
    delayMax: 60,
    dailyCap: 100,
    perPageCap: 0,
    maxConsecutiveFails: 3,
    restAfterBatches: 5,
    restMinutes: 5
  }
}


/** Page Inviter read-modify-writes run one at a time across every facebook.com tab */
const exclusive = <T>(fn: () => Promise<T>) => chromeUtils.withStorageLock("page-inviter-storage", fn)

// ---------------------------------------------------------------- templates

export async function getTemplates(): Promise<CapturedInviteTemplate[]> {
  return (
    (await chromeUtils.getStorage<CapturedInviteTemplate[]>(
      EStorageKey.PAGE_INVITER_TEMPLATES
    )) ?? []
  )
}

/** Stores a captured request, replacing an older one with the same friendly name. */
export async function saveTemplate(
  template: CapturedInviteTemplate
): Promise<void> {
  return exclusive(async () => {
    const list = await getTemplates()
    const next = [
      template,
      ...list.filter((t) => t.friendlyName !== template.friendlyName)
    ].slice(0, MAX_TEMPLATES)
    await chromeUtils.setStorage(EStorageKey.PAGE_INVITER_TEMPLATES, next)
  })
}

export async function clearTemplates(): Promise<void> {
  await chromeUtils.removeStorage(EStorageKey.PAGE_INVITER_TEMPLATES)
}

// ---------------------------------------------------------------- config

export async function getConfig(): Promise<PageInviterConfig> {
  const saved = await chromeUtils.getStorage<Partial<PageInviterConfig>>(
    EStorageKey.PAGE_INVITER_CONFIG
  )
  return {
    ...DEFAULT_PAGE_INVITER_CONFIG,
    ...saved,
    audience: { ...DEFAULT_PAGE_INVITER_CONFIG.audience, ...saved?.audience },
    safety: { ...DEFAULT_PAGE_INVITER_CONFIG.safety, ...saved?.safety }
  }
}

export async function saveConfig(config: PageInviterConfig): Promise<void> {
  await chromeUtils.setStorage(EStorageKey.PAGE_INVITER_CONFIG, config)
}

// ---------------------------------------------------------------- history

type HistoryStore = Record<string, PageInviteHistory>

async function readHistory(): Promise<HistoryStore> {
  return (
    (await chromeUtils.getStorage<HistoryStore>(
      EStorageKey.PAGE_INVITER_HISTORY
    )) ?? {}
  )
}

/** Key a Page by its id, or by its link when the id is unknown (dom engine). */
export const pageKey = (page: { id: string; url: string }) =>
  page.id || page.url

export async function getPageHistory(key: string): Promise<PageInviteHistory> {
  return (await readHistory())[key] ?? { invited: {}, runs: [] }
}

export async function getAllHistory(): Promise<HistoryStore> {
  return readHistory()
}

/** Marks people as invited to a Page (uids, or `name:<name>` keys). */
export async function markInvited(key: string, ids: string[]): Promise<void> {
  return exclusive(async () => {
    if (!ids.length) return
    const store = await readHistory()
    const entry = store[key] ?? { invited: {}, runs: [] }
    const now = Date.now()
    for (const id of ids) entry.invited[id] = now
    store[key] = entry
    await chromeUtils.setStorage(EStorageKey.PAGE_INVITER_HISTORY, store)
  })
}

export async function addRunSummary(
  key: string,
  summary: InviteRunSummary
): Promise<void> {
  return exclusive(async () => {
    const store = await readHistory()
    const entry = store[key] ?? { invited: {}, runs: [] }
    entry.runs = [summary, ...entry.runs].slice(0, MAX_RUNS_PER_PAGE)
    store[key] = entry
    await chromeUtils.setStorage(EStorageKey.PAGE_INVITER_HISTORY, store)
  })
}

export async function clearPageHistory(key: string): Promise<void> {
  return exclusive(async () => {
    const store = await readHistory()
    delete store[key]
    await chromeUtils.setStorage(EStorageKey.PAGE_INVITER_HISTORY, store)
  })
}

// ---------------------------------------------------------------- daily cap

const inviteCounter = createDailyCounter(EStorageKey.PAGE_INVITER_DAILY)

/** Invites sent today by this account */
export const getTodayCount = (accountUid: string) => inviteCounter.get(accountUid)

/** Adds to today's count of the account and returns the new total. */
export const addTodayCount = (accountUid: string, n: number) => inviteCounter.add(accountUid, n)

// ---------------------------------------------------------------- saved lists

/** Id of the list Bluemaster refreshes after every run */
export const LAST_INVITED_LIST_ID = "last-invited"
const MAX_SAVED_LISTS = 30

export async function getSavedLists(): Promise<SavedInviteList[]> {
  return (
    (await chromeUtils.getStorage<SavedInviteList[]>(
      EStorageKey.PAGE_INVITER_SAVED_LISTS
    )) ?? []
  )
}

/** Creates or replaces a list (same id, or same name for manual lists); auto list stays first. */
export async function saveList(list: SavedInviteList): Promise<SavedInviteList[]> {
  return exclusive(async () => {
    const lists = (await getSavedLists()).filter(
      (l) => l.id !== list.id && (list.auto || l.auto || l.name !== list.name)
    )
    const next = [list, ...lists]
      .sort((a, b) => Number(!!b.auto) - Number(!!a.auto))
      .slice(0, MAX_SAVED_LISTS)
    await chromeUtils.setStorage(EStorageKey.PAGE_INVITER_SAVED_LISTS, next)
    return next
  })
}

export async function deleteList(id: string): Promise<SavedInviteList[]> {
  return exclusive(async () => {
    const next = (await getSavedLists()).filter((l) => l.id !== id)
    await chromeUtils.setStorage(EStorageKey.PAGE_INVITER_SAVED_LISTS, next)
    return next
  })
}
