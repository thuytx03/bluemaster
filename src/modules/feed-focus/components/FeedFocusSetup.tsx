import {
  Check,
  Loader2,
  RotateCw,
  Rss,
  Users,
  UsersRound,
  X
} from "lucide-react"
import { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import type { SetupStep } from "src/modules/feed-focus/hooks/useFeedFocus"
import type { FeedFocusListKey } from "src/modules/feed-focus/types/feed-focus.types"
import { Button, cn, Surface } from "src/modules/shared/ui"

const STEPS: { key: FeedFocusListKey; icon: ReactNode }[] = [
  { key: "friends", icon: <Users size={15} /> },
  { key: "pages", icon: <Rss size={15} /> },
  { key: "groups", icon: <UsersRound size={15} /> }
]

/**
 * First-run screen: one button loads friends, following and groups and turns
 * the filter on, showing each step as it happens. Restoring a backup is a
 * secondary link for people moving from FriendFocus or another browser.
 */
export default function FeedFocusSetup({
  setup,
  onStart,
  onRetry,
  onImport
}: {
  setup: Record<FeedFocusListKey, SetupStep> | null
  onStart: () => void
  onRetry: (list: FeedFocusListKey) => void
  onImport: () => void
}) {
  const { t } = useTranslation()
  const running =
    !!setup &&
    Object.values(setup).some(
      (s) => s.status === "running" || s.status === "waiting"
    )
  const friendsFailed = setup?.friends.status === "error"

  return (
    <Surface padding="lg" tone="brand">
      <div className="bm-text-center">
        <div className="bm-text-[30px] bm-leading-none">🎯</div>
        <h2 className="bm-mt-2 bm-text-[17px] bm-font-bold bm-text-fg">
          {t("feed_focus_setup_title")}
        </h2>
        <p className="bm-mx-auto bm-mt-1 bm-max-w-[360px] bm-text-[12.5px] bm-leading-relaxed bm-text-fg-muted">
          {t("feed_focus_setup_desc")}
        </p>
      </div>

      {!setup ? (
        <ul className="bm-mt-4 bm-flex bm-flex-col bm-gap-1.5 bm-text-[12.5px] bm-text-fg">
          <li>✅ {t("feed_focus_setup_keep")}</li>
          <li>🚫 {t("feed_focus_setup_hide")}</li>
          <li>🔒 {t("feed_focus_setup_private")}</li>
        </ul>
      ) : (
        <ul className="bm-mt-4 bm-flex bm-flex-col bm-gap-2">
          {STEPS.map(({ key, icon }) => {
            const step = setup[key]
            return (
              <li
                key={key}
                className="bm-flex bm-items-center bm-gap-2.5 bm-rounded-lg bm-border bm-border-line bm-bg-surface bm-px-3 bm-py-2">
                <span className="bm-text-brand-ink">{icon}</span>
                <span className="bm-min-w-0 bm-flex-1 bm-text-[12.5px] bm-text-fg">
                  {t(`feed_focus_setup_step_${key}`)}
                  {step.status === "error" && (
                    <span
                      className="bm-block bm-truncate bm-text-[11px] bm-text-danger"
                      title={step.error}>
                      {key === "friends"
                        ? t("feed_focus_setup_friends_failed")
                        : t("feed_focus_setup_optional_failed")}
                    </span>
                  )}
                </span>
                {step.status === "waiting" && (
                  <span className="bm-text-[11px] bm-text-fg-subtle">
                    {t("feed_focus_setup_waiting")}
                  </span>
                )}
                {step.status === "running" && (
                  <Loader2
                    size={15}
                    className="bm-animate-spin bm-text-brand"
                  />
                )}
                {step.status === "done" && (
                  <span className="bm-inline-flex bm-items-center bm-gap-1 bm-text-[12px] bm-font-semibold bm-text-success">
                    <Check size={14} /> {step.count}
                  </span>
                )}
                {step.status === "error" && (
                  <Button
                    size="xs"
                    variant="outline"
                    icon={<RotateCw size={12} />}
                    onClick={() => onRetry(key)}>
                    {t("feed_focus_setup_retry")}
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {friendsFailed && (
        <div className="bm-mt-3 bm-flex bm-items-start bm-gap-2 bm-rounded-lg bm-bg-danger-soft bm-px-3 bm-py-2 bm-text-[12px] bm-text-danger">
          <X size={14} className="bm-mt-0.5 bm-shrink-0" />
          {t("feed_focus_setup_friends_failed_hint")}
        </div>
      )}

      {!setup && (
        <Button
          block
          size="lg"
          variant="primary"
          className="bm-mt-5"
          onClick={onStart}>
          {t("feed_focus_setup_start")}
        </Button>
      )}
      {running && (
        <p className="bm-mt-3 bm-text-center bm-text-[11.5px] bm-text-fg-muted">
          {t("feed_focus_setup_running_hint")}
        </p>
      )}

      <div
        className={cn(
          "bm-mt-4 bm-border-t bm-border-line bm-pt-3 bm-text-center",
          running && "bm-hidden"
        )}>
        <button
          type="button"
          onClick={onImport}
          className="bm-text-[12px] bm-text-brand-ink hover:bm-underline">
          {t("feed_focus_setup_import_link")}
        </button>
        <p className="bm-mt-0.5 bm-text-[11px] bm-text-fg-subtle">
          {t("feed_focus_setup_import_hint")}
        </p>
      </div>
    </Surface>
  )
}
