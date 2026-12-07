import { useTranslation } from "react-i18next"

/** First few names of a bulk action's targets, shown in its confirm dialog. */
export function BulkTargetsPreview({
  names,
  max = 5
}: {
  names: string[]
  max?: number
}) {
  const { t } = useTranslation()
  const shown = names.slice(0, max)
  const rest = names.length - shown.length
  if (shown.length === 0) return null
  return (
    <ul className="bm-list-inside bm-list-disc bm-space-y-0.5 bm-pl-1 bm-text-[12px] bm-text-fg-muted">
      {shown.map((name, i) => (
        <li key={i} className="bm-truncate">
          {name}
        </li>
      ))}
      {rest > 0 && (
        <li className="bm-list-none bm-italic bm-text-fg-subtle">
          {t("account_bulk_confirm_and_more", { count: rest })}
        </li>
      )}
    </ul>
  )
}
