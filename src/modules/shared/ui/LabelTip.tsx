import { HelpCircle } from "lucide-react"
import { ReactNode } from "react"

import Tooltip from "./Tooltip"

/** A label followed by a (?) icon whose tooltip explains it. */
function LabelTip({ children, tip }: { children: ReactNode; tip: ReactNode }) {
  return (
    <span className="bm-inline-flex bm-items-center bm-gap-1">
      {children}
      <Tooltip content={<span className="bm-block bm-max-w-[240px] bm-whitespace-normal bm-text-left">{tip}</span>}>
        <HelpCircle size={12} className="bm-shrink-0 bm-cursor-help bm-text-fg-subtle" />
      </Tooltip>
    </span>
  )
}

export default LabelTip
