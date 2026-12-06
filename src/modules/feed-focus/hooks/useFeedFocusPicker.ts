import { useCallback, useEffect, useRef, useState } from "react"

import feedFocusStorage from "src/modules/feed-focus/services/feed-focus-storage.service"
import type {
  FeedFocusEntry,
  FeedFocusListKey
} from "src/modules/feed-focus/types/feed-focus.types"
import {
  clearPickMode,
  entryKey,
  findPickCards
} from "src/modules/feed-focus/utils/feed-picker-dom.util"

const BUTTON_ATTR = "data-bm-ff-pick"

/** Round ＋ / ✓ toggle placed on a card (Facebook's DOM, so plain elements with inline styles). */
function paintButton(btn: HTMLButtonElement, selected: boolean) {
  btn.setAttribute(BUTTON_ATTR, selected ? "on" : "off")
  btn.textContent = selected ? "✓" : "+"
  btn.title = selected
    ? "Feed Focus: bỏ chọn / remove"
    : "Feed Focus: chọn / add"
  Object.assign(btn.style, {
    position: "absolute",
    top: "10px",
    right: "10px",
    zIndex: "10",
    width: "36px",
    height: "36px",
    borderRadius: "50%",
    border: "2px solid #1877f2",
    background: selected ? "#1877f2" : "#fff",
    color: selected ? "#fff" : "#1877f2",
    font: "700 18px/1 system-ui, sans-serif",
    cursor: "pointer",
    boxShadow: "0 2px 8px rgba(0,0,0,.12)"
  } satisfies Partial<CSSStyleDeclaration>)
}

/**
 * Picker state for one list on a Facebook list page: starts from the ticked
 * entries already saved, adds a toggle to every card as Facebook renders it,
 * and saves the selection back (unselected entries are unticked, new ones added).
 */
export function useFeedFocusPicker(list: FeedFocusListKey) {
  const selected = useRef(new Map<string, Omit<FeedFocusEntry, "allowed">>())
  /** `slug:<vanity>` of a card → key of the stored entry with that vanity (stored by numeric id) */
  const alias = useRef(new Map<string, string>())
  const [count, setCount] = useState(0)
  const [ready, setReady] = useState(false)

  const refresh = useCallback(() => setCount(selected.current.size), [])

  useEffect(() => {
    let cancelled = false
    void feedFocusStorage.getSettings().then((s) => {
      if (cancelled) return
      for (const e of s[list]) {
        if (e.slug)
          alias.current.set(`slug:${e.slug.toLowerCase()}`, entryKey(e))
        if (e.allowed) selected.current.set(entryKey(e), e)
      }
      refresh()
      setReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [list, refresh])

  useEffect(() => {
    if (!ready) return
    const decorate = () => {
      for (const found of findPickCards(list)) {
        const card = {
          ...found,
          key: alias.current.get(found.key) ?? found.key
        }
        if (card.container.querySelector(`[${BUTTON_ATTR}]`)) continue
        if (getComputedStyle(card.container).position === "static")
          card.container.style.position = "relative"
        const btn = document.createElement("button")
        btn.type = "button"
        paintButton(btn, selected.current.has(card.key))
        btn.addEventListener("click", (e) => {
          e.preventDefault()
          e.stopPropagation()
          if (selected.current.has(card.key)) selected.current.delete(card.key)
          else selected.current.set(card.key, card.entry)
          paintButton(btn, selected.current.has(card.key))
          refresh()
        })
        card.container.appendChild(btn)
      }
    }
    decorate()
    const observer = new MutationObserver(() => decorate())
    observer.observe(document.body, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      document.querySelectorAll(`[${BUTTON_ATTR}]`).forEach((b) => b.remove())
    }
  }, [list, ready, refresh])

  const clearAll = useCallback(() => {
    selected.current.clear()
    document
      .querySelectorAll<HTMLButtonElement>(`[${BUTTON_ATTR}]`)
      .forEach((b) => paintButton(b, false))
    refresh()
  }, [refresh])

  const save = useCallback(async () => {
    const chosen = selected.current
    await feedFocusStorage.updateSettings((s) => {
      const known = new Set<string>()
      const updated = s[list].map((e) => {
        const key = entryKey(e)
        known.add(key)
        return { ...e, allowed: chosen.has(key) }
      })
      const added = [...chosen.entries()]
        .filter(([key]) => !known.has(key))
        .map(([, e]) => ({ ...e, allowed: true }))
      return {
        ...s,
        [list]: [...updated, ...added],
        syncedAt: { ...s.syncedAt, [list]: new Date().toISOString() }
      }
    })
    clearPickMode()
  }, [list])

  const cancel = useCallback(() => clearPickMode(), [])

  return { count, ready, clearAll, save, cancel }
}
