import { Archive, Download, History, Trash2 } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"

import { clearCleanerHistory, getCleanerHistory } from "src/modules/content/services/message-cleaner-storage.service"
import type { CleanerHistoryEntry } from "src/modules/content/types/message-cleaner.types"
import { Button, ConfirmDialog, EmptyState } from "src/modules/shared/ui"
import { formatLogTime } from "src/utils/date-time.util"
import { exportToCSV } from "src/utils/export.util"

/** Chats archived / deleted by the tool, newest first. */
export function CleanerHistory() {
  const { t } = useTranslation()
  const [entries, setEntries] = useState<CleanerHistoryEntry[]>([])
  const [confirm, setConfirm] = useState(false)
  const load = useCallback(() => getCleanerHistory().then(setEntries), [])
  useEffect(() => {
    load()
  }, [load])

  if (!entries.length) return <EmptyState icon={<History size={20} />} title={t("message_cleaner_history_empty")} />

  const exportCsv = () =>
    exportToCSV(
      [t("page_inviter_col_time"), "Chat ID", t("message_cleaner_col_chat"), t("message_cleaner_col_action"), t("message_cleaner_col_backup")],
      entries.map((e) => [formatLogTime(e.ts), e.threadId, e.threadName, t(`message_cleaner_action_${e.action}`), e.backedUp ? "✓" : ""]),
      `message-cleaner-history-${Date.now()}`
    )

  return (
    <div className="bm-flex bm-flex-col bm-gap-2">
      <div className="bm-flex bm-items-center bm-justify-between">
        <span className="bm-text-[12px] bm-text-fg-muted">{t("message_cleaner_history_count", { count: entries.length })}</span>
        <div className="bm-flex bm-gap-1.5">
          <Button size="xs" variant="outline" icon={<Download size={13} />} onClick={exportCsv}>CSV</Button>
          <Button size="xs" variant="ghost" icon={<Trash2 size={13} />} onClick={() => setConfirm(true)}>{t("message_cleaner_history_clear")}</Button>
        </div>
      </div>
      <ul className="bm-divide-y bm-divide-line bm-rounded-xl bm-border bm-border-line">
        {entries.slice(0, 300).map((e, i) => (
          <li key={i} className="bm-flex bm-items-center bm-gap-2 bm-px-2.5 bm-py-1.5 bm-text-[12px]">
            {e.action === "delete" ? <Trash2 size={13} className="bm-shrink-0 bm-text-danger" /> : <Archive size={13} className="bm-shrink-0 bm-text-fg-muted" />}
            <span className="bm-min-w-0 bm-flex-1 bm-truncate bm-text-fg">{e.threadName}</span>
            {e.backedUp && <span className="bm-text-[11px] bm-text-success">{t("message_cleaner_backed_up")}</span>}
            <span className="bm-tabular-nums bm-text-[11px] bm-text-fg-subtle">{formatLogTime(e.ts)}</span>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={confirm}
        destructive
        title={t("message_cleaner_history_clear")}
        description={t("message_cleaner_history_clear_confirm")}
        onOpenChange={setConfirm}
        onConfirm={async () => {
          await clearCleanerHistory()
          setConfirm(false)
          load()
        }}
      />
    </div>
  )
}
