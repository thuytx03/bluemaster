import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "src/modules/shared/ui"

/** Renders a long list in steps ("show more") where a full pagination bar does not fit (popovers, dialogs). */
export function useShowMore<T>(items: T[], step = 50) {
  const { t } = useTranslation()
  const [limit, setLimit] = useState(step)

  // A new list (search, reload) starts again from the first step
  useEffect(() => setLimit(step), [items, step])

  const visible = items.length > limit ? items.slice(0, limit) : items
  const remaining = items.length - visible.length
  const more =
    remaining > 0 ? (
      <Button
        variant="ghost"
        size="xs"
        block
        onClick={() => setLimit((l) => l + step)}>
        {t("automation_show_more", { count: remaining })}
      </Button>
    ) : null

  return { visible, more }
}
