import { Link2, Play, Rocket, Users } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { FriendPicker } from "src/modules/automation/components/page-inviter/FriendPicker"
import {
  SaveListForm,
  SavedListPicker,
  useSavedLists
} from "src/modules/automation/components/page-inviter/SavedLists"
import { resolveInviteeText } from "src/modules/automation/services/page-inviter.service"
import type {
  InviteCandidate,
  InviteTargetPage,
  PageInviterAudience,
  PageInviterConfig,
  PageInviterEngine,
  PageInviterSafety
} from "src/modules/automation/types/page-inviter.types"
import { parseInviteeTokens, parseUidList, splitList } from "src/modules/automation/utils/page-inviter.util"
import {
  Badge,
  Button,
  Callout,
  Checkbox,
  Disclosure,
  Field,
  Input,
  LabelTip,
  NumberInput,
  Segmented,
  Select,
  Surface,
  Textarea
} from "src/modules/shared/ui"

const useLt = () => {
  const { t } = useTranslation()
  return (key: string, text?: string) => <LabelTip tip={t(`${key}_tip`)}>{text ?? t(key)}</LabelTip>
}

// ===================================================================== step 2

interface AudienceProps {
  audience: PageInviterAudience
  engine: PageInviterEngine
  /** Pages of the run: the friend list is loaded for one of them */
  pages: InviteTargetPage[]
  disabled?: boolean
  /** Updater form: async results (username → uid) apply to the latest audience */
  onChange: (update: (prev: PageInviterAudience) => PageInviterAudience) => void
  /** Ids Facebook still lets this account invite (from the loaded friend list), for step 3's estimate */
  onInvitable?: (ids: Set<string> | null) => void
}

/** Step 2: everybody (with optional filters) or hand-picked people. */
export function AudienceSection({ audience, engine, pages, disabled, onChange, onInvitable }: AudienceProps) {
  const { t } = useTranslation()
  const lt = useLt()
  const set = <K extends keyof PageInviterAudience>(k: K, v: PageInviterAudience[K]) =>
    onChange((prev) => ({ ...prev, [k]: v }))
  const [known, setKnown] = useState<Map<string, InviteCandidate>>(new Map())
  const { lists, setLists } = useSavedLists()
  const chosenIds = parseUidList(audience.includeUids)
  const chosen = chosenIds.length
  const [invitable, setInvitable] = useState<Set<string> | null>(null)
  // chosen people Facebook no longer lists (already invited / following): they will be skipped
  const notInvitable = invitable ? chosenIds.filter((id) => !invitable.has(id)) : []

  // username links → uids (Facebook only takes numeric ids)
  type UidField = "includeUids" | "excludeUids"
  const [resolving, setResolving] = useState<{ field: UidField; done: number; total: number } | null>(null)
  const pendingOf = (field: UidField) => parseInviteeTokens(audience[field]).usernames.length
  const resolveField = async (field: UidField) => {
    const total = pendingOf(field)
    if (!total || resolving) return
    setResolving({ field, done: 0, total })
    const original = audience[field]
    const res = await resolveInviteeText(original, (done, all) => setResolving({ field, done, total: all }))
    setResolving(null)
    // only replace the text if the user did not edit it while it was resolving
    onChange((prev) => (prev[field] === original ? { ...prev, [field]: res.text } : prev))
    if (res.resolved) toast.success(t("page_inviter_uid_resolved", { count: res.resolved }))
    if (res.failed.length) toast.error(t("page_inviter_uid_resolve_failed", { list: res.failed.join(", ") }))
  }
  const pendingNotice = (field: UidField) => {
    const pending = pendingOf(field)
    const busy = resolving?.field === field
    if (!pending && !busy) return null
    return (
      <Callout
        tone="warning"
        compact
        action={
          <Button size="xs" variant="outline" icon={<Link2 size={12} />} loading={busy} disabled={disabled || !!resolving} onClick={() => resolveField(field)}>
            {busy ? `${resolving!.done}/${resolving!.total}` : t("page_inviter_uid_resolve")}
          </Button>
        }>
        {t("page_inviter_uid_pending", { count: pending })}
      </Callout>
    )
  }

  const activeFilters =
    splitList(audience.includeKeywords).length +
    splitList(audience.excludeKeywords).length +
    (audience.gender !== "all" ? 1 : 0) +
    parseUidList(audience.excludeUids).length

  return (
    <Surface
      padding="sm"
      icon={<Users size={15} />}
      title={lt("page_inviter_step_people")}
      bodyClassName="bm-flex bm-flex-col bm-gap-3">
      <Segmented<PageInviterAudience["source"]>
        size="sm"
        block
        value={audience.source}
        onChange={(v) => !disabled && set("source", v)}
        options={[
          { value: "all", label: t("page_inviter_audience_all") },
          { value: "list", label: t("page_inviter_audience_list") }
        ]}
      />

      {audience.source === "all" ? (
        <>
          <div className="bm-text-[12px] bm-text-fg-muted">{t("page_inviter_audience_all_desc")}</div>
          <Disclosure
            title={t("page_inviter_filters_title")}
            summary={activeFilters ? t("page_inviter_filters_active", { count: activeFilters }) : t("page_inviter_filters_none")}>
            <div className="bm-grid bm-grid-cols-2 bm-gap-2">
              <Field label={lt("page_inviter_include_keywords")}>
                <Input size="sm" disabled={disabled} value={audience.includeKeywords} onChange={(e) => set("includeKeywords", e.target.value)} placeholder={t("page_inviter_keywords_placeholder")} />
              </Field>
              <Field label={lt("page_inviter_exclude_keywords")}>
                <Input size="sm" disabled={disabled} value={audience.excludeKeywords} onChange={(e) => set("excludeKeywords", e.target.value)} placeholder={t("page_inviter_keywords_placeholder")} />
              </Field>
              <Field label={lt("page_inviter_gender")}>
                <Select<PageInviterAudience["gender"]>
                  size="sm"
                  disabled={disabled}
                  value={audience.gender}
                  onChange={(v) => set("gender", v)}
                  options={[
                    { value: "all", label: t("page_inviter_gender_all") },
                    { value: "male", label: t("page_inviter_gender_male") },
                    { value: "female", label: t("page_inviter_gender_female") }
                  ]}
                />
              </Field>
              <Field label={lt("page_inviter_exclude_uids")}>
                <Input size="sm" mono disabled={disabled} value={audience.excludeUids} onChange={(e) => set("excludeUids", e.target.value)} onBlur={() => resolveField("excludeUids")} placeholder="uid, link…" />
              </Field>
            </div>
            {pendingNotice("excludeUids")}
            <Checkbox checked={audience.skipInvited} disabled={disabled} onChange={(v) => set("skipInvited", v)} label={lt("page_inviter_skip_invited")} />
            {engine === "dom" && <Callout tone="warning" compact>{t("page_inviter_audience_dom_note")}</Callout>}
          </Disclosure>
        </>
      ) : (
        <>
          <SavedListPicker lists={lists} onLists={setLists} value={audience.includeUids} disabled={disabled} onChange={(v) => set("includeUids", v)} />
          <FriendPicker
            pages={pages}
            value={audience.includeUids}
            disabled={disabled}
            onChange={(v) => set("includeUids", v)}
            onLoaded={(list) => {
              setKnown((prev) => new Map([...prev, ...list.map((f) => [f.id, f] as const)]))
              const ids = new Set(list.map((f) => f.id))
              setInvitable(ids)
              onInvitable?.(ids)
            }}
          />
          {notInvitable.length > 0 && (
            <Callout
              tone="warning"
              compact
              action={
                <Button
                  size="xs"
                  variant="outline"
                  disabled={disabled}
                  onClick={() => {
                    const drop = new Set(notInvitable)
                    set("includeUids", [...chosenIds.filter((id) => !drop.has(id)), ...parseInviteeTokens(audience.includeUids).usernames.map((u) => u.token)].join("\n"))
                  }}>
                  {t("page_inviter_drop_not_invitable")}
                </Button>
              }>
              {t("page_inviter_not_invitable", {
                count: notInvitable.length,
                names: notInvitable.slice(0, 3).map((id) => known.get(id)?.name ?? lists.flatMap((l) => l.people).find((p) => p.id === id)?.name ?? id).join(", ")
              })}
            </Callout>
          )}
          <Disclosure
            title={lt("page_inviter_paste_title", t("page_inviter_paste_title"))}
            summary={pendingOf("includeUids") ? t("page_inviter_uid_pending", { count: pendingOf("includeUids") }) : undefined}
            defaultOpen={pendingOf("includeUids") > 0}>
            <Textarea
              rows={3}
              mono
              disabled={disabled}
              value={audience.includeUids}
              onChange={(e) => set("includeUids", e.target.value)}
              onBlur={() => resolveField("includeUids")}
              placeholder={"1000123456789\nhttps://facebook.com/username"}
            />
            {pendingNotice("includeUids")}
          </Disclosure>
          <div className="bm-flex bm-flex-col bm-gap-1.5">
            <div className="bm-text-[12px] bm-text-fg-muted">
              {chosen ? t("page_inviter_chosen_count", { count: chosen }) : t("page_inviter_chosen_none")}
            </div>
            {chosen > 0 && <SaveListForm lists={lists} onLists={setLists} value={audience.includeUids} known={known} disabled={disabled} />}
          </div>
        </>
      )}
    </Surface>
  )
}

// ===================================================================== step 3

interface StartProps {
  config: PageInviterConfig
  /** Ids still invitable on the picker's Page (null = not loaded) */
  invitable?: Set<string> | null
  todayCount: number
  /** Pages that can run with the current settings */
  runnableCount: number
  disabled?: boolean
  onEngine: (engine: PageInviterEngine) => void
  onSafety: (safety: PageInviterSafety) => void
  onStart: () => void
}

/** Step 3: one-line summary, folded advanced settings, and a start button that says how many people at most. */
export function StartSection({ config, invitable, todayCount, runnableCount, disabled, onEngine, onSafety, onStart }: StartProps) {
  const { t } = useTranslation()
  const lt = useLt()
  const { safety, audience } = config

  const num = (k: keyof PageInviterSafety, min: number, max: number, suffix?: string) => (
    <NumberInput
      size="sm"
      min={min}
      max={max}
      disabled={disabled}
      suffix={suffix}
      value={safety[k]}
      onChange={(v) => {
        const value = Math.min(max, Math.max(min, v ?? min))
        const next = { ...safety, [k]: value }
        // keep "from" ≤ "to"
        if (k === "delayMin" && value > next.delayMax) next.delayMax = value
        if (k === "delayMax" && value < next.delayMin) next.delayMin = value
        onSafety(next)
      }}
    />
  )

  const remainingToday = safety.dailyCap > 0 ? Math.max(0, safety.dailyCap - todayCount) : Infinity
  const capReached = remainingToday === 0
  const listIds = parseUidList(audience.includeUids)
  const listCount = invitable ? listIds.filter((id) => invitable.has(id)).length : listIds.length
  const perPage =
    audience.source === "list"
      ? Math.min(listCount, safety.perPageCap > 0 ? safety.perPageCap : Infinity)
      : safety.perPageCap > 0
        ? safety.perPageCap
        : Infinity
  const maxPeople = Math.min(remainingToday, perPage * Math.max(runnableCount, 0))
  const listEmpty = audience.source === "list" && listCount === 0

  const startLabel = Number.isFinite(maxPeople) && maxPeople > 0
    ? t("page_inviter_start_max", { count: maxPeople })
    : t("page_inviter_start_all")

  return (
    <Surface padding="sm" icon={<Rocket size={15} />} title={lt("page_inviter_step_start")} bodyClassName="bm-flex bm-flex-col bm-gap-3">
      <div className="bm-flex bm-flex-wrap bm-items-center bm-gap-1.5 bm-text-[12px] bm-text-fg-muted">
        <Badge size="sm" tone={capReached ? "danger" : "neutral"}>
          {t("page_inviter_today_count", { count: todayCount, cap: safety.dailyCap || "∞" })}
        </Badge>
        <span>{t("page_inviter_summary_pace", { batch: safety.batchSize, min: safety.delayMin, max: safety.delayMax })}</span>
      </div>

      <Disclosure title={t("page_inviter_advanced_title")} summary={t(`page_inviter_engine_${config.engine}`)}>
        <Field label={lt("page_inviter_section_engine")}>
          <Segmented<PageInviterEngine>
            size="sm"
            block
            value={config.engine}
            onChange={(v) => !disabled && onEngine(v)}
            options={[
              { value: "auto", label: t("page_inviter_engine_auto") },
              { value: "api", label: t("page_inviter_engine_api") },
              { value: "dom", label: t("page_inviter_engine_dom") }
            ]}
          />
        </Field>
        <div className="bm-text-[11.5px] bm-text-fg-muted">{t(`page_inviter_engine_${config.engine}_desc`)}</div>
        {audience.source === "list" && config.engine !== "api" && (
          <Callout tone="info" compact>{t("page_inviter_list_forces_api")}</Callout>
        )}
        <div className="bm-grid bm-grid-cols-2 bm-gap-2">
          <Field label={lt("page_inviter_batch_size")}>{num("batchSize", 1, 50)}</Field>
          <Field label={lt("page_inviter_daily_cap")} hint={t("page_inviter_zero_unlimited")}>{num("dailyCap", 0, 1000)}</Field>
          <Field label={lt("page_inviter_delay_min")}>{num("delayMin", 5, 3600, "s")}</Field>
          <Field label={lt("page_inviter_delay_max")}>{num("delayMax", 5, 3600, "s")}</Field>
          <Field label={lt("page_inviter_rest_after")} hint={t("page_inviter_zero_never")}>{num("restAfterBatches", 0, 100)}</Field>
          <Field label={lt("page_inviter_rest_minutes")}>{num("restMinutes", 0, 240, t("page_inviter_minutes_short"))}</Field>
          <Field label={lt("page_inviter_per_page_cap")} hint={t("page_inviter_zero_unlimited")}>{num("perPageCap", 0, 5000)}</Field>
          <Field label={lt("page_inviter_max_fails")}>{num("maxConsecutiveFails", 1, 10)}</Field>
        </div>
      </Disclosure>

      {config.pages.length > 0 && runnableCount < config.pages.length && (
        <Callout tone="warning" compact>
          {t("page_inviter_some_pages_skipped", { count: config.pages.length - runnableCount })}
        </Callout>
      )}
      {capReached && <Callout tone="danger" compact>{t("page_inviter_daily_cap_reached")}</Callout>}

      <div className="bm-sticky bm-bottom-0 bm-flex bm-flex-col bm-gap-1 bm-bg-surface bm-pt-1">
        <Button block icon={<Play size={14} />} disabled={disabled || !runnableCount || capReached || listEmpty || maxPeople === 0} onClick={onStart}>
          {startLabel}
        </Button>
        <div className="bm-text-center bm-text-[11px] bm-text-fg-subtle">
          {!config.pages.length
            ? t("page_inviter_hint_no_page")
            : listEmpty
              ? t("page_inviter_hint_no_people")
              : t("page_inviter_start_pages", { count: runnableCount })}
        </div>
      </div>
    </Surface>
  )
}
