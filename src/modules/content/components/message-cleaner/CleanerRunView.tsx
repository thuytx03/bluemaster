import { CheckCircle2, Download, Pause, Play, RotateCcw, Square, XCircle } from "lucide-react"
import { useTranslation } from "react-i18next"

import type {
  CleanerLog,
  CleanerProgress,
  CleanerRunState,
  CleanerStopReason
} from "src/modules/content/types/message-cleaner.types"
import { Button, Callout, EmptyState, Progress, Spinner, StatTile, Surface } from "src/modules/shared/ui"
import { formatLogTime } from "src/utils/date-time.util"
import { exportToCSV } from "src/utils/export.util"

interface Props {
  runState: CleanerRunState
  progress: CleanerProgress
  logs: CleanerLog[]
  statusMsg: string
  stopReason: CleanerStopReason | null
  dailyCap: number
  onPause: () => void
  onResume: () => void
  onStop: () => void
  onReset: () => void
}

export function CleanerRunView({ runState, progress, logs, statusMsg, stopReason, dailyCap, onPause, onResume, onStop, onReset }: Props) {
  const { t } = useTranslation()
  const isDone = runState === "done"
  const pct = isDone ? 100 : progress.total ? Math.round((progress.done / progress.total) * 100) : 0

  const exportCsv = () =>
    exportToCSV(
      [t("page_inviter_col_time"), "Chat ID", t("message_cleaner_col_chat"), t("message_cleaner_col_action"), t("page_inviter_col_result"), t("message_cleaner_col_backup"), t("page_inviter_col_message")],
      [...logs].reverse().map((l) => [formatLogTime(l.ts), l.threadId, l.threadName, t(`message_cleaner_action_${l.action}`), l.ok ? "OK" : "FAIL", l.backedUp ? "✓" : "", l.msg]),
      `message-cleaner-${Date.now()}`
    )

  return (
    <div className="bm-flex bm-flex-col bm-gap-3">
      <Surface
        padding="sm"
        icon={isDone ? <CheckCircle2 size={15} className="bm-text-success" /> : <Spinner size={14} />}
        title={isDone ? t(`message_cleaner_reason_${stopReason ?? "completed"}`) : runState === "paused" ? t("page_inviter_status_paused") : t("message_cleaner_running")}
        extra={<span className="bm-text-[13px] bm-font-semibold bm-tabular-nums bm-text-brand-ink">{progress.done}/{progress.total}</span>}
        bodyClassName="bm-flex bm-flex-col bm-gap-2">
        {statusMsg && <div className="bm-truncate bm-text-[12px] bm-text-fg-muted">{statusMsg}</div>}
        <Progress value={pct} size="md" tone={isDone ? "success" : "brand"} striped={runState === "running"} />
      </Surface>

      <div className="bm-grid bm-grid-cols-3 bm-gap-2">
        <StatTile size="sm" tone="success" icon={<CheckCircle2 size={14} />} label={t("message_cleaner_stat_ok")} value={progress.ok} />
        <StatTile size="sm" tone="danger" icon={<XCircle size={14} />} label={t("message_cleaner_stat_failed")} value={progress.failed} />
        <StatTile size="sm" tone="info" label={t("page_inviter_stat_today")} value={`${progress.today}${dailyCap ? `/${dailyCap}` : ""}`} />
      </div>

      {!isDone && <Callout tone="info" compact>{t("message_cleaner_keep_open")}</Callout>}

      <div className="bm-flex bm-items-center bm-justify-between">
        <span className="bm-text-[12px] bm-font-medium bm-text-fg-muted">{t("page_inviter_log_title")}</span>
        <Button size="xs" variant="outline" icon={<Download size={13} />} disabled={!logs.length} onClick={exportCsv}>
          CSV
        </Button>
      </div>
      <div className="bm-max-h-[360px] bm-overflow-y-auto bm-rounded-xl bm-border bm-border-line">
        {logs.length === 0 ? (
          <EmptyState compact title={t("page_inviter_log_empty")} />
        ) : (
          <ul className="bm-divide-y bm-divide-line">
            {logs.map((log, i) => (
              <li key={i} className={log.ok ? "bm-bg-success-soft/30" : "bm-bg-danger-soft/30"}>
                <div className="bm-flex bm-items-start bm-gap-2 bm-px-2.5 bm-py-2">
                  {log.ok ? <CheckCircle2 size={14} className="bm-mt-0.5 bm-shrink-0 bm-text-success" /> : <XCircle size={14} className="bm-mt-0.5 bm-shrink-0 bm-text-danger" />}
                  <div className="bm-min-w-0 bm-flex-1">
                    <div className="bm-truncate bm-text-[12.5px] bm-font-medium bm-text-fg">{log.threadName}</div>
                    <div className="bm-text-[11.5px] bm-text-fg-muted">{log.msg}</div>
                    <div className="bm-text-[10.5px] bm-text-fg-subtle">
                      {formatLogTime(log.ts)}
                      {log.backedUp ? ` · ${t("message_cleaner_backed_up")}` : ""}
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="bm-sticky bm-bottom-2 bm-z-10 bm-flex bm-flex-wrap bm-items-center bm-gap-2 bm-rounded-xl bm-border bm-border-line bm-bg-surface bm-px-3 bm-py-2.5 bm-shadow-sm">
        {runState === "running" && <Button size="sm" variant="outline" icon={<Pause size={14} />} onClick={onPause}>{t("page_inviter_button_pause")}</Button>}
        {runState === "paused" && <Button size="sm" variant="outline" icon={<Play size={14} />} onClick={onResume}>{t("page_inviter_button_resume")}</Button>}
        {!isDone ? (
          <Button size="sm" variant="danger" icon={<Square size={14} />} onClick={onStop}>{t("page_inviter_button_stop")}</Button>
        ) : (
          <Button size="sm" icon={<RotateCcw size={14} />} onClick={onReset}>{t("page_inviter_button_back")}</Button>
        )}
      </div>
    </div>
  )
}
