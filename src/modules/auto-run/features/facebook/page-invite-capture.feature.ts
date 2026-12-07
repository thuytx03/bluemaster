/**
 * MAIN world: watches the GraphQL requests of Facebook's "Invite friends to
 * like this Page" dialog and hands each invite mutation (friendly name, doc_id,
 * variables) to the isolated world, which stores it as a Page Inviter template.
 *
 * Facebook rotates doc_ids, so the Page Inviter's api engine replays the latest
 * request Facebook itself sent instead of a hard-coded doc_id. Nothing is
 * blocked or changed: requests are only read.
 */
import { hookFetch, hookXHR } from "src/modules/auto-run/utils/ajax-hook.util"
import { countTemplateInvitees } from "src/modules/automation/utils/page-invite-template.util"

export const PAGE_INVITE_CAPTURED_EVENT = "bluemaster:page-invite-captured"

const INVITE_NAME = /invite/i
/** Invite flows that are not "like this Page" */
const OTHER_INVITE = /group|event|messenger|call|room|channel|community|live|collab|admin|moderator|role/i

const bodyToString = (body: unknown): string => {
  if (!body) return ""
  if (typeof body === "string") return body
  if (body instanceof URLSearchParams) return body.toString()
  if (body instanceof FormData) {
    const params = new URLSearchParams()
    body.forEach((v, k) => typeof v === "string" && params.append(k, v))
    return params.toString()
  }
  return ""
}

const responseLooksOk = (text: string) => {
  try {
    const first = JSON.parse(text.replace("for (;;);", "").split("\n")[0])
    return !!first?.data && !first?.errors?.length
  } catch {
    return false
  }
}

function inspect(url: string, rawBody: unknown, responseText: string) {
  if (!url.includes("/api/graphql")) return
  const raw = bodyToString(rawBody)
  // cheap pre-check before parsing every GraphQL body
  if (!/nvite/.test(raw)) return
  const params = new URLSearchParams(raw)
  const friendlyName = params.get("fb_api_req_friendly_name") ?? ""
  const docId = params.get("doc_id") ?? ""
  if (!docId || !INVITE_NAME.test(friendlyName) || OTHER_INVITE.test(friendlyName)) return
  if (!/mutation/i.test(friendlyName)) return

  let variables: unknown = {}
  try {
    variables = JSON.parse(params.get("variables") ?? "{}")
  } catch {
    return
  }

  const template = {
    friendlyName,
    docId,
    variables,
    actorUid: params.get("av") || params.get("__user") || "",
    pageUrl: location.href,
    capturedAt: Date.now(),
    sampleInviteeCount: countTemplateInvitees(variables),
    responseOk: responseLooksOk(responseText)
  }
  // detail as a string: objects do not cross the MAIN → isolated boundary reliably
  window.dispatchEvent(new CustomEvent(PAGE_INVITE_CAPTURED_EVENT, { detail: JSON.stringify(template) }))
}

export function activate() {
  const unhookXhr = hookXHR({
    onAfterSend(params, data, response) {
      try {
        if (params.method?.toUpperCase() === "POST")
          inspect(params.url, data, typeof response === "string" ? response : "")
      } catch {
        /* never break Facebook */
      }
    }
  })
  const unhookFetch = hookFetch({
    onAfter(url, options, response) {
      try {
        const method = (options?.method ?? "GET").toUpperCase()
        if (method === "POST" && url.includes("/api/graphql") && /nvite/.test(bodyToString(options?.body))) {
          // read a clone in the background: never hold the page's response
          response
            .clone()
            .text()
            .then((text) => inspect(url, options?.body, text))
            .catch(() => {})
        }
      } catch {
        /* never break Facebook */
      }
      return undefined
    }
  })
  return () => {
    unhookXhr()
    unhookFetch()
  }
}
