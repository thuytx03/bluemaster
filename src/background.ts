import { ERemoteMessageType, EStorageKey } from "src/constants/enum"
import { rules } from "src/constants/rules.constants"
import facebookService from "src/modules/facebook/services/facebook.service"
import {
  bgFetch,
  handleFbRelayMessage,
  isAllowedRelayUrl,
  recoverPageSwap,
  isFacebookCookieFilter
} from "src/modules/facebook/services/fb-relay-background.service"
import {
  clearCampaign,
  getCampaign,
  handleCampaignAlarm,
  pauseCampaign,
  resumeCampaign,
  resumeCampaignAfterRestart,
  sendCampaignNow,
  startCampaign,
  stopCampaign
} from "src/modules/inbox/services/campaign-runner.service"
import {
  ensureInboxConfig,
  fetchBusinessInboxConfig,
  fetchPageListInbox,
  fetchUsersInboxBg,
  getInboxRequestConfig
} from "src/modules/inbox/services/inbox-background.service"
import {
  isUpdateNotification,
  openDownloadPage,
  runVersionCheck,
  scheduleVersionCheckAlarm,
  VERSION_CHECK_ALARM
} from "src/modules/shared/services/version-check.service"
import { sweepExpiredCache } from "src/utils/storage.util"
import {
  downloadFileWithChromeApi,
  downloadForbiddenMediaWithChromeApi
} from "src/utils/download-core.util"

const IS_DEV = process.env.NODE_ENV === "development"

/** Only the public profile fields ever leave the extension: no cookies, no fb_dtsg. */
const getPublicFbUserInfo = async () => {
  const { id, name, avatar } = await facebookService.getFacebookAccountData()
  return { id, name, avatar }
}

const fallbackFbUserInfo = (cUser?: string) => ({
  id: cUser ?? "",
  name: "Tài khoản cá nhân",
  avatar: cUser
    ? `https://graph.facebook.com/${encodeURIComponent(cUser)}/picture?type=normal`
    : ""
})

const isLocalDevOrigin = (sender: chrome.runtime.MessageSender) => {
  try {
    const { protocol, hostname } = new URL(sender.origin ?? sender.url ?? "")
    return (
      protocol === "http:" &&
      (hostname === "localhost" || hostname === "127.0.0.1")
    )
  } catch {
    return false
  }
}

/**
 * External bridge for the author's local web app. Production builds answer
 * `ping` only; in development the localhost origin is checked and only the
 * Facebook-scoped relays are available (see handleFbRelayMessage).
 */
chrome.runtime.onMessageExternal.addListener(
  (request, sender, sendResponse) => {
    if (request?.action === "ping") {
      sendResponse({ pong: true })
      return
    }
    if (!IS_DEV || !isLocalDevOrigin(sender)) return

    const relayed = handleFbRelayMessage(request, sendResponse, true)
    if (relayed) return relayed

    if (request.action === "GET_FB_USER_INFO") {
      getPublicFbUserInfo()
        .then((data) => sendResponse({ success: true, data }))
        .catch(() =>
          sendResponse({
            success: false,
            data: fallbackFbUserInfo(request.payload?.c_user)
          })
        )
      return true
    }
  }
)

// ─────────────────────────────────────────────────────────────────────────────

chrome.action.onClicked.addListener(() => {
  chrome.runtime.openOptionsPage()
})

/** Older builds saved the Facebook cookie string with the account; it is no longer stored */
async function dropStoredAccountCookies(): Promise<void> {
  const res = await chrome.storage.local.get(EStorageKey.ACCOUNTS)
  const accounts = res?.[EStorageKey.ACCOUNTS] as Record<string, Record<string, unknown> | null> | undefined
  if (!accounts) return
  let changed = false
  for (const account of Object.values(accounts)) {
    if (account && "cookies" in account) {
      delete account.cookies
      changed = true
    }
  }
  if (changed) await chrome.storage.local.set({ [EStorageKey.ACCOUNTS]: accounts })
}

chrome.runtime.onInstalled.addListener(async () => {
  dropStoredAccountCookies().catch(() => undefined)
  // Replace every previously registered rule (older builds used other ids / conditions)
  const existing = await chrome.declarativeNetRequest.getDynamicRules()
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map((r) => r.id),
    addRules: rules
  })
  // Allow content scripts to access session storage
  try {
    if (
      chrome.storage &&
      chrome.storage.session &&
      (chrome.storage.session as any).setAccessLevel
    ) {
      await (chrome.storage.session as any).setAccessLevel({
        accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS"
      })
    }
  } catch (e) {
    console.error("Failed to set session storage access level:", e)
  }
  // Fresh install or reload of a new build: re-evaluate immediately so a stale
  // "update available" state clears and a required update is announced.
  await scheduleVersionCheckAlarm()
  runVersionCheck({ force: true })
})

chrome.runtime.onStartup.addListener(() => {
  scheduleVersionCheckAlarm()
  runVersionCheck()
  sweepExpiredCache().catch(() => undefined)
})

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === VERSION_CHECK_ALARM) runVersionCheck({ force: true })
})

// Registered at top level: the worker may have been woken by this very click.
chrome.notifications.onClicked.addListener((notificationId) => {
  if (!isUpdateNotification(notificationId)) return
  chrome.notifications.clear(notificationId)
  openDownloadPage()
})

// ==================== INBOX CAMPAIGN (runs in this worker) ====================
chrome.alarms.onAlarm.addListener((alarm) => {
  handleCampaignAlarm(alarm).catch((e) => console.error("campaign alarm:", e))
})
chrome.runtime.onStartup.addListener(() => {
  resumeCampaignAfterRestart().catch((e) =>
    console.error("campaign resume:", e)
  )
})
// The worker may also be restarted without a browser start
resumeCampaignAfterRestart().catch((e) => console.error("campaign resume:", e))

// A worker killed while acting as a Page must not leave the browser as the Page
recoverPageSwap().catch((e) => console.error("i_user recovery:", e))
// content scripts read the Page-swap flag from session storage (access level is not kept across restarts)
try {
  const session = chrome.storage.session as unknown as {
    setAccessLevel?: (o: { accessLevel: string }) => Promise<void>
  }
  session.setAccessLevel?.({ accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS" }).catch(() => undefined)
} catch {
  /* older Chrome: no session storage access for content scripts */
}

const isExtensionPage = (sender: chrome.runtime.MessageSender) =>
  !sender.tab && !!sender.url?.startsWith(`chrome-extension://${chrome.runtime.id}/`)

/**
 * Cookie import / export tool: it legitimately needs cookies of arbitrary
 * sites, so the unrestricted cookie calls are kept, but only for an extension
 * page or a content script in the top frame of www.facebook.com (where the
 * sidebar hosting the tool lives). Every other sender is limited to
 * facebook.com / messenger.com cookies.
 */
const canUseAnyCookie = (sender: chrome.runtime.MessageSender) => {
  if (isExtensionPage(sender)) return true
  if (sender.frameId !== 0 || !sender.url) return false
  try {
    return new URL(sender.url).origin === "https://www.facebook.com"
  } catch {
    return false
  }
}

/** `{ url }` when given, else `{ domain }`; `null` when neither (never getAll({})) */
const toCookieFilter = (message: {
  url?: unknown
  domain?: unknown
}): chrome.cookies.GetAllDetails | null => {
  if (typeof message.url === "string" && message.url) return { url: message.url }
  if (typeof message.domain === "string" && message.domain)
    return { domain: message.domain }
  return null
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Only Bluemaster's own content scripts and pages
  if (sender.id !== chrome.runtime.id || !message) return

  const relayed = handleFbRelayMessage(message, sendResponse)
  if (relayed) return relayed

  // ==================== INBOX HANDLERS ====================
  if (message.action === "INBOX_CAMPAIGN_START") {
    startCampaign(message.payload)
      .then(sendResponse)
      .catch((e) => sendResponse({ success: false, error: e.message }))
    return true
  }

  if (message.action === "INBOX_CAMPAIGN_COMMAND") {
    const commands: Record<string, () => Promise<void>> = {
      pause: pauseCampaign,
      resume: resumeCampaign,
      stop: stopCampaign,
      sendNow: sendCampaignNow,
      clear: clearCampaign
    }
    const run = commands[message.payload?.command]
    if (!run) {
      sendResponse({ success: false, error: "Unknown command" })
      return true
    }
    run()
      .then(() => sendResponse({ success: true }))
      .catch((e) => sendResponse({ success: false, error: e.message }))
    return true
  }

  if (message.action === "INBOX_CAMPAIGN_GET") {
    getCampaign()
      .then((job) => sendResponse({ success: true, job }))
      .catch((e) => sendResponse({ success: false, error: e.message }))
    return true
  }

  if (message.action === "INBOX_GET_CONFIG") {
    const userId = message.payload?.c_user
    fetchBusinessInboxConfig(userId).then(sendResponse)
    return true
  }

  if (message.action === "INBOX_GET_PAGE_LIST") {
    const userId = message.payload?.c_user
    const tabId = sender.tab?.id ?? null

    const sendProgress = (count: number, isComplete: boolean) => {
      if (tabId) {
        chrome.tabs
          .sendMessage(tabId, {
            action: "INBOX_PAGE_LIST_PROGRESS",
            payload: { count, isComplete }
          })
          .catch(() => {})
      }
    }

    fetchBusinessInboxConfig(userId)
      .then((configResult) => {
        if (!configResult.success)
          return sendResponse({ success: false, error: configResult.error })
        return fetchPageListInbox([], null, sendProgress).then(sendResponse)
      })
      .catch((e) => sendResponse({ success: false, error: e.message }))
    return true
  }

  if (message.action === "INBOX_GET_THREADS") {
    const { page_id, before_call, limit } = message.payload ?? {}
    fetchUsersInboxBg(page_id, before_call ?? null, limit).then(sendResponse)
    return true
  }

  if (message.action === "GET_FB_USER_INFO") {
    getPublicFbUserInfo()
      .then((data) => sendResponse({ success: true, data }))
      .catch(() =>
        sendResponse({
          success: false,
          data: fallbackFbUserInfo(message.payload?.c_user)
        })
      )
    return true
  }

  if (message.action === "INBOX_GET_REQUEST_CONFIG") {
    // Reload the config if the service worker was restarted since the page list was fetched
    ensureInboxConfig()
      .then((ok) =>
        sendResponse(
          ok
            ? { success: true, config: getInboxRequestConfig() }
            : { success: false }
        )
      )
      .catch(() => sendResponse({ success: false }))
    return true
  }

  if (message.action === "INBOX_GET_C_USER") {
    chrome.cookies.get(
      { url: "https://www.facebook.com", name: "c_user" },
      (cookie) => {
        sendResponse({ value: cookie ? cookie.value : null })
      }
    )
    return true
  }

  if (message.action === "INBOX_FETCH_IMAGE_BASE64") {
    const url: string = message.url
    if (!isAllowedRelayUrl(url)) {
      sendResponse({ success: false, message: "Invalid URL" })
      return true
    }
    const tryUrls: string[] = [url]
    if (url.includes("scontent")) {
      const large = url
        .replace(/\/s\d+x\d+\//g, "/s200x200/")
        .replace(/\/p\d+x\d+\//g, "/p200x200/")
      if (large !== url) tryUrls.unshift(large)
    }
    const tryFetch = async () => {
      for (const u of tryUrls) {
        try {
          const res = await fetch(u, { redirect: "follow" })
          if (!res.ok) continue
          const ct = res.headers.get("Content-Type") ?? ""
          if (!ct.includes("image")) continue
          const blob = await res.blob()
          if (blob.size < 100) continue
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader()
            reader.onloadend = () => resolve(reader.result as string)
            reader.onerror = reject
            reader.readAsDataURL(blob)
          })
          return { success: true, base64, size: blob.size }
        } catch {
          continue
        }
      }
      return { success: false, message: "All URLs failed" }
    }
    tryFetch().then(sendResponse)
    return true
  }

  if (message.action === "FB_DTSG") {
    const profileUrl = `https://www.facebook.com/profile.php?id=${encodeURIComponent(String(message.c_user ?? ""))}`
    fetch(profileUrl)
      .then((response) => response.text())
      .then((pageContent) => {
        const regexPattern = /DTSGInitialData(.?)+IntlPhonologicalRules/gm
        const match = pageContent.match(regexPattern)
        const token = match && match.length > 0 ? match[0].split('"')[4] : null
        sendResponse(token)
      })
      .catch((err) => {
        console.error("Có lỗi xảy ra:", err)
        sendResponse(null)
      })
      .finally(() => {
        // đảm bảo kết thúc
        return true
      })

    return true // giữ kênh mở
  }

  if (message.type === ERemoteMessageType.GET_COOKIES) {
    const filter = toCookieFilter(message)
    if (!filter || !isFacebookCookieFilter(filter)) {
      sendResponse(null)
      return true
    }
    chrome.cookies.getAll(filter, (cookies) => {
      if (cookies && cookies.length > 0) {
        const cookieList = cookies
          .map((cookie) => `${cookie.name}=${cookie.value}`)
          .join(";")
        sendResponse(cookieList)
      } else {
        sendResponse(null)
      }
    })
    return true
  }

  if (message.type === ERemoteMessageType.GET_COOKIE) {
    if (!isFacebookCookieFilter({ url: message.url })) {
      sendResponse(null)
      return true
    }
    chrome.cookies.get({ url: message.url, name: message.name }, (cookie) => {
      if (cookie) {
        sendResponse(decodeURIComponent(cookie.value))
      } else {
        sendResponse(null)
      }
    })
    return true
  }

  if (message.type === ERemoteMessageType.SET_COOKIE) {
    const target = message.details
      ? { url: message.details.url, domain: message.details.domain }
      : { url: message.url }
    if (!canUseAnyCookie(sender) && !isFacebookCookieFilter(target)) {
      sendResponse(null)
      return true
    }
    if (message.details) {
      chrome.cookies.set(message.details, (cookie) => {
        sendResponse(cookie)
      })
    } else {
      const expirationDate =
        Math.floor(Date.now() / 1000) +
        (message.expirationDays || 30) * 24 * 60 * 60
      chrome.cookies.set(
        {
          url: message.url,
          name: message.name,
          value: encodeURIComponent(message.value),
          expirationDate: expirationDate,
          secure: true,
          sameSite: "lax"
        },
        (cookie) => {
          sendResponse(cookie)
        }
      )
    }
    return true
  }

  if (message.type === ERemoteMessageType.REMOVE_COOKIE) {
    if (!isFacebookCookieFilter({ url: message.url })) {
      sendResponse(null)
      return true
    }
    chrome.cookies.remove(
      { url: message.url, name: message.name },
      (details) => {
        sendResponse(details)
      }
    )
    return true
  }

  if (message.type === ERemoteMessageType.DOWNLOAD_FILE) {
    downloadFileWithChromeApi({ ...message.options, ...message.config })
      .then((result) => sendResponse({ success: true, result }))
      .catch((error: Error) =>
        sendResponse({ error: error?.message || "Download failed" })
      )
    return true
  }

  if (message.type === ERemoteMessageType.DOWNLOAD_FORBIDDEN_MEDIA) {
    if (!isAllowedRelayUrl(message.mediaUrl)) {
      sendResponse({ error: "URL not allowed" })
      return true
    }
    downloadForbiddenMediaWithChromeApi(
      message.mediaUrl,
      message.filename,
      message.config ?? {}
    )
      .then((result) => sendResponse({ success: true, result }))
      .catch((error: Error) =>
        sendResponse({ error: error?.message || "Download failed" })
      )
    return true
  }

  if (message.type === ERemoteMessageType.TABS_CREATE) {
    chrome.tabs.create(message.options, (tab) => {
      sendResponse(tab)
    })
    return true
  }

  if (message.type === ERemoteMessageType.TABS_QUERY) {
    chrome.tabs.query(message.queryInfo, (tabs) => {
      sendResponse(tabs)
    })
    return true
  }

  if (message.type === ERemoteMessageType.TABS_REMOVE) {
    chrome.tabs.remove(message.tabId, () => {
      sendResponse(true)
    })
    return true
  }

  if (message.type === ERemoteMessageType.GET_COOKIES_LIST) {
    const filter = toCookieFilter(message)
    if (
      !filter ||
      (!canUseAnyCookie(sender) && !isFacebookCookieFilter(filter))
    ) {
      sendResponse([])
      return true
    }
    chrome.cookies.getAll(filter, (cookies) => {
      sendResponse(cookies || [])
    })
    return true
  }

  if (message.type === ERemoteMessageType.FETCH_BINARY) {
    // Binary-safe fetch for the ZIP downloader: body comes back as a data URL
    bgFetch(message.url, { credentials: "include" })
      .then((result) => sendResponse(result))
      .catch((error: Error) =>
        sendResponse({ ok: false, error: error.message })
      )
    return true
  }

  if (message.type === ERemoteMessageType.BACKGROUND_FETCH) {
    const { url, options } = message
    if (!isAllowedRelayUrl(url)) {
      sendResponse({ error: "URL not allowed" })
      return true
    }
    fetch(url, {
      ...options,
      credentials: "include" // Đảm bảo gửi kèm cookies của trình duyệt
    })
      .then(async (response) => {
        const text = await response.text()
        sendResponse({
          ok: response.ok,
          status: response.status,
          statusText: response.statusText,
          data: text
        })
      })
      .catch((error) => {
        sendResponse({ error: error.message })
      })
    return true
  }

  if (message.type === ERemoteMessageType.SET_STORAGE) {
    chrome.storage.local.set({ [message.key]: message.value }, () => {
      sendResponse(true)
    })
    return true
  }

  if (message.type === ERemoteMessageType.GET_STORAGE) {
    chrome.storage.local.get([message.key], (result) => {
      const item = result[message.key]
      if (
        item &&
        typeof item === "object" &&
        "__expireAt" in item &&
        "__value" in item
      ) {
        if (Date.now() > item.__expireAt) {
          chrome.storage.local.remove(message.key)
          sendResponse(null)
        } else {
          sendResponse(item.__value)
        }
      } else {
        sendResponse(item ?? null)
      }
    })
    return true
  }

  if (message.type === ERemoteMessageType.REMOVE_STORAGE) {
    chrome.storage.local.remove([message.key], () => {
      sendResponse(true)
    })
    return true
  }

  if (message.type === ERemoteMessageType.VERSION_CHECK) {
    runVersionCheck({ force: !!message.force })
      .then(sendResponse)
      .catch(() => sendResponse(null))
    return true
  }
})

// Worker (re)start: cheap because a fresh cached result is reused.
scheduleVersionCheckAlarm()
runVersionCheck()
