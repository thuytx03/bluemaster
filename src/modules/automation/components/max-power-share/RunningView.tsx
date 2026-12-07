import { CheckCircle2, ExternalLink, XCircle } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { RunControls } from "src/modules/automation/components/shared/RunControls"
import { RunLogList } from "src/modules/automation/components/shared/RunLogList"
import { RunStats } from "src/modules/automation/components/shared/RunStats"
import type {
  MaxPowerShareProgress,
  MaxPowerShareRunState,
  SelectedIdentityRow,
  ShareLog,
  ShareLogFilter
} from "src/modules/automation/types/max-power-share.types"
import {
  Badge,
  Callout,
  Progress,
  Segmented,
  Spinner,
  Surface
} from "src/modules/shared/ui"
import { exportToCSV } from "src/utils/export.util"

interface Props {
  runState: MaxPowerShareRunState
  progress: MaxPowerShareProgress
  logs: ShareLog[]
  countdown: number | null
  statusMsg: string
  identityRows: SelectedIdentityRow[]
  /** Stop requested, loop not exited yet */
  stopping?: boolean
  onPause: () => void
  onResume: () => void
  onStop: () => void
  onReset: () => void
}

export function RunningView({
  runState,
  progress,
  logs,
  countdown,
  statusMsg,
  identityRows,
  stopping,
  onPause,
  onResume,
  onStop,
  onReset
}: Props) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<ShareLogFilter>("all")

  const isRunning = runState === "running"
  const isPaused = runState === "paused"
  const isDone = runState === "done"

  const successLogs = logs.filter((l) => l.ok)
  const failLogs = logs.filter((l) => !l.ok)
  const tabLogs =
    tab === "success" ? successLogs : tab === "fail" ? failLogs : logs

  // Same task order as the run: every selected group, then the timelines
  const taskIdentities = [
    ...identityRows.flatMap((r) => r.selectedGroups.map(() => r.identity.name)),
    ...identityRows.filter((r) => r.shareToTimeline).map((r) => r.identity.name)
  ]
  const currentIdentityLabel =
    (isDone ? undefined : taskIdentities[progress.current]) ??
    logs[logs.length - 1]?.identityName ??
    ""
  const pct =
    progress.total > 0
      ? Math.round((progress.current / progress.total) * 100)
      : 0

  const handleExport = () => {
    exportToCSV(
      [
        t("max_power_share_table_ordinal"),
        t("max_power_share_table_identity"),
        t("max_power_share_table_time"),
        "Group ID",
        t("max_power_share_table_group_target"),
        t("max_power_share_table_result"),
        "Message",
        t("max_power_share_table_post")
      ],
      tabLogs.map((l, i) => [
        i + 1,
        l.identityName,
        l.ts,
        l.groupId,
        l.groupName,
        l.ok ? "OK" : "FAIL",
        l.msg,
        l.postUrl
      ]),
      `max-power-share-${tab}-${Date.now()}`
    )
  }

  const tabLabel = (label: string, count: number, active: boolean) => (
    <span className="bm-inline-flex bm-items-center bm-gap-1">
      {label}
      <Badge size="xs" tone={active ? "brand" : "neutral"}>
        {count}
      </Badge>
    </span>
  )

  return (
    <div className="bm-flex bm-flex-col bm-gap-3">
      <Surface
        padding="sm"
        icon={
          isDone ? (
            <CheckCircle2 size={15} className="bm-text-success" />
          ) : (
            <Spinner size={14} />
          )
        }
        title={
          isDone
            ? t("max_power_share_status_done")
            : isPaused
              ? t("max_power_share_status_paused")
              : t("max_power_share_status_sharing")
        }
        extra={
          <span className="bm-text-[16px] bm-font-bold bm-tabular-nums bm-text-brand-ink">
            {pct}%
          </span>
        }
        bodyClassName="bm-flex bm-flex-col bm-gap-2">
        <div className="bm-text-[12px] bm-text-fg-muted">
          {currentIdentityLabel} → {t("max_power_share_label_group")} ·{" "}
          {statusMsg || (isDone ? t("max_power_share_status_done") : "...")}
        </div>
        <Progress
          value={pct}
          size="md"
          tone={isDone ? "success" : "brand"}
          striped={isRunning}
        />
        <div className="bm-flex bm-flex-wrap bm-items-center bm-justify-between bm-gap-x-3 bm-gap-y-0.5 bm-text-[12px] bm-text-fg-muted">
          <span>
            <strong className="bm-text-fg">
              {progress.current} / {progress.total}
            </strong>{" "}
            {t("max_power_share_unit_turns")}
            {!isDone && progress.current < progress.total && (
              <>
                {" · "}
                {t("max_power_share_turn_posting", {
                  current: progress.current + 1,
                  total: progress.total
                })}
              </>
            )}
          </span>
          <span>
            {t("max_power_share_label_eta_remaining")}{" "}
            {countdown !== null && countdown > 0 ? (
              <span className="bm-font-medium bm-text-warning">
                {countdown}s
              </span>
            ) : (
              <span className="bm-font-bold bm-text-brand-ink">—</span>
            )}
          </span>
        </div>
      </Surface>

      <RunStats
        items={[
          {
            tone: "success",
            icon: <CheckCircle2 size={15} />,
            label: t("max_power_share_tab_success"),
            value: progress.success
          },
          {
            tone: "danger",
            icon: <XCircle size={15} />,
            label: t("max_power_share_tab_fail"),
            value: progress.fail
          }
        ]}
      />

      <RunLogList
        logs={tabLogs}
        isOk={(l) => l.ok}
        showIndex
        emptyTitle={t("max_power_share_no_data")}
        onExport={handleExport}
        header={
          <Segmented<ShareLogFilter>
            size="sm"
            value={tab}
            onChange={setTab}
            options={[
              {
                value: "all",
                label: tabLabel(
                  t("max_power_share_tab_progress"),
                  logs.length,
                  tab === "all"
                )
              },
              {
                value: "success",
                label: tabLabel(
                  t("max_power_share_tab_success"),
                  successLogs.length,
                  tab === "success"
                )
              },
              {
                value: "fail",
                label: tabLabel(
                  t("max_power_share_tab_fail"),
                  failLogs.length,
                  tab === "fail"
                )
              }
            ]}
          />
        }
        renderLog={(log) => (
          <>
            {/* A stop-reason row has no group: its message is the title */}
            <div className="bm-truncate bm-text-[12.5px] bm-font-medium bm-text-fg">
              {log.groupName || log.groupId || log.msg}
            </div>
            <div className="bm-truncate bm-text-[11px] bm-text-fg-subtle">
              <span className="bm-font-semibold bm-text-brand-ink">
                {log.identityName || "—"}
              </span>{" "}
              · {log.ts}
            </div>
            {!log.ok && (log.groupName || log.groupId) && (
              <div className="bm-break-words bm-text-[11.5px] bm-text-danger">
                {log.msg}
              </div>
            )}
          </>
        )}
        renderAside={(log) =>
          log.postUrl ? (
            <a
              href={log.postUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="bm-inline-flex bm-shrink-0 bm-items-center bm-gap-1 bm-rounded-md bm-border bm-border-brand/50 bm-px-1.5 bm-py-0.5 bm-text-[11.5px] bm-text-brand-ink hover:bm-bg-brand-soft">
              <ExternalLink size={11} /> {t("max_power_share_button_open")}
            </a>
          ) : (
            <span className="bm-shrink-0 bm-text-fg-subtle">—</span>
          )
        }
      />

      <Callout tone="info" compact>
        {t("max_power_share_pending_review_notice")}
      </Callout>

      <RunControls
        sticky
        isRunning={isRunning}
        isPaused={isPaused}
        stopping={stopping}
        onPause={onPause}
        onResume={onResume}
        onStop={onStop}
        onBack={onReset}
        labels={{
          pause: t("max_power_share_button_pause"),
          resume: t("max_power_share_button_resume"),
          stop: t("max_power_share_button_finish"),
          back: t("max_power_share_button_reset")
        }}
      />
    </div>
  )
}
