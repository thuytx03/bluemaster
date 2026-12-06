import { useTranslation } from "react-i18next"

import { localDate } from "src/modules/feed-focus/services/feed-focus-storage.service"
import type { FeedFocusLog } from "src/modules/feed-focus/types/feed-focus.types"
import { StatTile } from "src/modules/shared/ui"

/** Posts hidden today, over the last 7 days and per day on average (days with data only). */
export default function BlockedHistory({ log }: { log: FeedFocusLog }) {
  const { t } = useTranslation()
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - i)
    return log[localDate(d)]
  })
  const today = week[0] ?? 0
  const activeDays = week.filter((n) => n !== undefined).length
  const total = week.reduce<number>((sum, n) => sum + (n ?? 0), 0)
  const average = activeDays ? Math.round(total / activeDays) : 0

  return (
    <div className="bm-grid bm-grid-cols-3 bm-gap-2">
      <StatTile
        size="sm"
        tone="brand"
        label={t("feed_focus_stat_today")}
        value={today.toLocaleString()}
      />
      <StatTile
        size="sm"
        label={t("feed_focus_stat_week")}
        value={total.toLocaleString()}
      />
      <StatTile
        size="sm"
        label={t("feed_focus_stat_average")}
        value={average.toLocaleString()}
        hint={
          activeDays < 7
            ? t("feed_focus_stat_days", { count: activeDays })
            : undefined
        }
      />
    </div>
  )
}
