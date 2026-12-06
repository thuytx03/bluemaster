import { Rss, Users, UsersRound } from "lucide-react"
import { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import type {
  FeedFocusListKey,
  FeedFocusSettings
} from "src/modules/feed-focus/types/feed-focus.types"
import { Badge, Switch } from "src/modules/shared/ui"

const ICON: Record<FeedFocusListKey, ReactNode> = {
  friends: <Users size={15} />,
  groups: <UsersRound size={15} />,
  pages: <Rss size={15} />
}

/**
 * "Content sources" card after the FriendFocus dashboard (MIT, see
 * THIRD_PARTY_NOTICES.md): friends are always a source, following and groups
 * can be switched off; plus the display options.
 */
export default function FeedFocusSources({
  settings,
  onSource,
  onOption
}: {
  settings: FeedFocusSettings
  onSource: (key: "groups" | "pages", value: boolean) => void
  onOption: (
    key: "filterStories" | "showOwnPosts" | "showStatusBar",
    value: boolean
  ) => void
}) {
  const { t, i18n } = useTranslation()
  const ago = (iso?: string) => {
    if (!iso) return t("feed_focus_never_synced")
    const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
    return days <= 0
      ? t("feed_focus_synced_today")
      : t("feed_focus_synced_days", {
          count: days,
          date: new Date(iso).toLocaleDateString(i18n.language)
        })
  }

  const row = (key: FeedFocusListKey, toggle?: ReactNode) => {
    const list = settings[key]
    return (
      <div
        key={key}
        className="bm-flex bm-items-center bm-gap-3 bm-px-3 bm-py-2.5">
        <span className="bm-inline-flex bm-h-8 bm-w-8 bm-shrink-0 bm-items-center bm-justify-center bm-rounded-lg bm-bg-brand-soft bm-text-brand-ink">
          {ICON[key]}
        </span>
        <div className="bm-min-w-0 bm-flex-1">
          <div className="bm-flex bm-items-center bm-gap-2 bm-text-[12.5px] bm-font-semibold bm-text-fg">
            {t(`feed_focus_tab_${key}`)}
            <Badge size="xs">
              {list.filter((e) => e.allowed).length}/{list.length}
            </Badge>
          </div>
          <div className="bm-text-[11px] bm-text-fg-muted">
            {ago(settings.syncedAt[key])}
          </div>
        </div>
        {toggle}
      </div>
    )
  }

  return (
    <div className="bm-overflow-hidden bm-rounded-xl2 bm-border bm-border-line bm-bg-surface">
      <div className="bm-border-b bm-border-line bm-bg-surface-2/50 bm-px-3 bm-py-1.5 bm-text-[10px] bm-font-bold bm-uppercase bm-tracking-widest bm-text-fg-subtle">
        {t("feed_focus_sources_title")}
      </div>
      <div className="bm-divide-y bm-divide-line">
        {row(
          "friends",
          <span className="bm-text-[11px] bm-text-fg-subtle">
            {t("feed_focus_always_on")}
          </span>
        )}
        {row(
          "pages",
          <Switch
            size="sm"
            checked={settings.sources.pages}
            onChange={(v) => onSource("pages", v)}
          />
        )}
        {row(
          "groups",
          <Switch
            size="sm"
            checked={settings.sources.groups}
            onChange={(v) => onSource("groups", v)}
          />
        )}
      </div>
      <div className="bm-border-y bm-border-line bm-bg-surface-2/50 bm-px-3 bm-py-1.5 bm-text-[10px] bm-font-bold bm-uppercase bm-tracking-widest bm-text-fg-subtle">
        {t("feed_focus_display_title")}
      </div>
      <div className="bm-flex bm-flex-col bm-gap-2.5 bm-px-3 bm-py-3">
        <Switch
          size="sm"
          checked={settings.filterStories}
          onChange={(v) => onOption("filterStories", v)}
          label={t("feed_focus_opt_stories")}
        />
        <Switch
          size="sm"
          checked={settings.showOwnPosts}
          onChange={(v) => onOption("showOwnPosts", v)}
          label={t("feed_focus_opt_own_posts")}
        />
        <Switch
          size="sm"
          checked={settings.showStatusBar}
          onChange={(v) => onOption("showStatusBar", v)}
          label={t("feed_focus_opt_status_bar")}
        />
      </div>
    </div>
  )
}
