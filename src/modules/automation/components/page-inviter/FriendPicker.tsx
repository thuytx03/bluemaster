import { CheckSquare, Loader2, RefreshCw, Search, Square, UserCheck } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

import { normalizeForSearch } from "src/configs/tools.config"
import {
  fetchInvitableFriends,
  peekInvitableFriends
} from "src/modules/automation/services/page-inviter.service"
import { useShowMore } from "src/modules/automation/components/shared/useShowMore"
import type {
  InviteCandidate,
  InviteTargetPage
} from "src/modules/automation/types/page-inviter.types"
import { parseInviteeTokens, parseUidList } from "src/modules/automation/utils/page-inviter.util"
import {
  Avatar,
  Button,
  Callout,
  Checkbox,
  cn,
  Input,
  Select
} from "src/modules/shared/ui"

interface Props {
  pages: InviteTargetPage[]
  /** Textarea value holding the chosen uids */
  value: string
  disabled?: boolean
  onChange: (value: string) => void
  /** Called with the friends of each loaded list (lets saved lists keep names / avatars) */
  onLoaded?: (friends: InviteCandidate[]) => void
}

/**
 * Pick friends to invite from the list Facebook's invite dialog shows for a
 * Page (friends not invited yet and not following). Ticks are written to the
 * uid textarea, so a pasted list and a picked list stay one list.
 */
export function FriendPicker({ pages, value, disabled, onChange, onLoaded }: Props) {
  const { t } = useTranslation()
  const withId = pages.filter((p) => p.id)
  const [pageId, setPageId] = useState(withId[0]?.id ?? "")
  const [friends, setFriends] = useState<InviteCandidate[] | null>(
    () => peekInvitableFriends(withId[0]?.id ?? "")?.friends ?? null
  )
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [query, setQuery] = useState("")

  // keep the selected Page valid when the Page list changes
  useEffect(() => {
    if (!withId.some((p) => p.id === pageId)) setPageId(withId[0]?.id ?? "")
  }, [withId, pageId])

  const selected = useMemo(() => new Set(parseUidList(value)), [value])

  // load the list as soon as the picker shows (and when another Page is chosen)
  useEffect(() => {
    // a list fetched moments ago is shown at once (no spinner flash when switching modes)
    // a failure on another Page must not block loading this one
    setError(false)
    const cached = peekInvitableFriends(pageId)
    if (cached) {
      setFriends(cached.friends)
      onLoaded?.(cached.friends)
    } else if (pageId && !loading) load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId])

  const load = async () => {
    if (!pageId) return
    setLoading(true)
    setError(false)
    const res = await fetchInvitableFriends(pageId)
    setLoading(false)
    if (!res) {
      setError(true)
      return
    }
    setFriends(res.friends)
    onLoaded?.(res.friends)
  }

  // write the selection back, keeping uids the user pasted that are not in this list
  const commit = (next: Set<string>) =>
    onChange([...Array.from(next), ...parseInviteeTokens(value).usernames.map((u) => u.token)].join("\n"))

  const toggle = (id: string, on: boolean) => {
    const next = new Set(selected)
    if (on) next.add(id)
    else next.delete(id)
    commit(next)
  }

  const shown = useMemo(() => {
    const q = normalizeForSearch(query.trim())
    return (friends ?? []).filter((f) => !q || normalizeForSearch(f.name).includes(q) || f.id.includes(q))
  }, [friends, query])

  const { visible, more } = useShowMore(shown)

  const shownSelected = shown.filter((f) => selected.has(f.id)).length
  const allShownSelected = shown.length > 0 && shownSelected === shown.length

  const setShown = (on: boolean) => {
    const next = new Set(selected)
    for (const f of shown) {
      if (on) next.add(f.id)
      else next.delete(f.id)
    }
    commit(next)
  }

  if (!withId.length)
    return <Callout tone="neutral" compact>{t("page_inviter_picker_need_page")}</Callout>

  return (
    <div className="bm-flex bm-flex-col bm-gap-2 bm-rounded-xl bm-border bm-border-line bm-p-2">
      <div className="bm-flex bm-gap-2">
        {withId.length > 1 && (
          <Select<string>
            size="sm"
            className="bm-min-w-0 bm-flex-1"
            value={pageId}
            disabled={disabled || loading}
            onChange={(v) => {
              setPageId(v)
              setFriends(null)
            }}
            options={withId.map((p) => ({ value: p.id, label: p.name }))}
          />
        )}
        <Button
          size="sm"
          variant={friends ? "outline" : "primary"}
          className={withId.length > 1 ? "" : "bm-flex-1"}
          icon={loading ? <Loader2 size={14} className="bm-animate-spin" /> : friends ? <RefreshCw size={14} /> : <UserCheck size={14} />}
          disabled={disabled || loading}
          onClick={load}>
          {friends ? t("page_inviter_picker_reload") : t("page_inviter_picker_load")}
        </Button>
      </div>

      {error && <Callout tone="danger" compact>{t("page_inviter_picker_error")}</Callout>}

      {friends && (
        <>
          <Input
            size="sm"
            prefix={<Search size={13} />}
            value={query}
            placeholder={t("page_inviter_picker_search")}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="bm-flex bm-items-center bm-justify-between bm-text-[11.5px] bm-text-fg-muted">
            <span>{t("page_inviter_picker_count", { selected: selected.size, total: friends.length })}</span>
            <Button
              size="xs"
              variant="ghost"
              icon={allShownSelected ? <Square size={12} /> : <CheckSquare size={12} />}
              disabled={disabled || !shown.length}
              onClick={() => setShown(!allShownSelected)}>
              {allShownSelected
                ? t("page_inviter_picker_unselect_shown")
                : t("page_inviter_picker_select_shown", { count: shown.length })}
            </Button>
          </div>
          <ul className="bm-max-h-[280px] bm-overflow-y-auto">
            {visible.map((f) => {
              const on = selected.has(f.id)
              return (
                <li key={f.id}>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => toggle(f.id, !on)}
                    className={cn(
                      "bm-flex bm-w-full bm-items-center bm-gap-2 bm-rounded-lg bm-px-2 bm-py-1.5 bm-text-left hover:bm-bg-surface-2",
                      on && "bm-bg-brand-soft/50"
                    )}>
                    {/* visual only: the whole row toggles */}
                    <span className="bm-pointer-events-none">
                      <Checkbox checked={on} />
                    </span>
                    <Avatar src={f.avatar} name={f.name} size={24} />
                    <span className="bm-min-w-0 bm-flex-1 bm-truncate bm-text-[12.5px] bm-text-fg">{f.name}</span>
                  </button>
                </li>
              )
            })}
            {shown.length === 0 && (
              <li className="bm-py-3 bm-text-center bm-text-[12px] bm-text-fg-subtle">
                {friends.length ? t("page_inviter_picker_no_match") : t("page_inviter_reason_exhausted")}
              </li>
            )}
            {more && <li>{more}</li>}
          </ul>
        </>
      )}
    </div>
  )
}
