import { CheckSquare, Loader2, Lock, MessagesSquare, RefreshCw, Search, Shield, ShieldCheck, Square } from "lucide-react"
import { useEffect, useMemo } from "react"
import { useTranslation } from "react-i18next"

import type { CleanerConfig, CleanerFilters, CleanerThread } from "src/modules/content/types/message-cleaner.types"
import { filterCleanerThreads, formatLastActivity } from "src/modules/content/utils/message-cleaner.util"
import { getThreadTypeLabel } from "src/modules/content/utils/download-messages.util"
import {
  Avatar,
  Badge,
  Button,
  Callout,
  Checkbox,
  cn,
  Disclosure,
  EmptyState,
  IconButton,
  Input,
  LabelTip,
  Select,
  Surface
} from "src/modules/shared/ui"

interface Props {
  config: CleanerConfig
  threads: CleanerThread[]
  loading: string | null
  /** Facebook stopped answering part-way: the list may be incomplete */
  loadError?: boolean
  /** The tab was hidden while loading, so the encrypted chats were not read from the page */
  pageSkipped?: boolean
  selected: Set<string>
  disabled?: boolean
  onLoad: () => void
  onSelect: (next: Set<string>) => void
  onConfig: (update: (prev: CleanerConfig) => CleanerConfig) => void
}

/** Step 1: load the chats, filter them, tick the ones to archive / delete, protect the ones never to touch. */
export function ChatSelectSection({ config, threads, loading, loadError, pageSkipped, selected, disabled, onLoad, onSelect, onConfig }: Props) {
  const { t } = useTranslation()
  const lt = (key: string) => <LabelTip tip={t(`${key}_tip`)}>{t(key)}</LabelTip>
  const { filters, protectedIds } = config
  const setFilter = <K extends keyof CleanerFilters>(k: K, v: CleanerFilters[K]) =>
    onConfig((prev) => ({ ...prev, filters: { ...prev.filters, [k]: v } }))

  // load once when the tool opens
  useEffect(() => {
    if (!threads.length && !loading) onLoad()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const shown = useMemo(() => filterCleanerThreads(threads, filters, protectedIds), [threads, filters, protectedIds])
  const protectedSet = useMemo(() => new Set(protectedIds), [protectedIds])
  const protectedThreads = threads.filter((th) => protectedSet.has(th.id))
  const shownSelected = shown.filter((th) => selected.has(th.id)).length
  const allShownSelected = shown.length > 0 && shownSelected === shown.length

  const toggle = (id: string) => {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    onSelect(next)
  }
  const setShown = (on: boolean) => {
    const next = new Set(selected)
    for (const th of shown) {
      if (on) next.add(th.id)
      else next.delete(th.id)
    }
    onSelect(next)
  }
  const toggleProtect = (id: string) => {
    onConfig((prev) => ({
      ...prev,
      protectedIds: prev.protectedIds.includes(id) ? prev.protectedIds.filter((x) => x !== id) : [...prev.protectedIds, id]
    }))
    if (selected.has(id)) {
      const next = new Set(selected)
      next.delete(id)
      onSelect(next)
    }
  }

  const activeFilters =
    (filters.type !== "all" ? 1 : 0) + (filters.olderThan !== "any" ? 1 : 0) + (filters.unread !== "any" ? 1 : 0)

  const row = (th: CleanerThread, isProtected: boolean) => {
    const on = selected.has(th.id)
    return (
      <li key={th.id} className={cn("bm-flex bm-items-center bm-gap-2 bm-rounded-lg bm-px-2 bm-py-1.5", on && "bm-bg-brand-soft/50")}>
        <button
          type="button"
          disabled={disabled || isProtected}
          onClick={() => toggle(th.id)}
          className="bm-flex bm-min-w-0 bm-flex-1 bm-items-center bm-gap-2 bm-text-left disabled:bm-cursor-default">
          {!isProtected && (
            <span className="bm-pointer-events-none">
              <Checkbox checked={on} />
            </span>
          )}
          <Avatar src={th.image} name={th.name} size={28} />
          <span className="bm-min-w-0 bm-flex-1">
            <span className="bm-flex bm-items-center bm-gap-1.5">
              <span className="bm-truncate bm-text-[12.5px] bm-font-medium bm-text-fg">{th.name || th.id}</span>
              {th.e2ee && <Lock size={11} className="bm-shrink-0 bm-text-fg-subtle" aria-label={t("message_cleaner_e2ee")} />}
              {(th.unreadCount ?? 0) > 0 && <Badge size="xs" tone="brand">{th.unreadCount}</Badge>}
              {th.archived && <Badge size="xs" tone="neutral">{t("message_cleaner_archived_badge")}</Badge>}
            </span>
            <span className="bm-block bm-truncate bm-text-[11px] bm-text-fg-subtle">
              {[th.e2ee ? t("message_cleaner_e2ee") : getThreadTypeLabel(th.threadType, t), formatLastActivity(th.updatedAt), th.snippet]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </span>
        </button>
        <IconButton
          size="xs"
          variant="ghost"
          disabled={disabled}
          label={t(isProtected ? "message_cleaner_unprotect" : "message_cleaner_protect")}
          onClick={() => toggleProtect(th.id)}>
          {isProtected ? <ShieldCheck size={13} className="bm-text-success" /> : <Shield size={13} />}
        </IconButton>
      </li>
    )
  }

  return (
    <Surface padding="sm" icon={<MessagesSquare size={15} />} title={lt("message_cleaner_step_chats")} bodyClassName="bm-flex bm-flex-col bm-gap-2">
      <div className="bm-flex bm-gap-2">
        <div className="bm-min-w-0 bm-flex-1">
          <Input
            size="sm"
            prefix={<Search size={13} />}
            value={filters.query}
            disabled={disabled}
            placeholder={t("message_cleaner_search")}
            onChange={(e) => setFilter("query", e.target.value)}
          />
        </div>
        <Button
          className="bm-shrink-0"
          size="sm"
          variant="outline"
          icon={loading ? <Loader2 size={14} className="bm-animate-spin" /> : <RefreshCw size={14} />}
          disabled={disabled || !!loading}
          onClick={onLoad}>
          {t("message_cleaner_reload")}
        </Button>
      </div>

      <Disclosure
        title={t("message_cleaner_filters")}
        summary={activeFilters ? t("page_inviter_filters_active", { count: activeFilters }) : t("page_inviter_filters_none")}>
        <div className="bm-grid bm-grid-cols-3 bm-gap-2">
          <Select<CleanerFilters["type"]>
            size="sm"
            value={filters.type}
            disabled={disabled}
            onChange={(v) => setFilter("type", v)}
            options={[
              { value: "all", label: t("message_cleaner_type_all") },
              { value: "ONE_TO_ONE", label: t("download_messages_tool_type_personal") },
              { value: "GROUP", label: t("download_messages_tool_type_group") },
              { value: "PAGE", label: t("download_messages_tool_type_fanpage") }
            ]}
          />
          <Select<CleanerFilters["olderThan"]>
            size="sm"
            value={filters.olderThan}
            disabled={disabled}
            onChange={(v) => setFilter("olderThan", v)}
            options={(["any", "30", "90", "180", "365"] as const).map((v) => ({
              value: v,
              label: v === "any" ? t("message_cleaner_age_any") : t("message_cleaner_age_days", { count: Number(v) })
            }))}
          />
          <Select<CleanerFilters["unread"]>
            size="sm"
            value={filters.unread}
            disabled={disabled}
            onChange={(v) => setFilter("unread", v)}
            options={[
              { value: "skip_unread", label: t("message_cleaner_unread_skip") },
              { value: "any", label: t("message_cleaner_unread_any") },
              { value: "only_unread", label: t("message_cleaner_unread_only") }
            ]}
          />
        </div>
        <div className="bm-text-[11px] bm-text-fg-subtle">{t("message_cleaner_filters_note")}</div>
      </Disclosure>

      {loadError && !loading && (
        <Callout tone="warning" compact>
          {t("message_cleaner_load_partial")}
        </Callout>
      )}

      {pageSkipped && !loading && (
        <Callout tone="info" compact>
          {t("message_cleaner_page_skipped")}
        </Callout>
      )}

      {loading ? (
        <div className="bm-flex bm-items-center bm-justify-center bm-gap-2 bm-py-4 bm-text-[12px] bm-text-fg-muted">
          <Loader2 size={14} className="bm-animate-spin" />
          {loading}
        </div>
      ) : (
        <>
          <div className="bm-flex bm-items-center bm-justify-between bm-text-[11.5px] bm-text-fg-muted">
            <span>{t("message_cleaner_count", { selected: selected.size, shown: shown.length, total: threads.length })}</span>
            <Button
              size="xs"
              variant="ghost"
              icon={allShownSelected ? <Square size={12} /> : <CheckSquare size={12} />}
              disabled={disabled || !shown.length}
              onClick={() => setShown(!allShownSelected)}>
              {allShownSelected ? t("page_inviter_picker_unselect_shown") : t("page_inviter_picker_select_shown", { count: shown.length })}
            </Button>
          </div>
          {shown.length ? (
            <ul className="bm-max-h-[320px] bm-overflow-y-auto">{shown.map((th) => row(th, false))}</ul>
          ) : (
            <EmptyState compact title={threads.length ? t("page_inviter_picker_no_match") : t("message_cleaner_empty")} />
          )}
        </>
      )}

      {protectedThreads.length > 0 && (
        <Disclosure title={lt("message_cleaner_protected")} summary={String(protectedThreads.length)}>
          <ul className="bm-max-h-[200px] bm-overflow-y-auto">{protectedThreads.map((th) => row(th, true))}</ul>
        </Disclosure>
      )}
    </Surface>
  )
}
