import { Download, History, Trash2 } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"

import {
  clearPageHistory,
  getAllHistory
} from "src/modules/automation/services/page-inviter-storage.service"
import type { PageInviteHistory } from "src/modules/automation/types/page-inviter.types"
import { formatTime } from "src/modules/automation/utils/page-inviter.util"
import { Badge, Button, ConfirmDialog, EmptyState, IconButton, Surface } from "src/modules/shared/ui"
import { exportToCSV } from "src/utils/export.util"

/** Past runs per Page and how many people Bluemaster remembers as invited. */
export function PageInviterHistory() {
  const { t } = useTranslation()
  const [history, setHistory] = useState<Record<string, PageInviteHistory>>({})
  const [confirmKey, setConfirmKey] = useState<string | null>(null)

  const load = useCallback(() => getAllHistory().then(setHistory), [])
  useEffect(() => {
    load()
  }, [load])

  const entries = Object.entries(history).sort(
    ([, a], [, b]) => (b.runs[0]?.ts ?? 0) - (a.runs[0]?.ts ?? 0)
  )

  const exportAll = () =>
    exportToCSV(
      [t("page_inviter_col_time"), "Page ID", t("page_inviter_col_page"), t("page_inviter_col_engine"), t("page_inviter_stat_sent"), t("page_inviter_col_result")],
      entries.flatMap(([, h]) =>
        h.runs.map((r) => [formatTime(r.ts), r.pageId, r.pageName, r.engine, r.sent, t(`page_inviter_reason_${r.reason}`)])
      ),
      `page-inviter-history-${Date.now()}`
    )

  if (!entries.length) return <EmptyState icon={<History size={20} />} title={t("page_inviter_history_empty")} />

  return (
    <div className="bm-flex bm-flex-col bm-gap-2">
      <div className="bm-flex bm-justify-end">
        <Button size="xs" variant="outline" icon={<Download size={13} />} onClick={exportAll}>
          CSV
        </Button>
      </div>
      {entries.map(([key, h]) => {
        const total = h.runs.reduce((s, r) => s + r.sent, 0)
        return (
          <Surface
            key={key}
            padding="sm"
            title={h.runs[0]?.pageName || key}
            description={t("page_inviter_history_summary", { invited: Object.keys(h.invited).length, total, runs: h.runs.length })}
            extra={
              <IconButton size="xs" variant="ghost" label={t("page_inviter_history_clear")} onClick={() => setConfirmKey(key)}>
                <Trash2 size={13} />
              </IconButton>
            }>
            <ul className="bm-flex bm-flex-col bm-gap-1">
              {h.runs.slice(0, 8).map((r, i) => (
                <li key={i} className="bm-flex bm-items-center bm-gap-2 bm-text-[11.5px]">
                  <span className="bm-tabular-nums bm-text-fg-subtle">{formatTime(r.ts)}</span>
                  <Badge size="xs" tone="outline">{r.engine.toUpperCase()}</Badge>
                  <span className="bm-font-semibold bm-text-success">+{r.sent}</span>
                  <span className="bm-truncate bm-text-fg-muted">{t(`page_inviter_reason_${r.reason}`)}</span>
                </li>
              ))}
            </ul>
          </Surface>
        )
      })}
      <ConfirmDialog
        open={!!confirmKey}
        title={t("page_inviter_history_clear")}
        description={t("page_inviter_history_clear_confirm")}
        destructive
        onOpenChange={(open) => !open && setConfirmKey(null)}
        onConfirm={async () => {
          if (confirmKey) await clearPageHistory(confirmKey)
          setConfirmKey(null)
          load()
        }}
      />
    </div>
  )
}
