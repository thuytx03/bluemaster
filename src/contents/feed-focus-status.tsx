import cssText from "data-text:~style.css"
import type { PlasmoCSConfig, PlasmoGetShadowHostId } from "plasmo"

import "src/i18n"

import FeedFocusStatusBar from "src/modules/feed-focus/components/FeedFocusStatusBar"

/** Feed Focus status bar, mounted in its own shadow root on facebook.com. */
export const config: PlasmoCSConfig = {
  matches: ["https://www.facebook.com/*"]
}

export const getShadowHostId: PlasmoGetShadowHostId = () =>
  "bluemaster-feed-focus-status"

export const getStyle = (): HTMLStyleElement => {
  const style = document.createElement("style")
  style.textContent =
    cssText
      .replaceAll(":root", ":host(plasmo-csui)")
      .replace(/([\d.]+)rem/g, (_, v) => `${parseFloat(v) * 16}px`) +
    `
    :host(plasmo-csui) { position: fixed !important; inset: auto 0 0 0 !important; z-index: 2147483646 !important; pointer-events: none !important; }
    @keyframes bm-ff-beam { 0% { left: -50%; } 100% { left: 100%; } }
    `
  return style
}

export default FeedFocusStatusBar
