import dayjs from "dayjs"

import { normalizeForSearch } from "src/configs/tools.config"
import type {
  InviteCandidate,
  PageInviterAudience
} from "src/modules/automation/types/page-inviter.types"
import { isNumericId, parseFbLink } from "src/modules/facebook/utils/fb-link.util"

/** Splits a textarea into trimmed non-empty entries (lines, commas, semicolons). */
export const splitList = (text: string): string[] =>
  text
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)

/** A typed facebook.com link or a bare `path` (username / id), read with the shared link parser. */
const parseLinkish = (text: string) =>
  parseFbLink(/^(https?:\/\/|www\.|m\.|facebook\.com|fb\.com)/i.test(text) ? (/^https?:/i.test(text) ? text : `https://${text}`) : `/${text}`)

// ------------------------------------------------------------- invitees

export interface InviteeTokens {
  /** Numeric uids, in order, without duplicates */
  uids: string[]
  /** Tokens naming a profile by username (as typed: link or bare username), to resolve into uids */
  usernames: { token: string; username: string }[]
}

/**
 * Reads pasted invitees: one per line / comma / semicolon / space. A number,
 * `profile.php?id=` or `/people/<name>/<id>` gives a uid; a
 * `facebook.com/<username>` link (or a bare username) is kept for resolving.
 * Digits inside a username (`jane.doe.92188`) are never read as a uid.
 */
export function parseInviteeTokens(text: string): InviteeTokens {
  const uids: string[] = []
  const usernames: InviteeTokens["usernames"] = []
  for (const raw of text.split(/[\s,;|]+/)) {
    const token = raw.trim()
    if (!token) continue
    if (isNumericId(token)) {
      if (!uids.includes(token)) uids.push(token)
      continue
    }
    // a bare word must look like a username (letters, digits, dots), not a name
    const isLink = /facebook\.com|fb\.com|^www\.|^m\.|^https?:/i.test(token)
    if (!isLink && !(/^[a-z0-9.]{3,50}$/i.test(token) && /[a-z]/i.test(token))) continue
    const link = parseLinkish(token)
    if (link.kind !== "profile") continue
    if (link.id) {
      if (!uids.includes(link.id)) uids.push(link.id)
    } else if (link.slug) usernames.push({ token, username: link.slug })
  }
  return { uids, usernames }
}

/** Numeric uids found in pasted text (usernames not resolved yet are left out). */
export const parseUidList = (text: string): string[] => parseInviteeTokens(text).uids

// ------------------------------------------------------------- page links

/**
 * Reads a Page typed by the user (numeric id, username or facebook.com link):
 * its numeric id when the text holds one, its slug, and a link to open it.
 */
export function parsePageInput(
  input: string
): { id: string; slug: string; url: string } | null {
  const text = input.trim()
  if (!text) return null
  const link = isNumericId(text) ? { kind: "profile" as const, id: text } : parseLinkish(text)
  if (link.kind !== "profile") return null
  if (link.id) return { id: link.id, slug: link.id, url: `https://www.facebook.com/profile.php?id=${link.id}` }
  return link.slug ? { id: "", slug: link.slug, url: `https://www.facebook.com/${link.slug}` } : null
}

/** The tab is on this Page (compares the numeric id or the username in the URL). */
export function isOnPage(locationHref: string, page: { id: string; url: string }): boolean {
  const here = parsePageInput(locationHref)
  if (!here) return false
  if (page.id && here.id === page.id) return true
  const target = parsePageInput(page.url)
  return !!target && here.slug.toLowerCase() === target.slug.toLowerCase()
}

// ------------------------------------------------------------- audience

const matchesAny = (name: string, keywords: string[]) => {
  const n = normalizeForSearch(name)
  return keywords.some((k) => n.includes(normalizeForSearch(k)))
}

/** Friends left after the audience filters and the "already invited" history. */
export function filterCandidates(
  friends: InviteCandidate[],
  audience: PageInviterAudience,
  invited: Record<string, number>
): InviteCandidate[] {
  const include = audience.source === "list" ? new Set(parseUidList(audience.includeUids)) : null
  const exclude = new Set(parseUidList(audience.excludeUids))
  const excludeKw = splitList(audience.excludeKeywords)
  const includeKw = splitList(audience.includeKeywords)

  return friends.filter((f) => {
    if (include && !include.has(f.id)) return false
    if (exclude.has(f.id)) return false
    if (audience.skipInvited && (invited[f.id] || invited[`name:${f.name}`])) return false
    if (audience.gender !== "all" && f.gender && !matchesGender(f.gender, audience.gender))
      return false
    if (excludeKw.length && matchesAny(f.name, excludeKw)) return false
    if (includeKw.length && !matchesAny(f.name, includeKw)) return false
    return true
  })
}

/** Name-only filter used by the dom engine, which sees names but no uids. */
export function nameAllowed(
  name: string,
  audience: PageInviterAudience,
  invited: Record<string, number>
): boolean {
  if (!name) return true
  if (audience.skipInvited && invited[`name:${name}`]) return false
  const excludeKw = splitList(audience.excludeKeywords)
  const includeKw = splitList(audience.includeKeywords)
  if (excludeKw.length && matchesAny(name, excludeKw)) return false
  if (includeKw.length && !matchesAny(name, includeKw)) return false
  return true
}

function matchesGender(value: string, want: "male" | "female") {
  const v = value.toLowerCase()
  if (want === "male") return v === "male" || v === "nam"
  return v === "female" || v === "nữ" || v === "nu"
}

/** `HH:mm:ss DD/MM` for logs and history */
export const formatTime = (ts: number) => dayjs(ts).format("HH:mm:ss DD/MM")
