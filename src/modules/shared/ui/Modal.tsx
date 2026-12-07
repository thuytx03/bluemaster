import { X } from "lucide-react"
import {
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
  useEffect,
  useId,
  useRef
} from "react"
import { createPortal } from "react-dom"

import { IconButton } from "./Button"
import { cn } from "./cn"
import { useEscape, useLayer } from "./layer"

export interface ModalProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  subtitle?: ReactNode
  /** Right-aligned action row under the body */
  footer?: ReactNode
  children?: ReactNode
  /** Accessible label of the close (×) button; the button is hidden when omitted */
  closeLabel?: string
  role?: "dialog" | "alertdialog"
  className?: string
  bodyClassName?: string
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'

const focusablesIn = (el: Element | null): HTMLElement[] =>
  el
    ? Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (n) => !n.hasAttribute("disabled") && n.getClientRects().length > 0
      )
    : []

/** Focused element of the tree `el` lives in (the shadow root inside the panel). */
const activeIn = (el: Element | null): Element | null => {
  const root = el?.getRootNode() as Document | ShadowRoot | undefined
  return root?.activeElement ?? document.activeElement
}

/**
 * Overlay dialog portaled into the sidebar layer, so it stays inside the
 * shadow DOM and above the panel. Closes on Escape and on backdrop click.
 * Focus moves into the dialog on open (an element marked `data-autofocus`,
 * else the first footer button of an alertdialog, else the first focusable
 * field), Tab stays inside it, and focus returns to the opener on close.
 */
export default function Modal({
  open,
  onClose,
  title,
  subtitle,
  footer,
  children,
  closeLabel,
  role = "dialog",
  className,
  bodyClassName
}: ModalProps) {
  const layer = useLayer()
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const footerRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  useEscape(onClose, open)

  useEffect(() => {
    if (!open) return
    const dialog = dialogRef.current
    if (!dialog) return
    // still the opener: focus has not moved into the dialog yet
    const opener = activeIn(dialog) as HTMLElement | null
    const target =
      dialog.querySelector<HTMLElement>("[data-autofocus]") ??
      (role === "alertdialog" ? focusablesIn(footerRef.current)[0] : undefined) ??
      focusablesIn(bodyRef.current)[0] ??
      focusablesIn(dialog)[0] ??
      dialog
    target.focus({ preventScroll: true })
    return () => {
      if (opener?.isConnected && typeof opener.focus === "function")
        opener.focus({ preventScroll: true })
    }
  }, [open, role])

  const trapTab = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab") return
    const dialog = dialogRef.current
    const items = focusablesIn(dialog)
    if (!items.length) {
      e.preventDefault()
      return
    }
    const first = items[0]
    const last = items[items.length - 1]
    const active = activeIn(dialog)
    if (!active || !dialog?.contains(active)) {
      e.preventDefault()
      first.focus()
    } else if (e.shiftKey && active === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && active === last) {
      e.preventDefault()
      first.focus()
    }
  }

  if (!open) return null

  const node = (
    <div
      className="bm-pointer-events-auto bm-absolute bm-inset-0 bm-z-[60] bm-flex bm-items-center bm-justify-center bm-bg-black/40 bm-p-3"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}>
      <div
        ref={dialogRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={trapTab}
        className={cn(
          "bm-flex bm-max-h-full bm-w-full bm-max-w-[480px] bm-flex-col focus:bm-outline-none bm-overflow-hidden bm-rounded-xl2 bm-border bm-border-line bm-bg-surface bm-shadow-pop",
          className
        )}>
        <div className="bm-flex bm-items-start bm-gap-2 bm-px-4 bm-pt-4">
          <div className="bm-min-w-0 bm-flex-1">
            <h2
              id={titleId}
              className="bm-text-[14px] bm-font-semibold bm-text-fg">
              {title}
            </h2>
            {subtitle && (
              <div className="bm-mt-1 bm-text-[12.5px] bm-leading-relaxed bm-text-fg-muted">
                {subtitle}
              </div>
            )}
          </div>
          {closeLabel && (
            <IconButton
              size="xs"
              label={closeLabel}
              tooltip={false}
              onClick={onClose}>
              <X size={14} />
            </IconButton>
          )}
        </div>
        {children && (
          <div
            ref={bodyRef}
            className={cn(
              "bm-flex bm-min-h-0 bm-flex-1 bm-flex-col bm-gap-3 bm-overflow-y-auto bm-px-4 bm-pt-3",
              bodyClassName
            )}>
            {children}
          </div>
        )}
        <div className="bm-h-4 bm-shrink-0" />
        {footer && (
          <div
            ref={footerRef}
            className="bm-flex bm-flex-wrap bm-justify-end bm-gap-2 bm-border-t bm-border-line bm-px-4 bm-py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  )

  return layer ? createPortal(node, layer) : node
}
