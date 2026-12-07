import { Archive, ExternalLink, Play, Rocket, Trash2 } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import type { CleanerAction, CleanerConfig, CleanerSafety, CleanerThread } from "src/modules/content/types/message-cleaner.types"
import {
  Badge,
  Button,
  Callout,
  Checkbox,
  Disclosure,
  Field,
  Input,
  LabelTip,
  Modal,
  NumberInput,
  RadioGroup,
  Surface
} from "src/modules/shared/ui"

const useLt = () => {
  const { t } = useTranslation()
  return (key: string) => <LabelTip tip={t(`${key}_tip`)}>{t(key)}</LabelTip>
}

interface ActionProps {
  config: CleanerConfig
  disabled?: boolean
  onConfig: (update: (prev: CleanerConfig) => CleanerConfig) => void
}

/** Step 2: archive (reversible) or delete, and the backup option. */
export function CleanerActionSection({ config, disabled, onConfig }: ActionProps) {
  const { t } = useTranslation()
  const lt = useLt()
  return (
    <Surface padding="sm" icon={<Archive size={15} />} title={lt("message_cleaner_step_action")} bodyClassName="bm-flex bm-flex-col bm-gap-3">
      <RadioGroup<CleanerAction>
        variant="cards"
        columns={2}
        value={config.action}
        onChange={(v) => !disabled && onConfig((prev) => ({ ...prev, action: v }))}
        options={[
          { value: "archive", icon: <Archive size={15} />, label: t("message_cleaner_action_archive"), description: t("message_cleaner_action_archive_desc") },
          { value: "delete", icon: <Trash2 size={15} />, label: t("message_cleaner_action_delete"), description: t("message_cleaner_action_delete_desc") }
        ]}
      />
      <Checkbox
        checked={config.backup}
        disabled={disabled}
        onChange={(v) => onConfig((prev) => ({ ...prev, backup: v }))}
        label={lt("message_cleaner_backup")}
      />
      {config.action === "delete" && (
        <Callout tone="danger" compact>
          {config.backup ? t("message_cleaner_delete_warning_backup") : t("message_cleaner_delete_warning_no_backup")}
        </Callout>
      )}
    </Surface>
  )
}

interface StartProps {
  config: CleanerConfig
  targets: CleanerThread[]
  todayCount: number
  onMessagesPage: boolean
  /** The "Archived chats" list is the one open on the page */
  viewingArchived: boolean
  /** Ticked chats that are in the other list (main / Archived) and will not be processed now */
  otherListCount: number
  /** Ticked chats that are already archived (archive skips them) */
  alreadyArchivedCount: number
  disabled?: boolean
  onSafety: (safety: CleanerSafety) => void
  onStart: () => void
}

/** Step 3: summary, folded advanced settings, start (deleting asks to type the number of chats first). */
export function CleanerStartSection({
  config,
  targets,
  todayCount,
  onMessagesPage,
  viewingArchived,
  otherListCount,
  alreadyArchivedCount,
  disabled,
  onSafety,
  onStart
}: StartProps) {
  const { t } = useTranslation()
  const lt = useLt()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [typed, setTyped] = useState("")
  const { safety } = config

  const remaining = safety.dailyCap > 0 ? Math.max(0, safety.dailyCap - todayCount) : Infinity
  const capReached = remaining === 0
  // encrypted chats cannot be backed up: with backup on they are skipped, not processed
  const e2eeSkipped = config.backup ? targets.filter((x) => x.e2ee).length : 0
  const count = Math.min(targets.length - e2eeSkipped, remaining)

  const num = (k: keyof CleanerSafety, min: number, max: number, suffix?: string) => (
    <NumberInput
      size="sm"
      min={min}
      max={max}
      suffix={suffix}
      disabled={disabled}
      value={safety[k]}
      onChange={(v) => {
        const value = Math.min(max, Math.max(min, v ?? min))
        const next = { ...safety, [k]: value }
        if (k === "delayMin" && value > next.delayMax) next.delayMax = value
        if (k === "delayMax" && value < next.delayMin) next.delayMin = value
        onSafety(next)
      }}
    />
  )

  const start = () => {
    if (config.action === "delete") {
      setTyped("")
      setConfirmOpen(true)
    } else onStart()
  }

  return (
    <Surface padding="sm" icon={<Rocket size={15} />} title={lt("message_cleaner_step_start")} bodyClassName="bm-flex bm-flex-col bm-gap-3">
      <div className="bm-flex bm-flex-wrap bm-items-center bm-gap-1.5 bm-text-[12px] bm-text-fg-muted">
        <Badge size="sm" tone={capReached ? "danger" : "neutral"}>
          {t("message_cleaner_today", { count: todayCount, cap: safety.dailyCap || "∞" })}
        </Badge>
        <span>{t("message_cleaner_pace", { min: safety.delayMin, max: safety.delayMax })}</span>
      </div>

      <Disclosure title={t("page_inviter_advanced_title")}>
        <div className="bm-grid bm-grid-cols-2 bm-gap-2">
          <Field label={lt("message_cleaner_delay_min")}>{num("delayMin", 2, 600, "s")}</Field>
          <Field label={lt("message_cleaner_delay_max")}>{num("delayMax", 2, 600, "s")}</Field>
          <Field label={lt("message_cleaner_daily_cap")} hint={t("page_inviter_zero_unlimited")}>{num("dailyCap", 0, 5000)}</Field>
          <Field label={lt("message_cleaner_max_fails")}>{num("maxConsecutiveFails", 1, 20)}</Field>
        </div>
      </Disclosure>

      {!onMessagesPage && (
        <Callout
          tone="warning"
          compact
          action={
            <Button size="xs" variant="outline" icon={<ExternalLink size={12} />} onClick={() => (location.href = "https://www.facebook.com/messages/")}>
              {t("message_cleaner_open_messages")}
            </Button>
          }>
          {t("message_cleaner_need_messages_page")}
        </Callout>
      )}
      {onMessagesPage && otherListCount > 0 && (
        <Callout tone="warning" compact>
          {t(viewingArchived ? "message_cleaner_other_list_main" : "message_cleaner_other_list_archived", { count: otherListCount })}
        </Callout>
      )}
      {alreadyArchivedCount > 0 && (
        <Callout tone="info" compact>
          {t("message_cleaner_already_archived", { count: alreadyArchivedCount })}
        </Callout>
      )}
      {e2eeSkipped > 0 && <Callout tone="info" compact>{t("message_cleaner_e2ee_skipped", { count: e2eeSkipped })}</Callout>}
      {capReached && <Callout tone="danger" compact>{t("message_cleaner_daily_cap_reached")}</Callout>}

      <div className="bm-sticky bm-bottom-0 bm-flex bm-flex-col bm-gap-1 bm-bg-surface bm-pt-1">
        <Button
          block
          variant={config.action === "delete" ? "danger" : "primary"}
          icon={<Play size={14} />}
          disabled={disabled || !count || !onMessagesPage}
          onClick={start}>
          {t(config.action === "delete" ? "message_cleaner_start_delete" : "message_cleaner_start_archive", { count })}
        </Button>
        {!targets.length && !otherListCount && !alreadyArchivedCount && <div className="bm-text-center bm-text-[11px] bm-text-fg-subtle">{t("message_cleaner_hint_select")}</div>}
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={t("message_cleaner_confirm_title", { count })}
        footer={
          <div className="bm-flex bm-justify-end bm-gap-2">
            <Button size="sm" variant="outline" onClick={() => setConfirmOpen(false)}>
              {t("message_cleaner_confirm_cancel")}
            </Button>
            <Button
              size="sm"
              variant="danger"
              icon={<Trash2 size={13} />}
              disabled={typed.trim() !== String(count)}
              onClick={() => {
                setConfirmOpen(false)
                onStart()
              }}>
              {t("message_cleaner_start_delete", { count })}
            </Button>
          </div>
        }>
        <div className="bm-flex bm-flex-col bm-gap-2 bm-text-[12.5px]">
          <p>{config.backup ? t("message_cleaner_confirm_body_backup", { count }) : t("message_cleaner_confirm_body", { count })}</p>
          <Field label={t("message_cleaner_confirm_type", { count })}>
            <Input size="sm" autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={String(count)} />
          </Field>
        </div>
      </Modal>
    </Surface>
  )
}
