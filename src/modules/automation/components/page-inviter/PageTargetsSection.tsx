import { Check, ChevronDown, ExternalLink, Flag, Loader2, MapPin, Plus, Search, Trash2 } from "lucide-react"
import { ReactNode, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { resolveEngine } from "src/modules/automation/hooks/usePageInviter"
import {
  fetchManagedPages,
  fetchPageProfile,
  resolvePage
} from "src/modules/automation/services/page-inviter.service"
import type {
  InviteTargetPage,
  PageInviterConfig
} from "src/modules/automation/types/page-inviter.types"
import { normalizeForSearch } from "src/configs/tools.config"
import { useFacebook } from "src/modules/facebook/hooks/useFacebookSession"
import {
  Avatar,
  Badge,
  Button,
  cn,
  EmptyState,
  IconButton,
  Input,
  LabelTip,
  Surface,
  Tooltip
} from "src/modules/shared/ui"

interface Props {
  config: PageInviterConfig
  disabled?: boolean
  /** Updater form: async results apply to the latest list, never to a stale copy */
  onChange: (update: (prev: InviteTargetPage[]) => InviteTargetPage[]) => void
}

export function PageTargetsSection({ config, disabled, onChange }: Props) {
  const { t } = useTranslation()
  const lt = (key: string, text?: string) => <LabelTip tip={t(`${key}_tip`)}>{text ?? t(key)}</LabelTip>
  const { profile } = useFacebook()
  const [input, setInput] = useState("")
  const [adding, setAdding] = useState(false)
  const [managedOpen, setManagedOpen] = useState(false)
  const [managed, setManaged] = useState<InviteTargetPage[] | null>(null)
  const [query, setQuery] = useState("")

  const pages = config.pages

  // Pages saved by older versions got the HTML title "Facebook" and no picture: fetch the real ones once
  const refreshed = useRef(new Set<string>())
  useEffect(() => {
    const stale = pages.filter(
      (p) => p.id && !refreshed.current.has(p.id) && (!p.avatar || p.name.trim().toLowerCase() === "facebook")
    )
    if (!stale.length) return
    stale.forEach((p) => refreshed.current.add(p.id))
    Promise.all(stale.map((p) => fetchPageProfile(p.id))).then((profiles) => {
      const byId = new Map(stale.map((p, i) => [p.id, profiles[i]]))
      if (![...byId.values()].some(Boolean)) return
      onChange((prev) =>
        prev.map((p) => {
          const prof = byId.get(p.id)
          return prof ? { ...p, name: prof.name, avatar: prof.avatar ?? p.avatar } : p
        })
      )
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages])

  const addPages = (list: InviteTargetPage[]) => {
    const seen = new Set(pages.map((p) => p.id || p.url))
    const fresh = list.filter((p) => !seen.has(p.id || p.url))
    if (fresh.length)
      onChange((prev) => {
        const have = new Set(prev.map((p) => p.id || p.url))
        return [...prev, ...fresh.filter((p) => !have.has(p.id || p.url))]
      })
    return fresh.length
  }

  const addFromText = async (text: string) => {
    if (!text.trim()) return
    setAdding(true)
    try {
      const page = await resolvePage(text)
      if (!page) {
        toast.error(t("page_inviter_error_invalid_page"))
        return
      }
      if (!page.id) toast.warning(t("page_inviter_warn_no_page_id"))
      if (addPages([page])) setInput("")
      else toast.info(t("page_inviter_page_already_added"))
    } finally {
      setAdding(false)
    }
  }

  const toggleManaged = async () => {
    const next = !managedOpen
    setManagedOpen(next)
    if (!next || managed || !profile?.uid) return
    setManaged(await fetchManagedPages(profile.uid))
  }

  const addedIds = new Set(pages.map((p) => p.id).filter(Boolean))
  const shownManaged = (managed ?? []).filter(
    (p) => !query.trim() || normalizeForSearch(p.name).includes(normalizeForSearch(query.trim()))
  )

  /** Click a managed Page: add it, or remove it when it is already in the list */
  const toggleManagedPage = (page: InviteTargetPage) => {
    if (addedIds.has(page.id)) onChange((prev) => prev.filter((p) => p.id !== page.id))
    else addPages([page])
  }

  const addAllManaged = () => addPages(shownManaged)

  const engineBadge = (page: InviteTargetPage) => {
    const engine = resolveEngine(config, page)
    const tip = (key: string, badge: ReactNode) => (
      <Tooltip content={<span className="bm-block bm-max-w-[240px]">{t(key)}</span>}>{badge}</Tooltip>
    )
    if (engine === "api") return tip("page_inviter_badge_api_tip", <Badge size="xs" tone="success">API</Badge>)
    if (engine === "dom")
      return tip("page_inviter_badge_dom_tip", <Badge size="xs" tone="info">{t("page_inviter_engine_dom_short")}</Badge>)
    return engine === "need_template"
      ? tip("page_inviter_badge_need_template_tip", <Badge size="xs" tone="warning">{t("page_inviter_badge_need_template")}</Badge>)
      : tip("page_inviter_badge_need_open_tip", <Badge size="xs" tone="warning">{t("page_inviter_badge_need_open")}</Badge>)
  }

  return (
    <Surface
      padding="sm"
      icon={<Flag size={15} />}
      title={lt("page_inviter_step_pages")}
      description={t("page_inviter_section_pages_desc")}
      bodyClassName="bm-flex bm-flex-col bm-gap-2">
      <div className="bm-flex bm-gap-2">
        <div className="bm-min-w-0 bm-flex-1">
        <Input
          size="sm"
          value={input}
          disabled={disabled || adding}
          placeholder={t("page_inviter_page_input_placeholder")}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && addFromText(input)}
        />
        </div>
        <Button
          className="bm-shrink-0"
          size="sm"
          icon={adding ? <Loader2 size={14} className="bm-animate-spin" /> : <Plus size={14} />}
          disabled={disabled || adding || !input.trim()}
          onClick={() => addFromText(input)}>
          {t("page_inviter_button_add")}
        </Button>
      </div>
      <div className="bm-flex bm-flex-wrap bm-gap-2">
        <Tooltip content={<span className="bm-block bm-max-w-[240px]">{t("page_inviter_button_current_page_tip")}</span>}>
          <Button
            size="xs"
            variant="outline"
            icon={<MapPin size={13} />}
            disabled={disabled || adding}
            onClick={() => addFromText(location.href)}>
            {t("page_inviter_button_current_page")}
          </Button>
        </Tooltip>
        <Tooltip content={<span className="bm-block bm-max-w-[240px]">{t("page_inviter_button_managed_pages_tip")}</span>}>
          <Button
            size="xs"
            variant={managedOpen ? "secondary" : "outline"}
            icon={<Flag size={13} />}
            iconRight={
              <ChevronDown
                size={13}
                className={cn("bm-transition-transform", managedOpen && "bm-rotate-180")}
              />
            }
            disabled={disabled}
            aria-expanded={managedOpen}
            onClick={toggleManaged}>
            {t("page_inviter_button_managed_pages")}
          </Button>
        </Tooltip>
      </div>

      {managedOpen && (
        <div className="bm-overflow-hidden bm-rounded-xl bm-border bm-border-line bm-bg-surface bm-shadow-sm">
          {managed === null ? (
            <div className="bm-flex bm-items-center bm-justify-center bm-gap-2 bm-py-4 bm-text-[12px] bm-text-fg-muted">
              <Loader2 size={14} className="bm-animate-spin" />
              {t("page_inviter_loading_managed_pages")}
            </div>
          ) : managed.length === 0 ? (
            <EmptyState compact title={t("page_inviter_no_managed_pages")} />
          ) : (
            <>
              {managed.length > 6 && (
                <div className="bm-border-b bm-border-line bm-p-2">
                  <Input
                    size="sm"
                    prefix={<Search size={13} />}
                    value={query}
                    placeholder={t("page_inviter_search_pages")}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
              )}
              <ul className="bm-max-h-[240px] bm-overflow-y-auto bm-p-1">
                {shownManaged.map((p) => {
                  const added = addedIds.has(p.id)
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => toggleManagedPage(p)}
                        className={cn(
                          "bm-flex bm-w-full bm-items-center bm-gap-2 bm-rounded-lg bm-px-2 bm-py-1.5 bm-text-left bm-transition-colors hover:bm-bg-surface-2",
                          added && "bm-bg-brand-soft/50"
                        )}>
                        <Avatar src={p.avatar} name={p.name} size={24} />
                        <span className="bm-min-w-0 bm-flex-1 bm-truncate bm-text-[12.5px] bm-text-fg">{p.name}</span>
                        {added && <Check size={14} className="bm-shrink-0 bm-text-brand-ink" />}
                      </button>
                    </li>
                  )
                })}
                {shownManaged.length === 0 && (
                  <li className="bm-px-2 bm-py-3 bm-text-center bm-text-[12px] bm-text-fg-subtle">
                    {t("page_inviter_no_page_match")}
                  </li>
                )}
              </ul>
              <div className="bm-flex bm-items-center bm-justify-between bm-border-t bm-border-line bm-px-2.5 bm-py-1.5 bm-text-[11.5px] bm-text-fg-muted">
                <span>{t("page_inviter_managed_added", { count: managed.filter((p) => addedIds.has(p.id)).length, total: managed.length })}</span>
                <Button size="xs" variant="ghost" onClick={addAllManaged}>
                  {t("page_inviter_button_add_all")}
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {pages.length === 0 ? (
        <EmptyState compact title={t("page_inviter_no_pages")} />
      ) : (
        <ul className="bm-divide-y bm-divide-line bm-rounded-xl bm-border bm-border-line">
          {pages.map((page, i) => (
            <li key={page.id || page.url} className="bm-flex bm-items-center bm-gap-2 bm-px-2.5 bm-py-2">
              <span className="bm-w-4 bm-text-[11px] bm-tabular-nums bm-text-fg-subtle">{i + 1}</span>
              <Avatar src={page.avatar} name={page.name} size={24} />
              <div className="bm-min-w-0 bm-flex-1">
                <div className="bm-truncate bm-text-[12.5px] bm-font-medium bm-text-fg">{page.name}</div>
                <div className="bm-truncate bm-text-[11px] bm-text-fg-subtle">{page.id || page.url}</div>
              </div>
              {engineBadge(page)}
              <IconButton
                size="xs"
                label={t("page_inviter_button_open_page")}
                onClick={() => {
                  // the on-page engine needs the Page in this tab; otherwise keep this view and open a new tab
                  if (resolveEngine(config, page) === "need_open_page") location.href = page.url
                  else window.open(page.url, "_blank", "noopener")
                }}>
                <ExternalLink size={13} />
              </IconButton>
              <IconButton
                size="xs"
                variant="ghost"
                label={t("page_inviter_button_remove")}
                disabled={disabled}
                onClick={() => onChange((prev) => prev.filter((p) => (p.id || p.url) !== (page.id || page.url)))}>
                <Trash2 size={13} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}

    </Surface>
  )
}
