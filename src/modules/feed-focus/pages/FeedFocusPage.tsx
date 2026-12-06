import {
  ChevronDown,
  Download,
  ExternalLink,
  Focus,
  PartyPopper,
  Rss,
  Upload,
  Users,
  UsersRound
} from "lucide-react"
import { ReactNode, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import FbToolPage from "src/modules/facebook/components/FbToolPage"
import FbToolTabs from "src/modules/facebook/components/FbToolTabs"
import AllowList from "src/modules/feed-focus/components/AllowList"
import BlockedHistory from "src/modules/feed-focus/components/BlockedHistory"
import FeedFocusHero from "src/modules/feed-focus/components/FeedFocusHero"
import FeedFocusSetup from "src/modules/feed-focus/components/FeedFocusSetup"
import FeedFocusSources from "src/modules/feed-focus/components/FeedFocusSources"
import { useFeedFocus } from "src/modules/feed-focus/hooks/useFeedFocus"
import type { FeedFocusListKey } from "src/modules/feed-focus/types/feed-focus.types"
import { Button, Callout, cn, Surface } from "src/modules/shared/ui"

const LISTS: { key: FeedFocusListKey; icon: JSX.Element }[] = [
  { key: "friends", icon: <Users size={13} /> },
  { key: "pages", icon: <Rss size={13} /> },
  { key: "groups", icon: <UsersRound size={13} /> }
]

/** Collapsible section for the advanced parts, closed by default. */
function Section({
  title,
  hint,
  children
}: {
  title: string
  hint: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="bm-rounded-xl2 bm-border bm-border-line bm-bg-surface">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="bm-flex bm-w-full bm-items-center bm-gap-2 bm-px-3 bm-py-2.5 bm-text-left">
        <span className="bm-min-w-0 bm-flex-1">
          <span className="bm-block bm-text-[13px] bm-font-semibold bm-text-fg">
            {title}
          </span>
          <span className="bm-block bm-text-[11.5px] bm-text-fg-muted">
            {hint}
          </span>
        </span>
        <ChevronDown
          size={16}
          className={cn(
            "bm-shrink-0 bm-text-fg-subtle bm-transition-transform",
            open && "bm-rotate-180"
          )}
        />
      </button>
      {open && (
        <div className="bm-flex bm-flex-col bm-gap-3 bm-border-t bm-border-line bm-p-3">
          {children}
        </div>
      )}
    </div>
  )
}

/**
 * Feed Focus: an allowlist for the home feed. First run is one button (load
 * lists + switch on); afterwards the page shows the switch and stats, with
 * list editing and backups tucked into collapsible sections. Dashboard layout
 * follows FriendFocus (MIT, see THIRD_PARTY_NOTICES.md).
 */
export default function FeedFocusPage() {
  const { t } = useTranslation()
  const ff = useFeedFocus()
  const { settings } = ff
  const fileRef = useRef<HTMLInputElement>(null)
  const [justStarted, setJustStarted] = useState(false)
  const hasLists =
    settings.friends.length > 0 ||
    settings.groups.length > 0 ||
    settings.pages.length > 0
  const setupRunning =
    !!ff.setup &&
    Object.values(ff.setup).some(
      (s) => s.status === "running" || s.status === "waiting"
    )
  const showSetup =
    !hasLists || setupRunning || ff.setup?.friends.status === "error"
  const openImport = () => fileRef.current?.click()

  return (
    <FbToolPage
      title={t("fb_feed_focus")}
      description={t("feed_focus_description")}
      icon={<Focus size={16} />}
      hideDelayConfig>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="bm-hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void ff.importSettings(file)
          e.target.value = ""
        }}
      />

      {showSetup ? (
        <FeedFocusSetup
          setup={ff.setup}
          onStart={() => void ff.quickStart().then((on) => setJustStarted(on))}
          onRetry={(list) => void ff.retryStep(list)}
          onImport={openImport}
        />
      ) : (
        <>
          {justStarted && (
            <Callout tone="success" icon={<PartyPopper size={15} />}>
              <div className="bm-flex bm-flex-wrap bm-items-center bm-justify-between bm-gap-2">
                <span className="bm-text-[12.5px]">
                  {t("feed_focus_ready")}
                </span>
                <Button
                  size="xs"
                  variant="primary"
                  icon={<ExternalLink size={12} />}
                  onClick={() => location.assign("https://www.facebook.com/")}>
                  {t("feed_focus_open_feed")}
                </Button>
              </div>
            </Callout>
          )}

          <Surface padding="md">
            <FeedFocusHero
              enabled={settings.enabled}
              onToggle={(v) => ff.setOption("enabled", v)}
            />
            <div className="bm-mt-3 bm-border-t bm-border-line bm-pt-3">
              <BlockedHistory log={ff.log} />
            </div>
          </Surface>

          <FeedFocusSources
            settings={settings}
            onSource={ff.setSource}
            onOption={ff.setOption}
          />

          <Section
            title={t("feed_focus_lists_title")}
            hint={t("feed_focus_lists_hint")}>
            <FbToolTabs
              tabs={LISTS.map(({ key, icon }) => ({
                key,
                icon,
                label: `${t(`feed_focus_tab_${key}`)} (${settings[key].filter((e) => e.allowed).length})`,
                render: () => (
                  <AllowList
                    list={key}
                    entries={settings[key]}
                    syncedAt={settings.syncedAt[key]}
                    syncing={ff.syncing?.list === key ? ff.syncing.count : null}
                    onSync={() => void ff.sync(key)}
                    onSetAllowed={(ids, allowed) =>
                      void ff.setAllowed(key, ids, allowed)
                    }
                  />
                )
              }))}
            />
          </Section>

          <Section
            title={t("feed_focus_backup_title")}
            hint={t("feed_focus_backup_hint")}>
            <p className="bm-text-[12px] bm-leading-relaxed bm-text-fg-muted">
              {t("feed_focus_backup_desc")}
            </p>
            <div className="bm-flex bm-flex-wrap bm-gap-2">
              <Button
                size="sm"
                variant="outline"
                icon={<Download size={13} />}
                onClick={ff.exportSettings}>
                {t("feed_focus_export")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                icon={<Upload size={13} />}
                onClick={openImport}>
                {t("feed_focus_import")}
              </Button>
            </div>
          </Section>
        </>
      )}
    </FbToolPage>
  )
}
