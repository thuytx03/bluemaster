const FB_GUARD = /^\s*for\s*\(;;\);/

/** Removes Facebook's `for (;;);` anti-JSON-hijacking prefix. */
export function stripFbGuard(text: string): string {
  return text.replace(FB_GUARD, "")
}

/**
 * Canonical Facebook body parser: strips the `for (;;);` guard and parses the
 * body as one JSON value; when that fails (NDJSON / streamed GraphQL), every
 * non-blank line is parsed on its own and bad lines are skipped.
 * Returns the parsed values (a single JSON array body is returned as-is,
 * a single object as `[obj]`); `[]` when nothing parses.
 */
export function parseFbJsonLines(rawText: unknown): Record<string, unknown>[] {
  if (rawText == null || rawText === "") return []
  if (typeof rawText === "object")
    return Array.isArray(rawText)
      ? (rawText as Record<string, unknown>[])
      : [rawText as Record<string, unknown>]
  const cleaned = stripFbGuard(String(rawText)).trim()
  if (!cleaned) return []
  try {
    const whole = JSON.parse(cleaned)
    if (Array.isArray(whole)) return whole as Record<string, unknown>[]
    return whole && typeof whole === "object"
      ? [whole as Record<string, unknown>]
      : []
  } catch {
    /* NDJSON: parse line by line */
  }
  const out: Record<string, unknown>[] = []
  for (const line of cleaned.split(/\r?\n/)) {
    const l = stripFbGuard(line).trim()
    if (!l) continue
    try {
      const v = JSON.parse(l)
      if (v && typeof v === "object") out.push(v as Record<string, unknown>)
    } catch {
      /* skip the bad line, keep the others */
    }
  }
  return out
}

/**
 * Parses a whole Facebook JSON body (guard stripped); `undefined` when it is
 * not a single JSON value.
 */
export function parseFbJson(rawText: string): unknown {
  try {
    return JSON.parse(stripFbGuard(rawText))
  } catch {
    return undefined
  }
}

/** Outermost `{…}` of a body with junk around it, parsed; `undefined` on failure. */
function parseOutermostObject(text: string): Record<string, unknown> | undefined {
  const s = text.indexOf("{")
  const e = text.lastIndexOf("}")
  if (s === -1 || e <= s) return undefined
  try {
    return JSON.parse(text.substring(s, e + 1)) as Record<string, unknown>
  } catch {
    return undefined
  }
}

/**
 * Parse raw GraphQL response body (multi-line JSON, "for (;;);" prefix) into chunks.
 * Facebook sometimes returns 2+ JSON objects on separate lines:
 *   chunks[0] → data (edges)
 *   chunks[1] → may contain page_info separately
 * A malformed line is skipped instead of dropping the whole response.
 */
export function parseGraphqlChunks(rawText: string): Record<string, unknown>[] {
  return parseFbJsonLines(rawText)
}

/**
 * Deep-get a value from an unknown object by chained keys.
 * Returns undefined if any key is missing or the value is not an object.
 */
export function deepGet<T = unknown>(
  obj: unknown,
  ...keys: string[]
): T | undefined {
  let cur: unknown = obj
  for (const k of keys) {
    if (!cur || typeof cur !== "object") return undefined
    cur = (cur as Record<string, unknown>)[k]
  }
  return cur as T
}

type TFunction = (
  key: string,
  params?: Record<string, string | number>
) => string

/**
 * Parse a single GraphQL response body (handles "for (;;);" prefix, multi-line fallback).
 * Throws if no valid JSON found.
 */
export function parseGraphqlResponse(
  text: string,
  t?: TFunction
): Record<string, unknown> {
  const whole = parseFbJson(text)
  if (whole && typeof whole === "object")
    return whole as Record<string, unknown>
  const cleaned = stripFbGuard(text)
  const outer = parseOutermostObject(cleaned)
  if (outer) return outer
  const withData = parseFbJsonLines(cleaned).find((o) => o.data)
  if (withData) return withData
  throw new Error(
    t
      ? t("shared_graphql_response_parse_error")
      : "Could not parse the response from Facebook"
  )
}

/**
 * Parse a JSON-only response body (for video upload etc), strips "for (;;);".
 */
export function parseJsonResponse(text: string): Record<string, unknown> {
  const whole = parseFbJson(text)
  if (whole && typeof whole === "object")
    return whole as Record<string, unknown>
  return parseOutermostObject(stripFbGuard(text)) ?? {}
}

/** Decode a base64 story ID to numeric post ID. */
export function postIdFromStory(
  storyId: string | null | undefined
): string | null {
  if (!storyId) return null
  try {
    const safe = String(storyId).replace(/-/g, "+").replace(/_/g, "/")
    const pad = safe.length % 4 ? "=".repeat(4 - (safe.length % 4)) : ""
    const decoded = atob(safe + pad)
    const parts = decoded.split(":")
    const pid = parts[parts.length - 1]
    return /^\d+$/.test(pid) ? pid : null
  } catch {
    return null
  }
}

/** Extract CRITICAL/ERROR entries from a parsed GraphQL response array. */
export function collectCriticalErrors(
  objs: Record<string, unknown>[]
): Array<{ message?: string; summary?: string }> {
  const errs: Array<{ message?: string; summary?: string }> = []
  for (const obj of objs) {
    const errors = obj?.errors as
      | Array<{ severity?: string; message?: string; summary?: string }>
      | undefined
    if (!Array.isArray(errors)) continue
    for (const e of errors) {
      if (e.severity === "CRITICAL" || e.severity === "ERROR") errs.push(e)
    }
  }
  return errs
}

/** Extract video ID from a raw response string. */
export function extractVideoId(text: string): string | null {
  const m = text.match(/"video_id"\s*:\s*"?(\d+)"?/)
  return m ? m[1] : null
}

/**
 * Canonical deep key search: returns the value of the nearest `key` (checked
 * at each level before descending, max depth 15) whose value passes
 * `condition(value, parent)`; `null` when none.
 */
export function findDeep(
  obj: unknown,
  key: string,
  condition: (value: unknown, parent: Record<string, unknown>) => boolean = () =>
    true,
  depth = 0
): unknown {
  if (depth > 15 || !obj || typeof obj !== "object") return null
  const rec = obj as Record<string, unknown>
  if (!Array.isArray(obj) && key in rec && condition(rec[key], rec))
    return rec[key]
  for (const v of Object.values(rec)) {
    const found = findDeep(v, key, condition, depth + 1)
    if (found !== null) return found
  }
  return null
}

/** Recursively search for `__typename === 'Group'` and return its `id`. */
export function findGroupIdInSections(obj: unknown, depth = 0): string | null {
  if (depth > 15 || !obj || typeof obj !== "object") return null
  const rec = obj as Record<string, unknown>
  if (rec.__typename === "Group" && rec.id) return String(rec.id)
  const vals = Array.isArray(obj) ? (obj as unknown[]) : Object.values(rec)
  for (const v of vals) {
    const found = findGroupIdInSections(v, depth + 1)
    if (found) return found
  }
  return null
}

/** Field parsers for Facebook profile nodes (a plain object: callers use `FacebookParser.parseX`) */
export const FacebookParser = {
  parseGender(
    gender: string | null | undefined
  ): "Male" | "Female" | "Other" {
    return gender
      ? gender === "MALE"
        ? "Male"
        : gender === "FEMALE"
          ? "Female"
          : "Other"
      : "Other"
  },

  parseMutualFriends(text: string | null | undefined): number {
    if (!text) return 0
    // Matches both English ("X mutual friend") and Vietnamese ("X bạn chung")
    const match = text.match(/^(\d+)/)
    return match ? parseInt(match[1], 10) : 0
  },

  parseStatus(
    statusValue: unknown,
    userType: string | null | undefined
  ): "Deactivated" | "Active" {
    return statusValue === null || userType === "RestrictedUser"
      ? "Deactivated"
      : "Active"
  },

  parseProfilePic(
    profilePic: { uri?: string } | null | undefined
  ): string {
    return profilePic?.uri || ""
  },

  parseFacebookUrl(
    usernameOrId: string | number | null | undefined,
    fallbackUrl: string | null | undefined
  ): string {
    return fallbackUrl || `https://facebook.com/${usernameOrId}`
  },

  parseFollowerCount(text: string | null | undefined): string {
    if (!text) return "0"
    const match = text.match(/([\d.]+[KMB]?)/i)
    return match ? match[1] : "0"
  },

  parseTimestamp(timestamp: number | null | undefined): string {
    if (!timestamp) return "Never"
    return (
      timestamp > 1e10 ? new Date(timestamp) : new Date(timestamp * 1e3)
    ).toLocaleDateString()
  },

  parseVerificationStatus(
    isVerified: boolean | null | undefined | unknown
  ): "Verified" | "Not Verified" {
    return isVerified ? "Verified" : "Not Verified"
  },

  parseNumber(
    value: string | number | null | undefined,
    fallback = 0
  ): number {
    if (value == null) return fallback
    const parsed = typeof value === "number" ? value : parseInt(value, 10)
    return isNaN(parsed) ? fallback : parsed
  }
}
