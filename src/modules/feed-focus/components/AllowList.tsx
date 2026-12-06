import { MousePointerClick, RefreshCw, Search } from "lucide-react"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

import { normalizeForSearch } from "src/configs/tools.config"
import { TableFacebookPagination } from "src/modules/facebook/components/TablePagination"
import type {
  FeedFocusEntry,
  FeedFocusListKey
} from "src/modules/feed-focus/types/feed-focus.types"
import { pickerUrl } from "src/modules/feed-focus/utils/feed-picker-dom.util"
import {
  Avatar,
  Button,
  Checkbox,
  EmptyState,
  Input
} from "src/modules/shared/ui"

interface AllowListProps {
  list: FeedFocusListKey
  entries: FeedFocusEntry[]
  syncedAt?: string
  syncing: number | null
  onSync: () => void
  onSetAllowed: (ids: string[], allowed: boolean) => void
}

/** One allow-list (friends, groups or following): sync, search, tick / untick, select all on the filter. */
export default function AllowList({
  list,
  entries,
  syncedAt,
  syncing,
  onSync,
  onSetAllowed
}: AllowListProps) {
  const { t, i18n } = useTranslation()
  const [query, setQuery] = useState("")
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(50)

  const filtered = useMemo(() => {
    const q = normalizeForSearch(query.trim())
    return q
      ? entries.filter((e) =>
          normalizeForSearch(`${e.name} ${e.slug ?? ""} ${e.id}`).includes(q)
        )
      : entries
  }, [entries, query])
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const visible = filtered.slice(
    (Math.min(page, totalPages) - 1) * pageSize,
    Math.min(page, totalPages) * pageSize
  )
  const allowedCount = entries.filter((e) => e.allowed).length

  return (
    <div className="bm-flex bm-flex-col bm-gap-2.5">
      <div className="bm-flex bm-flex-wrap bm-items-center bm-justify-between bm-gap-2">
        <div className="bm-text-[12px] bm-text-fg-muted">
          {t("feed_focus_allowed_count", {
            allowed: allowedCount,
            total: entries.length
          })}
          {syncedAt && (
            <span className="bm-text-fg-subtle">
              {" · "}
              {t("feed_focus_synced_at", {
                time: new Date(syncedAt).toLocaleString(i18n.language)
              })}
            </span>
          )}
        </div>
        <div className="bm-flex bm-gap-1.5">
          <Button
            size="xs"
            variant="ghost"
            icon={<MousePointerClick size={12} />}
            title={t("feed_focus_pick_hint")}
            onClick={() => window.open(pickerUrl(list), "_blank", "noopener")}>
            {t("feed_focus_pick_on_facebook")}
          </Button>
          <Button
            size="xs"
            variant="outline"
            icon={
              <RefreshCw
                size={12}
                className={syncing !== null ? "bm-animate-spin" : undefined}
              />
            }
            disabled={syncing !== null}
            onClick={onSync}>
            {syncing !== null
              ? t("feed_focus_syncing", { count: syncing })
              : t(`feed_focus_sync_${list}`)}
          </Button>
        </div>
      </div>

      {entries.length === 0 ? (
        <EmptyState
          compact
          title={t(`feed_focus_empty_${list}`)}
          description={t("feed_focus_empty_desc")}
        />
      ) : (
        <>
          <Input
            size="sm"
            prefix={<Search size={13} />}
            placeholder={t("feed_focus_search")}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setPage(1)
            }}
          />
          <div className="bm-flex bm-gap-2">
            <Button
              size="xs"
              variant="ghost"
              onClick={() =>
                onSetAllowed(
                  filtered.map((e) => e.id),
                  true
                )
              }>
              {t("feed_focus_select_all", { count: filtered.length })}
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() =>
                onSetAllowed(
                  filtered.map((e) => e.id),
                  false
                )
              }>
              {t("feed_focus_select_none")}
            </Button>
          </div>
          <ul className="bm-flex bm-flex-col bm-divide-y bm-divide-line bm-rounded-lg bm-border bm-border-line">
            {visible.map((e) => (
              <li
                key={e.id}
                className="bm-flex bm-items-center bm-gap-2.5 bm-px-2.5 bm-py-1.5">
                <Checkbox
                  checked={e.allowed}
                  onChange={(v) => onSetAllowed([e.id], v)}
                />
                <Avatar
                  src={e.avatar}
                  name={e.name}
                  size={26}
                  rounded={list === "groups" ? "xl" : "full"}
                />
                <a
                  href={`https://www.facebook.com/${list === "groups" ? `groups/${e.id}` : e.slug || e.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`bm-min-w-0 bm-flex-1 bm-truncate bm-text-[12.5px] ${e.allowed ? "bm-text-fg" : "bm-text-fg-subtle bm-line-through"}`}>
                  {e.name}
                </a>
              </li>
            ))}
          </ul>
          {filtered.length > pageSize && (
            <TableFacebookPagination
              currentPage={Math.min(page, totalPages)}
              totalPages={totalPages}
              pageSize={pageSize}
              totalItems={filtered.length}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size)
                setPage(1)
              }}
              pageSizeOptions={[50, 100, 200]}
            />
          )}
        </>
      )}
    </div>
  )
}
