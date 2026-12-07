/* eslint-disable @typescript-eslint/no-explicit-any */
import { toast } from "sonner"

import { RUN_FUNC } from "src/constants"
import { ESocialProvider } from "src/constants/enum"
import { wrapGraphQlParams } from "src/modules/auto-run/utils/fb.util"
import { waitForPageSwap } from "src/modules/facebook/utils/page-swap.util"
import useAuthStore from "src/stores/auth.store"
import { delay } from "src/utils/common.util"
import {
  parseFbJson,
  parseFbJsonLines
} from "src/modules/facebook/utils/fb-parser.util"

export { deepFind } from "src/modules/auto-run/utils/dom.util"

export { delay }

/**
 * Facebook request layer for the tools ported from xthuy-social.
 *
 * The session (uid + fb_dtsg) comes from Bluemaster's existing `useAuthStore`
 * (the same verified account the downloader uses), and requests go straight
 * from the sidebar: it is a content script on www.facebook.com, so a
 * same-origin `fetch` already carries the user's cookies — no service-worker
 * round trip is needed.
 */

export interface CustomFetchResult {
  ok: boolean
  status: number
  statusText?: string
  body: string
  headers?: Record<string, string>
}

export interface FbFetchResult {
  ok: boolean
  data?: CustomFetchResult
  error?: string
}

export const CACHE_TIME = {
  ONE_HOUR: 60 * 60 * 1000,
  ONE_DAY: 24 * 60 * 60 * 1000,
  ONE_WEEK: 7 * 24 * 60 * 60 * 1000,
  ONE_MONTH: 30 * 24 * 60 * 60 * 1000
}

const getAccount = () =>
  useAuthStore.getState().accounts[ESocialProvider.FACEBOOK]
export const getMyUid = (): string => getAccount()?.id ?? ""
export const getFbDtsg = (): string => getAccount()?.fbDtsg ?? ""

export type FbFetchInit = RequestInit & {
  /** Act as this Page: the service worker swaps the `i_user` cookie for the request */
  iUser?: string
}

/** Sends a message to the service worker; never throws. */
export function sendBgAction<T = any>(
  action: string,
  payload?: Record<string, unknown>
): Promise<{ ok: boolean; data?: T; error?: string }> {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage({ action, payload }, (response) => {
        if (chrome.runtime.lastError)
          return resolve({ ok: false, error: chrome.runtime.lastError.message })
        resolve({ ok: true, data: response as T })
      })
    } catch (e) {
      resolve({
        ok: false,
        error: e instanceof Error ? e.message : "Extension error"
      })
    }
  })
}

const isSameOrigin = (url: string) => {
  try {
    return new URL(url).origin === location.origin
  } catch {
    return false
  }
}

/**
 * Credentialed request to Facebook. Same-origin calls go straight from the
 * sidebar (it runs on www.facebook.com); other hosts and Page-identity calls
 * (`iUser`) are relayed through the service worker. Never throws.
 */
export async function fbFetch(
  url: string,
  init: FbFetchInit = {}
): Promise<FbFetchResult> {
  const res = await rawFbFetch(url, init)
  // services calling fbFetch directly (posting, comments…) report blocks too
  if (JSON_ENDPOINT.test(url)) {
    const blocking = classifyFbResponse(res)
    // expired-token codes are retried by fetchGraphQl after a refresh: it decides, not this layer
    const refreshable = blocking?.code !== undefined && SESSION_ERROR_CODES.has(blocking.code)
    if (blocking && blocking.kind !== "no_response" && !refreshable) noteFbBlockingError(blocking)
  }
  return res
}

async function rawFbFetch(
  url: string,
  init: FbFetchInit
): Promise<FbFetchResult> {
  const { iUser, ...rest } = init
  if (iUser || !isSameOrigin(url)) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(
        {
          action: RUN_FUNC,
          fnPath: "customFetch",
          params: [
            url,
            { credentials: "include", ...rest, ...(iUser ? { iUser } : {}) }
          ]
        },
        (response) => {
          if (chrome.runtime.lastError || !response) {
            return resolve({
              ok: false,
              error: chrome.runtime.lastError?.message ?? "Relay failed"
            })
          }
          resolve({ ok: true, data: response as CustomFetchResult })
        }
      )
    })
  }
  try {
    // the i_user cookie is global: never send a profile request while a Page swap is live
    await waitForPageSwap()
    const res = await fetch(url, { credentials: "include", ...rest })
    const headers: Record<string, string> = {}
    res.headers.forEach((v, k) => (headers[k] = v))
    return {
      ok: true,
      data: {
        ok: res.ok,
        status: res.status,
        statusText: res.statusText,
        body: await res.text(),
        headers
      }
    }
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Network error"
    }
  }
}

export interface FbSessionTokens {
  uid: string
  fbDtsg: string
  /** `LSD` token, sent as `lsd` / `x-fb-lsd` by mutations that need it */
  lsd: string
  /** `SiteData` (`__rev`, `__hsi`, `__spin_*` …) used by comet mutations */
  siteData: Record<string, any>
}

let sessionCache: { at: number; uid: string; tokens: FbSessionTokens } | null =
  null
let sessionInflight: { uid: string; promise: Promise<FbSessionTokens> } | null =
  null
const SESSION_TTL = 30 * 60 * 1000

/** Scrapes `lsd`, a fresh `fb_dtsg` ("" when not found) and `SiteData` from a light page. */
async function scrapeSessionTokens(): Promise<{
  fbDtsg: string
  lsd: string
  siteData: Record<string, any>
}> {
  const res = await fbFetch("https://www.facebook.com/policies_center/")
  const html = res.data?.body ?? ""
  const lsd =
    html.match(
      /\["LSD"\s*,\s*\[\]\s*,\s*\{[\s\S]*?"token"\s*:\s*"([^"]+)"/
    )?.[1] ?? ""
  const fbDtsg =
    html.match(/DTSGInitData",\[\],\{"token":"(.*?)"/)?.[1] ||
    html.match(
      /\["DTSGInitialData"\s*,\s*\[\]\s*,\s*\{[\s\S]*?"token"\s*:\s*"([^"]+)"/
    )?.[1] ||
    ""
  const siteData = parseSafe(
    html.match(/\["SiteData"\s*,\s*\[\]\s*,\s*(\{[\s\S]*?\})/)?.[1],
    {}
  )
  return {
    fbDtsg,
    lsd,
    siteData: siteData && typeof siteData === "object" ? siteData : {}
  }
}

/**
 * uid + fb_dtsg from the verified account, plus `lsd` and `SiteData` scraped
 * from a lightweight facebook.com page (cached 30 min per account). A failed
 * scrape (no `lsd` / `SiteData`) is not cached, and concurrent callers share
 * one in-flight request.
 */
export async function getSessionTokens(
  force = false
): Promise<FbSessionTokens> {
  const uid = getMyUid()
  if (
    !force &&
    sessionCache &&
    sessionCache.uid === uid &&
    Date.now() - sessionCache.at < SESSION_TTL
  ) {
    return sessionCache.tokens
  }
  if (sessionInflight?.uid === uid) return sessionInflight.promise
  const promise = (async () => {
    const scraped = await scrapeSessionTokens()
    const tokens: FbSessionTokens = {
      uid,
      fbDtsg: scraped.fbDtsg || getFbDtsg(),
      lsd: scraped.lsd,
      siteData: scraped.siteData
    }
    const valid =
      !!uid &&
      !!tokens.fbDtsg &&
      !!tokens.lsd &&
      Object.keys(tokens.siteData).length > 0
    if (valid) sessionCache = { at: Date.now(), uid, tokens }
    else if (sessionCache?.uid === uid) sessionCache = null
    return tokens
  })()
  const entry = { uid, promise }
  sessionInflight = entry
  try {
    return await promise
  } finally {
    if (sessionInflight === entry) sessionInflight = null
  }
}

/**
 * Re-reads fb_dtsg from Facebook (after an expired-token error) and stores it
 * on the verified account. Returns the new token, or "" when none was found
 * or it did not change.
 */
export async function refreshFbDtsg(staleDtsg = getFbDtsg()): Promise<string> {
  const tokens = await getSessionTokens(true)
  const fresh = tokens.fbDtsg
  if (!fresh || fresh === staleDtsg) return ""
  const store = useAuthStore.getState()
  const account = store.accounts[ESocialProvider.FACEBOOK]
  if (account && account.id === tokens.uid)
    store.updateAccountData({
      [ESocialProvider.FACEBOOK]: { ...account, fbDtsg: fresh }
    })
  return fresh
}

/** Parses Facebook JSON, stripping the `for (;;);` guard; `isNewLineJson` handles NDJSON (streamed GraphQL) line by line, skipping bad lines. */
export function parseSafe(
  str: any = "",
  fallbackValue: any = {},
  isNewLineJson = false
): any {
  if (str == null) return fallbackValue
  if (typeof str === "object") return str
  const text = String(str)
  const whole = parseFbJson(text)
  if (whole !== undefined) return whole
  if (isNewLineJson) {
    const lines = parseFbJsonLines(text)
    if (lines.length) return lines
  }
  return fallbackValue
}

// ─── Blocking errors (checkpoint / login / rate limit) ───────────────────────

/**
 * Why Facebook refuses every further request for now: continuing a bulk run
 * would only rack up failures (or a harsher block), so callers stop at once.
 */
export type FbBlockKind =
  | "login_required"
  | "checkpoint"
  | "rate_limited"
  | "no_response"

export interface FbBlockingError {
  kind: FbBlockKind
  code?: number
  message: string
}

/** Expired fb_dtsg (1357004) / not logged in (1357001): worth one token refresh. */
const SESSION_ERROR_CODES = new Set([1357001, 1357004])
const BLOCK_CODES: Record<number, FbBlockKind> = {
  1357001: "login_required",
  1357004: "login_required",
  368: "rate_limited",
  1390008: "rate_limited"
}

/** Numeric error codes in a parsed body: classic `error` and GraphQL `errors[].code`. */
function collectErrorCodes(objs: any[]): { code: number; message: string }[] {
  const out: { code: number; message: string }[] = []
  const add = (code: unknown, message: unknown) => {
    const n = Number(code)
    if (Number.isFinite(n) && n > 0)
      out.push({ code: n, message: String(message ?? "") })
  }
  for (const obj of objs) {
    if (!obj || typeof obj !== "object") continue
    if (obj.error != null && typeof obj.error !== "object")
      add(obj.error, obj.errorSummary || obj.errorDescription)
    if (obj.error && typeof obj.error === "object")
      add(obj.error.code, obj.error.message)
    if (Array.isArray(obj.errors))
      for (const e of obj.errors)
        add(e?.code ?? e?.api_error_code, e?.summary || e?.message)
  }
  return out
}

/**
 * Classifies a Facebook response that means "stop now": checkpoint, logged
 * out / expired token, action block or rate limit (codes 1357001, 1357004,
 * 368, 1390008), an HTML page instead of JSON, or no response at all
 * (`null`, as `fetchGraphQl` returns when it gives up). `null` = not blocking.
 */
export function classifyFbResponse(
  res: FbFetchResult | null | undefined
): FbBlockingError | null {
  if (!res) return { kind: "no_response", message: "No response from Facebook" }
  const data = res.data
  if (!data) return null
  if (data.status === 429)
    return { kind: "rate_limited", code: 429, message: "Too many requests" }
  const body = (data.body ?? "").trim()
  if (/^<(!doctype|html)/i.test(body)) {
    return /checkpoint/i.test(body)
      ? { kind: "checkpoint", message: "Facebook checkpoint" }
      : { kind: "login_required", message: "Facebook returned a login page" }
  }
  const found = collectErrorCodes(parseFbJsonLines(body)).find(
    (e) => BLOCK_CODES[e.code]
  )
  if (!found) return null
  const kind = /checkpoint/i.test(found.message)
    ? "checkpoint"
    : BLOCK_CODES[found.code]
  return { kind, code: found.code, message: found.message || kind }
}

let lastBlockingError: (FbBlockingError & { at: number }) | null = null

/**
 * Returns (and clears) the last blocking error seen by `fetchGraphQl` /
 * `fbFetch`; with `maxAgeMs`, an older one is dropped (it belongs to an
 * earlier run, not to the request that just failed).
 */
export function takeFbBlockingError(maxAgeMs = Infinity): FbBlockingError | null {
  const e = lastBlockingError
  lastBlockingError = null
  if (!e || Date.now() - e.at > maxAgeMs) return null
  const { at: _at, ...error } = e
  return error
}

/** Records a blocking error so bulk runs stop (`takeFbBlockingError`). */
export function noteFbBlockingError(e: FbBlockingError | null): void {
  if (e) lastBlockingError = { ...e, at: Date.now() }
}

/** JSON endpoints whose HTML / error answers mean a block (HTML pages fetched on purpose are not) */
const JSON_ENDPOINT = /\/api\/graphql|\/ajax\//

let requestCounter = 1
let error429Count = 0

/** Surfaces rate-limit / critical GraphQL errors as toasts. Returns true when the request should be retried (429). */
function checkErrorResponse(
  response: CustomFetchResult | undefined,
  t?: (key: string) => string
): boolean {
  if (response?.status === 429) {
    error429Count++
    // one sticky toast (fixed id) instead of a new one per attempt
    toast.error(
      `${error429Count} - 🔒 ${t ? t("shared_error_429_title") : "Facebook returned Error 429: Too many requests"}`,
      {
        id: "fb-429",
        description: t
          ? t("shared_error_429_description")
          : "Increase the wait time, reduce concurrency or change your IP, then try again.",
        duration: Infinity
      }
    )
    return true
  }
  const parsed = parseSafe(response?.body, {}, true)
  const critical =
    (Array.isArray(parsed) ? parsed[0] : parsed)?.errors?.find(
      (e: any) => e.severity === "CRITICAL"
    ) || parsed?.error
  if (critical) {
    const summary = critical.summary || parsed?.errorSummary || ""
    const description =
      critical.description || parsed?.errorDescription || critical.message || ""
    if (summary || description) {
      toast.error("Facebook response Error", {
        id: `fb-error-${summary}`,
        description: [summary, critical.debug_info, description]
          .filter(Boolean)
          .join(". "),
        duration: Infinity
      })
    }
  }
  return false
}

/**
 * POSTs to Facebook GraphQL with the standard comet params (`__a`, `__comet_req`,
 * `__user`, `fb_dtsg`, …) merged in. Retries up to 5 times on HTTP 429 with exponential backoff.
 * Returns `{ ok, data: { status, body, … } }` so callers read `res?.data?.body`.
 */
export async function fetchGraphQl(
  params: any = {},
  options: any = {}
): Promise<FbFetchResult | null> {
  const {
    url = "https://www.facebook.com/api/graphql/",
    autoAddParams = true,
    customParams = {},
    customHeaders = {},
    autoRetry = true,
    t
  } = options

  let dtsg = getFbDtsg()
  if (!dtsg) {
    toast.error("Missing fb_dtsg token", {
      description: "Please verify your Facebook account and try again"
    })
    noteFbBlockingError({
      kind: "login_required",
      message: "Missing fb_dtsg token"
    })
    return null
  }

  const initialDtsg = dtsg
  const headers: Record<string, string> = {}
  let merged: Record<string, any> | null = null
  if (typeof params !== "string") {
    const friendlyName: string =
      params.fb_api_req_friendly_name ||
      customParams.fb_api_req_friendly_name ||
      ""
    if (friendlyName) headers["X-FB-Friendly-Name"] = friendlyName
    merged = {
      ...(autoAddParams
        ? {
            dpr: 1,
            __a: 1,
            __aaid: 0,
            __ccg: "GOOD",
            __comet_req: 15,
            __user: getMyUid(),
            __req: (requestCounter++).toString(36),
            server_timestamps: true,
            fb_dtsg: dtsg
          }
        : {}),
      ...customParams,
      ...params
    }
  }
  const buildBody = (): string => {
    if (!merged) return "&q=" + encodeURIComponent(params) + "&fb_dtsg=" + dtsg
    // after a refresh, swap the stale token wherever the request carries one
    return wrapGraphQlParams(
      dtsg !== initialDtsg && "fb_dtsg" in merged
        ? { ...merged, fb_dtsg: dtsg }
        : merged
    )
  }

  let refreshed = false
  for (let attempt = 0; ; attempt++) {
    const res = await fbFetch(url, {
      method: "POST",
      body: buildBody(),
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        ...headers,
        ...customHeaders
      }
    })
    const block = classifyFbResponse(res)
    // expired fb_dtsg / logged-out token: re-read it once and replay
    if (block?.code && SESSION_ERROR_CODES.has(block.code) && !refreshed) {
      refreshed = true
      const fresh = await refreshFbDtsg(dtsg)
      if (fresh) {
        dtsg = fresh
        attempt--
        continue
      }
    }
    const shouldRetry = checkErrorResponse(res.data, t)
    if (!shouldRetry || !autoRetry) {
      noteFbBlockingError(block)
      return res
    }
    if (attempt >= 5) {
      noteFbBlockingError({
        kind: "rate_limited",
        code: 429,
        message: "Too many requests"
      })
      return null
    }
    // exponential backoff with jitter: ~5s, 10s, 20s, 40s, 80s
    const wait = 5000 * 2 ** attempt + Math.floor(Math.random() * 1000)
    toast.info(
      `Waiting ${Math.round(wait / 1000)}s to retry API... ${attempt + 1}/5`,
      { id: "fb-429-retry", duration: wait }
    )
    await delay(wait)
  }
}

const routeDefCache: Record<string, any> = {}

const isNonEmpty = (v: any) =>
  Array.isArray(v)
    ? v.length > 0
    : !!v && typeof v === "object" && Object.keys(v).length > 0

/** Resolves a facebook.com route (e.g. `/<uid>/following`) to its comet route definition. Only successful, non-empty results are cached, per account. */
export async function getRouteDefinition(
  routeUrl: string,
  useCache = true
): Promise<any> {
  const key = `${getMyUid()}:${routeUrl}`
  if (useCache && routeDefCache[key]) return routeDefCache[key]
  const res = await fetchGraphQl(
    {
      client_previous_actor_id: getMyUid(),
      route_url: routeUrl,
      routing_namespace: "fb_comet"
    },
    { url: "https://www.facebook.com/ajax/route-definition/" }
  )
  const response = parseSafe(res?.data?.body, [], true)
  if (useCache && !classifyFbResponse(res) && isNonEmpty(response))
    routeDefCache[key] = response
  return response
}
