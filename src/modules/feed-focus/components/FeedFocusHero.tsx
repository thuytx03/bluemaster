import { Zap } from "lucide-react"
import { useTranslation } from "react-i18next"

import { cn } from "src/modules/shared/ui"

/**
 * Big on/off switch, after the status card of the
 * FriendFocus dashboard (MIT, see THIRD_PARTY_NOTICES.md).
 */
export default function FeedFocusHero({
  enabled,
  onToggle
}: {
  enabled: boolean
  onToggle: (enabled: boolean) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="bm-flex bm-flex-col bm-items-center bm-gap-2.5 bm-py-2 bm-text-center">
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label={t("feed_focus_switch")}
        onClick={() => onToggle(!enabled)}
        className={cn(
          "bm-relative bm-h-14 bm-w-28 bm-rounded-full bm-transition-all bm-duration-300 focus:bm-outline-none focus-visible:bm-shadow-glow",
          enabled
            ? "bm-bg-brand bm-shadow-[0_4px_20px_hsl(var(--x-brand)/0.4)]"
            : "bm-bg-surface-3 hover:bm-bg-line-strong"
        )}>
        <span
          className={cn(
            "bm-absolute bm-left-1 bm-top-1 bm-flex bm-h-12 bm-w-12 bm-items-center bm-justify-center bm-rounded-full bm-bg-white bm-shadow-pop bm-transition-transform bm-duration-300",
            enabled && "bm-translate-x-14"
          )}>
          <Zap
            size={22}
            className={
              enabled ? "bm-fill-current bm-text-brand" : "bm-text-fg-subtle"
            }
          />
        </span>
      </button>
      <div className="bm-text-[15px] bm-font-semibold bm-text-fg">
        {enabled ? t("feed_focus_on") : t("feed_focus_off")}
      </div>
    </div>
  )
}
