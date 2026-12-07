import { CheckCircle2, Download, Pause, Play, RotateCcw, Send, Square, XCircle } from "lucide-react"
import { useTranslation } from "react-i18next"

import type {
  InviteLog,
  PageInviterConfig,
  PageInviterProgress,
  PageInviterRunState,
  PageStopReason
} from "src/modules/automation/types/page-inviter.types"
import { formatTime } from "src/modules/automation/utils/page-inviter.util"
import {
  Badge,
  Button,
  Callout,
  EmptyState,
  LabelTip,
  Progress,
  Spinner,
  StatTile,
  Surface
} from "src/modules/shared/ui"
import { exportToCSV } from "src/utils/export.util"

interface Props {
  config: PageInviterConfig
  runState: PageInviterRunState
  progress: PageInviterProgress
  logs: InviteLog[]
  statusMsg: string
  countdown: number | null
  stopReason: PageStopReason | null
  onPause: () => void
  onResume: () => void
  onStop: () => void
  onReset: () => void
}

export function PageInviterRunView({
  config,
  runState,
  progress,
  logs,
  statusMsg,
  stopReason,
  onPause,
  onResume,
  onStop,
  onReset
}: Props) {
  const { t } = useTranslation()
  const lt = (key: string, text?: string) => <LabelTip tip={t(`${key}_tip`)}>{text ?? t(key)}</LabelTip>
  const isDone = runState === "done"
  const page = config.pages[progress.pageIndex]
  // pages done + the share of the current Page already invited
  const pageShare = progress.pageTarget ? Math.min(1, progress.pageSent / progress.pageTarget) : 0
  const pct = isDone
    ? 100
    : progress.pageTotal
      ? Math.round(((progress.pageIndex + pageShare) / progress.pageTotal) * 100)
      : 0
  const cap = config.safety.dailyCap

  const handleExport = () =>
    exportToCSV(
      [t("page_inviter_col_time"), "Page ID", t("page_inviter_col_page"), t("page_inviter_col_engine"), t("page_inviter_col_result"), t("page_inviter_col_invitees"), t("page_inviter_col_message")],
      [...logs].reverse().map((l) => [formatTime(l.ts), l.pageId, l.pageName, l.engine, l.ok ? "OK" : "FAIL", l.invitees.join("; "), l.msg]),
      `page-inviter-${Date.now()}`
    )

  return (
    <div className="bm-flex bm-flex-col bm-gap-3">
      <Surface
        padding="sm"
        icon={isDone ? <CheckCircle2 size={15} className="bm-text-success" /> : <Spinner size={14} />}
        title={
          isDone
            ? t(`page_inviter_reason_${stopReason ?? "completed"}`)
            : runState === "paused"
              ? t("page_inviter_status_paused")
              : t("page_inviter_status_running")
        }
        extra={
          <span className="bm-text-[13px] bm-font-semibold bm-tabular-nums bm-text-brand-ink">
            {Math.min(progress.pageIndex + 1, progress.pageTotal)}/{progress.pageTotal} page
          </span>
        }
        bodyClassName="bm-flex bm-flex-col bm-gap-2">
        {page && (
          <div className="bm-truncate bm-text-[12px] bm-text-fg-muted">
            <strong className="bm-text-fg">{page.name}</strong>
            {statusMsg ? ` · ${statusMsg}` : ""}
          </div>
        )}
        <Progress value={pct} size="md" tone={isDone ? "success" : "brand"} striped={runState === "running"} />
      </Surface>

      <div className="bm-grid bm-grid-cols-3 bm-gap-2">
        <StatTile size="sm" tone="success" icon={<Send size={14} />} label={lt("page_inviter_stat_sent")} value={progress.sent} />
        <StatTile size="sm" tone="danger" icon={<XCircle size={14} />} label={lt("page_inviter_stat_failed")} value={progress.failedBatches} />
        <StatTile size="sm" tone={cap && progress.today >= cap ? "warning" : "info"} label={lt("page_inviter_stat_today")} value={`${progress.today}${cap ? `/${cap}` : ""}`} />
      </div>

      {!isDone && <Callout tone="info" compact>{t("page_inviter_keep_open")}</Callout>}

      {stopReason === "blocked" && (
        <Callout tone="danger" compact>{t("page_inviter_blocked_advice")}</Callout>
      )}

      <div className="bm-flex bm-items-center bm-justify-between">
        <span className="bm-text-[12px] bm-font-medium bm-text-fg-muted">{t("page_inviter_log_title")}</span>
        <Button size="xs" variant="outline" icon={<Download size={13} />} disabled={!logs.length} onClick={handleExport}>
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
                  {log.ok ? (
                    <CheckCircle2 size={14} className="bm-mt-0.5 bm-shrink-0 bm-text-success" />
                  ) : (
                    <XCircle size={14} className="bm-mt-0.5 bm-shrink-0 bm-text-danger" />
                  )}
                  <div className="bm-min-w-0 bm-flex-1">
                    <div className="bm-text-[12px] bm-text-fg">{log.msg}</div>
                    {log.invitees.length > 0 && (
                      <div className="bm-line-clamp-2 bm-text-[11px] bm-text-fg-muted">{log.invitees.join(", ")}</div>
                    )}
                    <div className="bm-text-[10.5px] bm-text-fg-subtle">
                      {formatTime(log.ts)} · {log.pageName}{" "}
                      <Badge size="xs" tone="outline">{log.engine.toUpperCase()}</Badge>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="bm-sticky bm-bottom-2 bm-z-10 bm-flex bm-flex-wrap bm-items-center bm-gap-2 bm-rounded-xl bm-border bm-border-line bm-bg-surface bm-px-3 bm-py-2.5 bm-shadow-sm">
        {runState === "running" && (
          <Button size="sm" variant="outline" icon={<Pause size={14} />} onClick={onPause}>
            {t("page_inviter_button_pause")}
          </Button>
        )}
        {runState === "paused" && (
          <Button size="sm" variant="outline" icon={<Play size={14} />} onClick={onResume}>
            {t("page_inviter_button_resume")}
          </Button>
        )}
        {!isDone ? (
          <Button size="sm" variant="danger" icon={<Square size={14} />} onClick={onStop}>
            {t("page_inviter_button_stop")}
          </Button>
        ) : (
          <Button size="sm" icon={<RotateCcw size={14} />} onClick={onReset}>
            {t("page_inviter_button_back")}
          </Button>
        )}
      </div>
    </div>
  )
}
