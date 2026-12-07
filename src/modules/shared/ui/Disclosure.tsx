import { ChevronDown } from "lucide-react"
import { ReactNode, useState } from "react"

import { cn } from "./cn"

interface Props {
  title: ReactNode
  /** Short state shown on the right while closed (e.g. "2 bộ lọc đang bật") */
  summary?: ReactNode
  defaultOpen?: boolean
  children: ReactNode
}

/** A row that folds optional settings away so the main steps stay short. */
function Disclosure({ title, summary, defaultOpen = false, children }: Props) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="bm-rounded-xl bm-border bm-border-line">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="bm-flex bm-w-full bm-items-center bm-gap-2 bm-px-3 bm-py-2 bm-text-left hover:bm-bg-surface-2/60">
        <span className="bm-flex-1 bm-text-[12.5px] bm-font-medium bm-text-fg">{title}</span>
        {summary && !open && <span className="bm-truncate bm-text-[11.5px] bm-text-fg-subtle">{summary}</span>}
        <ChevronDown size={14} className={cn("bm-shrink-0 bm-text-fg-muted bm-transition-transform", open && "bm-rotate-180")} />
      </button>
      {open && <div className="bm-flex bm-flex-col bm-gap-3 bm-border-t bm-border-line bm-p-3">{children}</div>}
    </div>
  )
}

export default Disclosure
