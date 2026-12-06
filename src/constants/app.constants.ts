export const PROCESS_TEXT = {
  RUNNING: "running_text",
  COMPLETED: "completed_text",
  FAILED: "failed_text"
}

export const REQUEST_ACCEPT_HEADER =
  "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7"
export const MAX_RETRY_REQUEST = 15

/**
 * Window event other content scripts dispatch to open the sidebar on a route:
 * `window.dispatchEvent(new CustomEvent(OPEN_SIDEBAR_EVENT, { detail: { path } }))`
 * (all of the extension's content scripts share one isolated world).
 */
export const OPEN_SIDEBAR_EVENT = "bluemaster:open-sidebar"
