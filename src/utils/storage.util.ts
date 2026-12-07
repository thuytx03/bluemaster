/**
 * Cached lists (friends, groups, requests, posts, threads…) with a time to
 * live, kept in chrome.storage.local. The page's own localStorage cannot be
 * used: facebook.com deletes keys it does not know a few seconds after every
 * page load, so a cache kept there was refetched on each visit.
 */
import { chromeUtils } from "src/utils/chrome.util"

const PREFIX = "BM_CACHE:"

interface CacheEntry<T> {
  value: T
  created_at: number
  expiry: number
}

const storageKey = (key: string) => PREFIX + key

/** The cached value, or `null` when missing or expired (an expired entry is removed). */
export async function getCached<T>(key: string): Promise<T | null> {
  try {
    const entry = await chromeUtils.getStorage<CacheEntry<T>>(storageKey(key))
    if (!entry) return null
    if (Date.now() > entry.expiry) {
      await chromeUtils.removeStorage(storageKey(key))
      return null
    }
    return entry.value
  } catch {
    return null
  }
}

export async function setCached<T>(key: string, value: T, ttlMs: number): Promise<void> {
  const now = Date.now()
  try {
    await chromeUtils.setStorage(storageKey(key), { value, created_at: now, expiry: now + ttlMs })
  } catch (error) {
    console.error("[Bluemaster] cache save failed", error)
  }
}

export async function removeCached(key: string): Promise<void> {
  try {
    await chromeUtils.removeStorage(storageKey(key))
  } catch {
    /* ignore */
  }
}

/**
 * Rewrites a cached value in place (e.g. drop an unfriended person) keeping its
 * expiry; does nothing when there is no live entry. Runs under the storage lock
 * so two tabs updating the same list do not overwrite each other.
 */
export function updateCached<T>(key: string, update: (value: T) => T): Promise<void> {
  return chromeUtils
    .withStorageLock(storageKey(key), async () => {
      const entry = await chromeUtils.getStorage<CacheEntry<T>>(storageKey(key))
      if (!entry || Date.now() > entry.expiry) return
      await chromeUtils.setStorage(storageKey(key), { ...entry, value: update(entry.value) })
    })
    .catch((error) => console.error("[Bluemaster] cache update failed", error))
}

/** Removes expired cache entries (lists of accounts no longer used would otherwise stay forever). */
export async function sweepExpiredCache(): Promise<void> {
  const all = (await chrome.storage.local.get(null)) as Record<string, unknown>
  const now = Date.now()
  const expired = Object.entries(all)
    .filter(([k, v]) => k.startsWith(PREFIX) && ((v as CacheEntry<unknown> | null)?.expiry ?? Infinity) < now)
    .map(([k]) => k)
  if (expired.length) await chrome.storage.local.remove(expired)
}
