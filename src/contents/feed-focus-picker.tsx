import cssText from "data-text:~style.css"
import type { PlasmoCSConfig, PlasmoGetShadowHostId } from "plasmo"
import { useState } from "react"

import "src/i18n"

import FeedFocusPickerBar from "src/modules/feed-focus/components/FeedFocusPickerBar"
import { readPickMode } from "src/modules/feed-focus/utils/feed-picker-dom.util"

/** Feed Focus picker: active only on a Facebook list page opened from the Feed Focus tool. */
export const config: PlasmoCSConfig = {
  matches: ["https://www.facebook.com/*"]
}

export const getShadowHostId: PlasmoGetShadowHostId = () =>
  "bluemaster-feed-focus-picker"

export const getStyle = (): HTMLStyleElement => {
  const style = document.createElement("style")
  style.textContent =
    cssText
      .replaceAll(":root", ":host(plasmo-csui)")
      .replace(/([\d.]+)rem/g, (_, v) => `${parseFloat(v) * 16}px`) +
    `:host(plasmo-csui) { position: fixed !important; inset: auto 0 0 0 !important; z-index: 2147483646 !important; pointer-events: none !important; }`
  return style
}

export default function FeedFocusPicker() {
  const [list, setList] = useState(readPickMode)
  if (!list) return null
  return <FeedFocusPickerBar list={list} onDone={() => setList(null)} />
}
