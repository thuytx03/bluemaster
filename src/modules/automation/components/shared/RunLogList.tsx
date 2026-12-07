import { CheckCircle2, Download, XCircle } from "lucide-react"
import type { ReactNode } from "react"

import { Button, cn, EmptyState } from "src/modules/shared/ui"

interface Props<T> {
  logs: T[]
  isOk: (log: T) => boolean
  renderLog: (log: T, index: number) => ReactNode
  /** Extra content after the text column (e.g. an "Open" link) */
  renderAside?: (log: T, index: number) => ReactNode
  emptyTitle: ReactNode
  /** Left side of the header row (title or filter tabs) */
  header?: ReactNode
  onExport?: () => void
  showIndex?: boolean
}

/** Scrollable run log: one row per result, tinted green / red, with a CSV button. */
export function RunLogList<T>({
  logs,
  isOk,
  renderLog,
  renderAside,
  emptyTitle,
  header,
  onExport,
  showIndex
}: Props<T>) {
  return (
    <>
      {(header || onExport) && (
        <div className="bm-flex bm-items-center bm-justify-between bm-gap-2">
          {header ?? <span />}
          {onExport && (
            <Button
              size="xs"
              variant="outline"
              icon={<Download size={13} />}
              onClick={onExport}
              disabled={logs.length === 0}>
              CSV
            </Button>
          )}
        </div>
      )}
      <div className="bm-max-h-[360px] bm-overflow-y-auto bm-rounded-xl bm-border bm-border-line">
        {logs.length === 0 ? (
          <EmptyState compact title={emptyTitle} />
        ) : (
          <ul className="bm-divide-y bm-divide-line">
            {logs.map((log, i) => {
              const ok = isOk(log)
              return (
                <li
                  key={i}
                  className={cn(
                    ok ? "bm-bg-success-soft/40" : "bm-bg-danger-soft/40"
                  )}>
                  <div className="bm-flex bm-items-start bm-gap-2 bm-px-2.5 bm-py-2">
                    {showIndex && (
                      <span className="bm-w-5 bm-shrink-0 bm-pt-0.5 bm-text-[11px] bm-tabular-nums bm-text-fg-subtle">
                        {i + 1}
                      </span>
                    )}
                    {ok ? (
                      <CheckCircle2
                        size={15}
                        className="bm-mt-0.5 bm-shrink-0 bm-text-success"
                      />
                    ) : (
                      <XCircle
                        size={15}
                        className="bm-mt-0.5 bm-shrink-0 bm-text-danger"
                      />
                    )}
                    <div className="bm-min-w-0 bm-flex-1">
                      {renderLog(log, i)}
                    </div>
                    {renderAside?.(log, i)}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </>
  )
}
