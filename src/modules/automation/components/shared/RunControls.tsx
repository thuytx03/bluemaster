import { Pause, Play, RotateCcw, Square } from "lucide-react"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { Button, cn } from "src/modules/shared/ui"

interface Props {
  isRunning: boolean
  isPaused: boolean
  /** The stop was requested but the loop has not exited yet */
  stopping?: boolean
  onPause: () => void
  onResume: () => void
  onStop: () => void
  /** Shown once the run is no longer active (done / stopped), and while stopping */
  onBack: () => void
  labels: {
    pause: ReactNode
    resume: ReactNode
    stop: ReactNode
    back: ReactNode
  }
  backIcon?: ReactNode
  /** Sticky card at the bottom of the panel instead of a plain bordered row */
  sticky?: boolean
}

/** Pause / Resume / Stop while active, then a single Back / New run button. */
export function RunControls({
  isRunning,
  isPaused,
  stopping,
  onPause,
  onResume,
  onStop,
  onBack,
  labels,
  backIcon = <RotateCcw size={14} />,
  sticky
}: Props) {
  const { t } = useTranslation()
  const isActive = isRunning || isPaused || !!stopping
  return (
    <div
      className={cn(
        "bm-flex bm-flex-wrap bm-items-center bm-gap-2",
        sticky
          ? "bm-sticky bm-bottom-2 bm-z-10 bm-rounded-xl bm-border bm-border-line bm-bg-surface bm-px-3 bm-py-2.5 bm-shadow-sm"
          : "bm-border-t bm-border-line bm-pt-3"
      )}>
      {stopping ? (
        <Button size="sm" variant="danger" loading disabled>
          {t("automation_run_stopping")}
        </Button>
      ) : (
        <>
          {isRunning && (
            <Button
              size="sm"
              variant="outline"
              icon={<Pause size={14} />}
              onClick={onPause}>
              {labels.pause}
            </Button>
          )}
          {isPaused && (
            <Button
              size="sm"
              variant="primary"
              icon={<Play size={14} />}
              onClick={onResume}>
              {labels.resume}
            </Button>
          )}
          {isActive && (
            <Button
              size="sm"
              variant="danger"
              icon={<Square size={14} />}
              onClick={onStop}>
              {labels.stop}
            </Button>
          )}
        </>
      )}
      {(!isActive || stopping) && (
        <Button size="sm" variant="outline" icon={backIcon} onClick={onBack}>
          {labels.back}
        </Button>
      )}
    </div>
  )
}
