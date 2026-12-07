/**
 * Facebook link parsing shared by the tools (Feed Focus, Page Inviter …):
 * tells a profile / Page link from a group link and gives its numeric id or
 * its vanity slug.
 */

/** First path segments of facebook.com URLs that are not a profile / page vanity name. */
const RESERVED = new Set([
  "groups",
  "watch",
  "reel",
  "reels",
  "stories",
  "photo",
  "photo.php",
  "photos",
  "videos",
  "events",
  "marketplace",
  "gaming",
  "pages",
  "permalink.php",
  "story.php",
  "hashtag",
  "share",
  "sharer",
  "messages",
  "notifications",
  "friends",
  "saved",
  "bookmarks",
  "memories",
  "ads",
  "business",
  "help",
  "settings",
  "privacy",
  "policies",
  "login",
  "home.php",
  "search",
  "l.php",
  "people",
  "profile.php",
  "posts",
  "media",
  "live",
  "fundraisers",
  "commerce",
  "dialog",
  "plugins",
  "legal"
])

export interface ParsedFbLink {
  kind: "profile" | "group" | "other"
  id?: string
  slug?: string
}

export const isNumericId = (v: string) => /^\d{5,}$/.test(v)

/** Classifies a facebook.com link as a profile / page or a group, with its id or vanity slug. */
export function parseFbLink(href: string): ParsedFbLink {
  let url: URL
  try {
    url = new URL(href, "https://www.facebook.com")
  } catch {
    return { kind: "other" }
  }
  if (!/(^|\.)facebook\.com$/.test(url.hostname)) return { kind: "other" }
  const parts = url.pathname.split("/").filter(Boolean)
  const [first, second, third, fourth] = parts

  if (first === "groups" && second) {
    // /groups/<group>/user/<uid>/ is a member link inside a group post
    if (third === "user" && fourth && isNumericId(fourth))
      return { kind: "profile", id: fourth }
    return isNumericId(second)
      ? { kind: "group", id: second }
      : { kind: "group", slug: second.toLowerCase() }
  }
  if (first === "profile.php") {
    const id = url.searchParams.get("id")
    return id ? { kind: "profile", id } : { kind: "other" }
  }
  if (first === "people" && third && isNumericId(third))
    return { kind: "profile", id: third }
  if (
    first &&
    parts.length <= 2 &&
    !RESERVED.has(first.toLowerCase()) &&
    !first.includes(".php")
  ) {
    return isNumericId(first)
      ? { kind: "profile", id: first }
      : { kind: "profile", slug: first.toLowerCase() }
  }
  return { kind: "other" }
}

