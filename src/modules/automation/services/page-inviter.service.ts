import { fetchAllFriends } from "src/modules/account/services/friends.service"
import type {
  CapturedInviteTemplate,
  InvitableFriends,
  InviteCandidate,
  InviteTargetPage,
  SendResult
} from "src/modules/automation/types/page-inviter.types"
import {
  buildVariables,
  classifyInviteResponse
} from "src/modules/automation/utils/page-invite-template.util"
import {
  parseInviteeTokens,
  parsePageInput
} from "src/modules/automation/utils/page-inviter.util"
import {
  fetchGraphQl,
  getMyUid
} from "src/modules/facebook/services/fb-graphql.service"
import { getUserID } from "src/modules/facebook/utils/facebook.util"
import { parseGraphqlChunks } from "src/modules/facebook/utils/fb-parser.util"
import { getPageList } from "src/modules/inbox/services/inbox.service"

/** Pages the account manages, as invite targets. */
export async function fetchManagedPages(
  uid: string
): Promise<InviteTargetPage[]> {
  const res = await getPageList(uid).catch(() => null)
  if (!res?.success) return []
  return (res.data?.pages ?? [])
    .filter((p) => p.type === "page")
    .map((p) => {
      // Invites go to the Page's profile id; the legacy delegate id is rejected
      const id = p.profileId || p.id
      return {
        id,
        name: p.name || id,
        avatar: p.avatar || undefined,
        url: `https://www.facebook.com/profile.php?id=${id}`
      }
    })
}

/** Facebook's own "Invite friends" dialog query (new Pages experience). */
const INVITE_DIALOG_QUERY = {
  name: "ProfilePlusFollowerInviteDialogQuery",
  docId: "28795275773405713"
}

/** Runs one GraphQL request as the current account; first response chunk (parsed) and the HTTP status. */
async function runGraphQl(
  friendlyName: string,
  docId: string,
  variables: unknown
): Promise<{ first: any; status?: number; error?: string }> {
  const actorUid = getMyUid()
  const res = await fetchGraphQl(
    {
      av: actorUid,
      fb_api_caller_class: "RelayModern",
      fb_api_req_friendly_name: friendlyName,
      doc_id: docId,
      variables
    },
    { autoRetry: false }
  )
  if (!res?.ok || !res.data) return { first: null, error: res?.error ?? "Request failed" }
  return { first: parseGraphqlChunks(res.data.body)[0] ?? null, status: res.data.status }
}

/** Runs the invite dialog query; its `data` holds the Page profile and the invitable friends. Null on failure. */
async function queryInviteDialog(pageId: string): Promise<any | null> {
  try {
    const { first } = await runGraphQl(INVITE_DIALOG_QUERY.name, INVITE_DIALOG_QUERY.docId, {
      profileID: pageId,
      scale: 1
    })
    if (!first?.data || first?.errors?.length) return null
    return first.data
  } catch {
    return null
  }
}

/** Name and picture of a Page, from the invite dialog query (the page HTML only says "Facebook"). */
export async function fetchPageProfile(
  pageId: string
): Promise<{ name: string; avatar?: string } | null> {
  const profile = (await queryInviteDialog(pageId))?.profile
  if (!profile?.name) return null
  return { name: profile.name, avatar: profile.profile_picture?.uri }
}

/** Numeric id behind a facebook.com username (shared resolver of the UID tools, cached per session). */
async function uidOf(username: string): Promise<string | null> {
  const res = await getUserID(`https://www.facebook.com/${username}`)
  return res.status === 200 && res.data ? String(res.data) : null
}

/**
 * Turns a typed id / username / link into a Page: numeric id (a username is
 * resolved), real name and picture. Null when the text is not a Facebook link.
 */
export async function resolvePage(
  input: string
): Promise<InviteTargetPage | null> {
  const parsed = parsePageInput(input)
  if (!parsed) return null
  const id = parsed.id || (await uidOf(parsed.slug)) || ""
  const profile = id ? await fetchPageProfile(id) : null
  return {
    id,
    name: profile?.name || parsed.slug,
    avatar: profile?.avatar,
    url: id ? `https://www.facebook.com/profile.php?id=${id}` : parsed.url
  }
}

/** Short-lived copy of each Page's invitable list, so the picker does not reload (and flash) on every remount */
const INVITABLE_TTL = 2 * 60 * 1000
const invitableCache = new Map<string, { at: number; data: InvitableFriends }>()

/** The cached invitable list of a Page, if fetched in the last 2 minutes. */
export function peekInvitableFriends(pageId: string): InvitableFriends | null {
  const hit = invitableCache.get(pageId)
  return hit && Date.now() - hit.at < INVITABLE_TTL ? hit.data : null
}

/** Drops the cached lists (after a run: the people just invited are no longer invitable). */
export function clearInvitableCache() {
  invitableCache.clear()
}

/**
 * Friends this account can still invite to a Page, as Facebook's invite
 * dialog lists them: already-invited people and followers are left out.
 * Returns null when the query fails (old Page type, rotated doc_id …).
 */
export async function fetchInvitableFriends(
  pageId: string
): Promise<InvitableFriends | null> {
  const actor = (await queryInviteDialog(pageId))?.viewer?.actor
  if (!actor) return null
  const data = mapInvitable(actor)
  invitableCache.set(pageId, { at: Date.now(), data })
  return data
}

function mapInvitable(actor: any): InvitableFriends {
  const edges: any[] =
    actor.notInvitedFriends?.edges ?? actor.not_invited_friends?.edges ?? []
  return {
    friends: edges
      .map((e) => e?.node)
      .filter((n) => n?.id && !n.is_following_profile)
      .map((n) => ({
        id: String(n.id),
        name: n.name ?? "",
        avatar: typeof n.photo === "string" ? n.photo : n.photo?.uri ?? n.profile_picture?.uri
      })),
    invitedCount: actor.invitedCount?.count ?? null,
    canInvite: actor.can_invite_friend_to_follow !== false
  }
}

/** All friends of the account, as invite candidates. */
export async function fetchCandidates(
  uid: string,
  onProgress?: (count: number) => void
): Promise<InviteCandidate[]> {
  const result = await fetchAllFriends(uid, null, [], (list) =>
    onProgress?.(list.length)
  )
  return result.list.map((f) => ({ id: f.id, name: f.name, gender: f.gender }))
}

/** Sends one batch of invites by replaying the invite GraphQL mutation; never throws. */
export async function sendInvitesApi(
  template: CapturedInviteTemplate,
  pageId: string,
  inviteeIds: string[]
): Promise<SendResult> {
  try {
    const variables = buildVariables(template, { pageId, inviteeIds, actorUid: getMyUid() })
    const { first, status, error } = await runGraphQl(template.friendlyName, template.docId, variables)
    if (error) return { ok: false, blocked: false, msg: error }
    return classifyInviteResponse(first, status)
  } catch (e) {
    return {
      ok: false,
      blocked: false,
      msg: e instanceof Error ? e.message : String(e)
    }
  }
}

/**
 * Replaces every username link in pasted invitee text by its uid (one per
 * line, original order kept). Returns the new text and the tokens that could
 * not be resolved (left in place so the user can fix them).
 */
export async function resolveInviteeText(
  text: string,
  onProgress?: (done: number, total: number) => void
): Promise<{ text: string; failed: string[]; resolved: number }> {
  const { uids, usernames } = parseInviteeTokens(text)
  if (!usernames.length) return { text, failed: [], resolved: 0 }
  const failed: string[] = []
  const resolvedIds: string[] = []
  let done = 0
  for (const { token, username } of usernames) {
    const uid = await uidOf(username)
    if (uid) resolvedIds.push(uid)
    else failed.push(token)
    onProgress?.(++done, usernames.length)
  }
  const ids = Array.from(new Set([...uids, ...resolvedIds]))
  return { text: [...ids, ...failed].join("\n"), failed, resolved: resolvedIds.length }
}
