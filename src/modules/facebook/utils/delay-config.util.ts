import { EStorageKey } from "src/constants/enum"
import { chromeUtils } from "src/utils/chrome.util"

export interface DelayConfig {
  minDelay: number
  maxDelay: number
  sleepAfter: number
  minSleep: number
  maxSleep: number
  totalActions: number
  maxFailures: number
}

export const DEFAULT_DELAY_CONFIG: DelayConfig = {
  minDelay: 5,
  maxDelay: 10,
  sleepAfter: 10,
  minSleep: 30,
  maxSleep: 60,
  totalActions: 100,
  maxFailures: 3
}

const CHANGED_EVENT = "fb_delay_config_changed"

/**
 * Settings live in chrome.storage.local: Facebook wipes unknown keys from its
 * own localStorage a few seconds after every page load, so a value kept there
 * was lost on reload. Reads stay synchronous through this in-memory copy,
 * filled at start-up and kept in sync across tabs.
 */
let store: Record<string, Partial<DelayConfig>> = {}

const notify = (storageKey?: string, config?: Partial<DelayConfig>) =>
  window.dispatchEvent(new CustomEvent(CHANGED_EVENT, { detail: storageKey ? { storageKey, config } : undefined }))

/** Value left in the page's localStorage by older builds (read once, if Facebook has not wiped it yet) */
function legacyValue(storageKey: string): Partial<DelayConfig> | null {
  try {
    const raw = localStorage.getItem(storageKey)
    return raw ? (JSON.parse(raw) as Partial<DelayConfig>) : null
  } catch {
    return null
  }
}

/** Resolves once the saved settings are loaded; panels re-read on the change event */
export const delayConfigReady: Promise<void> =
  typeof chrome !== "undefined" && chrome.storage?.local
    ? chromeUtils
        .getStorage<Record<string, Partial<DelayConfig>>>(EStorageKey.DELAY_CONFIGS)
        .then((saved) => {
          store = { ...store, ...saved }
          chromeUtils.onStorageChange<Record<string, Partial<DelayConfig>>>(EStorageKey.DELAY_CONFIGS, (next) => {
            store = next ?? {}
            notify()
          })
          notify()
        })
        .catch(() => undefined)
    : Promise.resolve()

export function getDelayConfig(
  storageKey = "bm_fb_delay_config",
  defaults: Partial<DelayConfig> = {}
): DelayConfig {
  const base = { ...DEFAULT_DELAY_CONFIG, ...defaults }
  const saved = store[storageKey] ?? legacyValue(storageKey) ?? base
  const pick = (k: keyof DelayConfig) => {
    const n = Number(saved[k] ?? base[k])
    return Number.isFinite(n) ? n : base[k]
  }
  const minDelay = pick("minDelay")
  const minSleep = pick("minSleep")
  // a range saved upside down (older defaults had minSleep > maxSleep) is read as a valid one
  return {
    minDelay,
    maxDelay: Math.max(minDelay, pick("maxDelay")),
    sleepAfter: pick("sleepAfter"),
    minSleep,
    maxSleep: Math.max(minSleep, pick("maxSleep")),
    totalActions: pick("totalActions"),
    maxFailures: pick("maxFailures")
  }
}

export function saveDelayConfig(
  config: Partial<DelayConfig>,
  storageKey = "bm_fb_delay_config"
): void {
  // merge with what is stored (not the global defaults): a partial save keeps the tool's own defaults
  const updated: Partial<DelayConfig> = { ...(store[storageKey] ?? legacyValue(storageKey)), ...config }
  store = { ...store, [storageKey]: updated }
  notify(storageKey, updated)
  // read-merge-write so two tabs saving different tools do not overwrite each other
  chromeUtils
    .withStorageLock(EStorageKey.DELAY_CONFIGS, async () => {
      const saved = (await chromeUtils.getStorage<Record<string, Partial<DelayConfig>>>(EStorageKey.DELAY_CONFIGS)) ?? {}
      await chromeUtils.setStorage(EStorageKey.DELAY_CONFIGS, { ...saved, [storageKey]: updated })
    })
    .catch((e) => console.error("Error saving delay config", e))
}
