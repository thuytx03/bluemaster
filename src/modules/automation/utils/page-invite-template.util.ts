/**
 * Invite request templates of the Page Inviter: the GraphQL mutation Facebook's
 * "Invite friends" dialog sends, rebuilt for another Page / other invitees.
 * Kept free of React / UI imports: the MAIN-world capture script uses it too.
 */
import type { CapturedInviteTemplate } from "src/modules/automation/types/page-inviter.types"
import { isNumericId } from "src/modules/facebook/utils/fb-link.util"

/** Invitee id arrays inside a variables object: arrays of numeric-string ids. */
function findInviteeArrays(node: unknown, path: string[] = [], out: string[][] = []) {
  if (Array.isArray(node)) {
    if (node.length > 0 && node.every((v) => typeof v === "string" && isNumericId(v))) out.push(path)
    else node.forEach((v, i) => findInviteeArrays(v, [...path, String(i)], out))
  } else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) findInviteeArrays(v, [...path, k], out)
  }
  return out
}

export function countTemplateInvitees(variables: unknown): number {
  let max = 0
  for (const path of findInviteeArrays(variables)) {
    const arr = path.reduce<any>((n, k) => n?.[k], variables)
    if (Array.isArray(arr)) max = Math.max(max, arr.length)
  }
  return max
}

/** Invite flows that are not "invite friends to this Page" */
const OTHER_INVITE = /group|event|messenger|call|room|channel|community|live|collab|admin|moderator|role/i

/** Friendly name of a "invite friends to this Page" GraphQL mutation. */
export const isPageInviteMutationName = (name: string) =>
  /invite/i.test(name) && /mutation/i.test(name) && !OTHER_INVITE.test(name)

/**
 * Validates a template before it is stored or replayed. Templates come from a
 * window event any page script could fire, so nothing in them is trusted:
 * the name must be a Page-invite mutation, the doc_id a real one, the request
 * must have succeeded, its variables must hold an invitee list and a Page id
 * distinct from the sender (a capture made while acting as the Page is
 * rejected), and the invitee count is recomputed here.
 */
export function sanitizeTemplate(raw: unknown): CapturedInviteTemplate | null {
  if (!raw || typeof raw !== "object") return null
  const t = raw as Partial<CapturedInviteTemplate>
  if (typeof t.friendlyName !== "string" || !isPageInviteMutationName(t.friendlyName)) return null
  if (typeof t.docId !== "string" || !/^\d{10,}$/.test(t.docId)) return null
  if (typeof t.actorUid !== "string" || !isNumericId(t.actorUid)) return null
  if (t.responseOk !== true && !t.builtIn) return null
  if (!t.variables || typeof t.variables !== "object") return null
  const sampleInviteeCount = countTemplateInvitees(t.variables)
  if (!sampleInviteeCount) return null
  const pageIds = capturedPageIds(t.variables, t.actorUid)
  if (!pageIds.size || pageIds.has(t.actorUid)) return null
  return {
    friendlyName: t.friendlyName,
    docId: t.docId,
    variables: t.variables,
    actorUid: t.actorUid,
    pageUrl: typeof t.pageUrl === "string" ? t.pageUrl : "",
    capturedAt: typeof t.capturedAt === "number" ? t.capturedAt : 0,
    sampleInviteeCount,
    responseOk: true,
    ...(t.builtIn ? { builtIn: true } : {})
  }
}

/**
 * Invite mutation of the new Pages experience (profile plus), recorded from
 * Facebook's "Invite friends" dialog on 2026-12-07. Used until this browser
 * learns a newer one (Facebook rotates doc_ids).
 */
export const BUILTIN_INVITE_TEMPLATE: CapturedInviteTemplate = {
  friendlyName: "useCometProfilePlusSendFriendFollowerInviteMutation",
  docId: "28378299345096908",
  variables: {
    input: {
      actor_id: "100000000000001",
      client_mutation_id: "1",
      invitee_ids: ["100000000000002"],
      invitee_type: "FRIENDS",
      profile_id: "100000000000003",
      referrer: "FRIEND_INVITER",
      use_group_selector: false
    }
  },
  actorUid: "100000000000001",
  pageUrl: "",
  capturedAt: Date.UTC(2026, 11, 7),
  sampleInviteeCount: 1,
  responseOk: true,
  builtIn: true
}

/** The template the api engine uses: the newest learnt mutation, else the built-in one. */
export const pickTemplate = (templates: CapturedInviteTemplate[]): CapturedInviteTemplate =>
  templates.map(sanitizeTemplate).find((t): t is CapturedInviteTemplate => !!t) ?? BUILTIN_INVITE_TEMPLATE

const PAGE_KEY = /page|profile|target|object|entity|node/i

/**
 * Ids of the Page inside captured variables: numeric ids under a page-like
 * key, or the only id left that is neither the sender nor an invitee.
 */
function capturedPageIds(variables: unknown, actorUid: string): Set<string> {
  const inviteePaths = new Set(findInviteeArrays(variables).map((p) => p.join(".")))
  const otherIds = new Set<string>()
  const pageKeyed = new Set<string>()
  const walk = (node: any, path: string[], key: string) => {
    if (inviteePaths.has(path.join("."))) return
    if (typeof node === "string" && isNumericId(node)) {
      if (node !== actorUid) {
        otherIds.add(node)
        if (PAGE_KEY.test(key)) pageKeyed.add(node)
      } else if (PAGE_KEY.test(key) && key !== "actor_id") pageKeyed.add(node)
      return
    }
    if (node && typeof node === "object")
      for (const [k, v] of Object.entries(node)) walk(v, [...path, k], k)
  }
  walk(variables, [], "")
  return pageKeyed.size ? pageKeyed : otherIds.size === 1 ? otherIds : new Set<string>()
}

/**
 * Rebuilds a captured invite mutation for another Page and other invitees:
 * - every array of numeric ids becomes `inviteeIds`,
 * - the captured account uid becomes `actorUid`,
 * - numeric ids under a page-like key (or the only other id left) become `pageId`,
 * - `client_mutation_id` is renewed.
 */
export function buildVariables(
  template: CapturedInviteTemplate,
  opts: { pageId: string; inviteeIds: string[]; actorUid: string }
): unknown {
  const vars = JSON.parse(JSON.stringify(template.variables ?? {}))
  const inviteePaths = new Set(findInviteeArrays(vars).map((p) => p.join(".")))

  const pageIds = capturedPageIds(vars, template.actorUid)

  // Pass 2: rewrite
  const rewrite = (node: any, path: string[]): any => {
    if (inviteePaths.has(path.join("."))) return [...opts.inviteeIds]
    if (typeof node === "string" && isNumericId(node)) {
      if (node === template.actorUid) return opts.actorUid
      if (pageIds.has(node)) return opts.pageId
      return node
    }
    if (Array.isArray(node)) return node.map((v, i) => rewrite(v, [...path, String(i)]))
    if (node && typeof node === "object") {
      const out: Record<string, any> = {}
      for (const [k, v] of Object.entries(node)) {
        out[k] =
          k === "client_mutation_id"
            ? String(Date.now() % 100000)
            : rewrite(v, [...path, k])
      }
      return out
    }
    return node
  }
  return rewrite(vars, [])
}

// ------------------------------------------------------------- responses

const BLOCK_PATTERN =
  /limit|giới hạn|tạm thời|temporar|block|chặn|spam|too many|quá nhiều|can't use this feature|không thể sử dụng tính năng|1390008|1545012|\b368\b/i

/** Reads a GraphQL invite response: ok, or the error and whether it means "rate-limited". */
export function classifyInviteResponse(parsed: any, httpStatus?: number): {
  ok: boolean
  blocked: boolean
  msg: string
  invitedIds?: string[]
} {
  if (httpStatus === 429)
    return { ok: false, blocked: true, msg: "HTTP 429" }
  const first = Array.isArray(parsed) ? parsed[0] : parsed
  if (!first || typeof first !== "object")
    return { ok: false, blocked: false, msg: "Empty response" }
  const errors: any[] = first.errors ?? (first.error ? [first] : [])
  if (errors.length) {
    const msg = errors
      .map((e) =>
        [e.summary ?? e.errorSummary, e.description ?? e.errorDescription ?? e.message, e.code ?? e.error]
          .filter((x) => x != null && x !== "")
          .join(" · ")
      )
      .join(" | ")
    return { ok: false, blocked: BLOCK_PATTERN.test(msg), msg: msg || "GraphQL error" }
  }
  if (first.data == null) return { ok: false, blocked: false, msg: "No data" }
  // e.g. data.profile_plus_send_friend_follower_invite.invitees[].id
  const payload = Object.values(first.data)[0] as any
  if (payload == null) return { ok: false, blocked: false, msg: "Empty mutation result" }
  const invitees: any[] | undefined = Array.isArray(payload?.invitees) ? payload.invitees : undefined
  return {
    ok: true,
    blocked: false,
    msg: "OK",
    ...(invitees ? { invitedIds: invitees.map((i) => String(i?.id ?? "")).filter(Boolean) } : {})
  }
}
