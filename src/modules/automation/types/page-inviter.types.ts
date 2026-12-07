/**
 * Page Inviter: invite friends to like a Facebook Page.
 *
 * Two engines send the invites:
 * - "api": replays the GraphQL mutation Facebook's own invite dialog sends.
 *   Its doc_id / variable shape is learnt from the page (see
 *   `page-invite-capture.feature.ts`) because Facebook rotates doc_ids.
 * - "dom": drives the invite dialog on the open Page tab (open dialog → tick
 *   friends → Send), the way a person would. It also teaches the api engine:
 *   the first send it makes is captured as a template.
 */

export type PageInviterEngine = "auto" | "api" | "dom"

/** A Page to invite friends to */
export interface InviteTargetPage {
  /** Numeric Page id; empty until resolved (dom engine can work without it) */
  id: string
  name: string
  avatar?: string
  /** Link used to open the Page in the tab */
  url: string
}

/** GraphQL request recorded from Facebook's invite dialog */
export interface CapturedInviteTemplate {
  friendlyName: string
  docId: string
  /** Variables exactly as Facebook sent them */
  variables: unknown
  /** `__user` of the captured request: replaced by the current account on replay */
  actorUid: string
  /** Facebook URL the request came from */
  pageUrl: string
  capturedAt: number
  /** Invitee ids found in the captured variables (how many it sent at once) */
  sampleInviteeCount: number
  /** The response looked like a success */
  responseOk: boolean
  /** Shipped with Bluemaster (not learnt from this browser) */
  builtIn?: boolean
}

export interface PageInviterAudience {
  /** "all" = every friend; "list" = only the uids pasted / imported */
  source: "all" | "list"
  /** uids (one per line) when source = list */
  includeUids: string
  /** Never invite these uids (one per line) */
  excludeUids: string
  /** Skip friends whose name contains one of these (comma / line separated) */
  excludeKeywords: string
  /** Only friends whose name contains one of these (empty = no filter) */
  includeKeywords: string
  gender: "all" | "male" | "female"
  /** Skip people already invited to this Page by Bluemaster */
  skipInvited: boolean
}

export interface PageInviterSafety {
  /** Friends per send */
  batchSize: number
  /** Seconds between sends */
  delayMin: number
  delayMax: number
  /** Stop for the day after this many invites on this account (0 = no cap) */
  dailyCap: number
  /** Stop a Page after this many invites in one run (0 = no cap) */
  perPageCap: number
  /** Stop after this many failed sends in a row */
  maxConsecutiveFails: number
  /** Rest `restMinutes` after every N sends (0 = never) */
  restAfterBatches: number
  restMinutes: number
}

export interface PageInviterConfig {
  pages: InviteTargetPage[]
  engine: PageInviterEngine
  audience: PageInviterAudience
  safety: PageInviterSafety
}

export type PageInviterRunState = "idle" | "running" | "paused" | "done"

/** Why a Page (or the whole run) stopped */
export type PageStopReason =
  | "completed"
  | "exhausted"
  | "page_cap"
  | "daily_cap"
  | "blocked"
  | "too_many_fails"
  | "not_allowed"
  | "stopped"
  | "error"

export interface InviteLog {
  ts: number
  pageId: string
  pageName: string
  /** Names (dom) or names / uids (api) invited in this send */
  invitees: string[]
  ok: boolean
  engine: "api" | "dom"
  msg: string
}

export interface PageInviterProgress {
  pageIndex: number
  pageTotal: number
  /** Invites sent to the current Page */
  pageSent: number
  /** Invites planned for the current Page (null when unknown) */
  pageTarget: number | null
  /** Invites sent in this run */
  sent: number
  failedBatches: number
  /** Today's total on this account (from storage) */
  today: number
}

/** One finished run on one Page, kept for the history view */
export interface InviteRunSummary {
  ts: number
  pageId: string
  pageName: string
  engine: "api" | "dom"
  sent: number
  reason: PageStopReason
}

/** Per-Page memory of who was invited (key = uid, or `name:<name>` for dom sends) */
export interface PageInviteHistory {
  invited: Record<string, number>
  runs: InviteRunSummary[]
}

export interface DailyInviteCount {
  /** YYYY-MM-DD, local time */
  date: string
  byAccount: Record<string, number>
}

/** Result of one send */
export interface SendResult {
  ok: boolean
  /** Ids Facebook confirmed as invited (when the response lists them) */
  invitedIds?: string[]
  /** Facebook said the account is rate-limited / blocked from inviting */
  blocked: boolean
  msg: string
}

/** A friend that can be invited */
export interface InviteCandidate {
  id: string
  name: string
  gender?: string
  avatar?: string
}

/** A reusable list of people to invite (works for any Page) */
export interface SavedInviteList {
  id: string
  name: string
  people: InviteCandidate[]
  updatedAt: number
  /** Filled by Bluemaster after a run (people invited last time), overwritten each run */
  auto?: boolean
}

/** Friends Facebook still lets this account invite to one Page */
export interface InvitableFriends {
  friends: InviteCandidate[]
  /** Already invited by this account (Facebook's count) */
  invitedCount: number | null
  /** Facebook allows this account to invite to this Page */
  canInvite: boolean
}
