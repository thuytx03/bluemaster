import {
  createContext,
  RefObject,
  useContext,
  useEffect,
  useRef
} from "react"

/**
 * The "layer" is the element floating UI (popovers, menus, tooltips) is
 * portaled into. Inside the extension panel this is an absolutely
 * positioned overlay that lives in the same transformed container, so
 * coordinates stay correct even though the panel is translated.
 */
export const LayerContext = createContext<HTMLElement | null>(null)

export const useLayer = () => useContext(LayerContext)

/** Calls `onOutside` for pointer-downs outside every given ref (shadow DOM safe). */
export const useOutsideClick = (
  refs: RefObject<HTMLElement | null>[],
  onOutside: () => void,
  enabled = true
) => {
  useEffect(() => {
    if (!enabled) return
    const handler = (e: Event) => {
      const path = e.composedPath()
      const inside = refs.some((r) => r.current && path.includes(r.current))
      if (!inside) onOutside()
    }
    document.addEventListener("mousedown", handler, true)
    return () => document.removeEventListener("mousedown", handler, true)
  }, [enabled, onOutside, refs])
}

/**
 * Open layers (modals, popovers, menus) in opening order. Only the topmost
 * one handles Escape, so Esc in a Select inside a Modal closes the dropdown
 * but not the Modal.
 */
const escapeStack: { current: () => void }[] = []

const onEscapeKey = (e: KeyboardEvent) => {
  if (e.key !== "Escape") return
  const top = escapeStack[escapeStack.length - 1]
  if (!top) return
  e.stopPropagation()
  top.current()
}

export const useEscape = (onEscape: () => void, enabled = true) => {
  // stable entry: a new callback each render must not move it to the top
  const entry = useRef(onEscape)
  useEffect(() => {
    entry.current = onEscape
  })
  useEffect(() => {
    if (!enabled) return
    const item = entry
    escapeStack.push(item)
    if (escapeStack.length === 1)
      document.addEventListener("keydown", onEscapeKey, true)
    return () => {
      const i = escapeStack.lastIndexOf(item)
      if (i !== -1) escapeStack.splice(i, 1)
      if (escapeStack.length === 0)
        document.removeEventListener("keydown", onEscapeKey, true)
    }
  }, [enabled])
}
