import { BookmarkPlus, ListPlus, Save, Trash2 } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { EStorageKey } from "src/constants/enum"
import {
  deleteList,
  getSavedLists,
  saveList
} from "src/modules/automation/services/page-inviter-storage.service"
import type {
  InviteCandidate,
  SavedInviteList
} from "src/modules/automation/types/page-inviter.types"
import { parseInviteeTokens, parseUidList } from "src/modules/automation/utils/page-inviter.util"
import { chromeUtils } from "src/utils/chrome.util"
import {
  Button,
  ConfirmDialog,
  IconButton,
  Input,
  LabelTip,
  Select
} from "src/modules/shared/ui"

/** Saved invitee lists, kept in sync with storage (the run writes "last invited"). */
export function useSavedLists() {
  const [lists, setLists] = useState<SavedInviteList[]>([])
  useEffect(() => {
    getSavedLists().then(setLists)
    return chromeUtils.onStorageChange<SavedInviteList[]>(EStorageKey.PAGE_INVITER_SAVED_LISTS, (v) => setLists(v ?? []))
  }, [])
  return { lists, setLists }
}

interface UseProps {
  lists: SavedInviteList[]
  onLists: (lists: SavedInviteList[]) => void
  /** Textarea value holding the chosen uids */
  value: string
  disabled?: boolean
  onChange: (value: string) => void
}

/**
 * One row: pick a saved list (people invited last time, or a named list) and
 * put its people in the selection — replacing it, or adding to it.
 */
export function SavedListPicker({ lists, onLists, value, disabled, onChange }: UseProps) {
  const { t } = useTranslation()
  const [selectedId, setSelectedId] = useState("")
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!lists.some((l) => l.id === selectedId)) setSelectedId(lists[0]?.id ?? "")
  }, [lists, selectedId])

  const current = useMemo(() => parseUidList(value), [value])
  const selected = lists.find((l) => l.id === selectedId)
  if (!lists.length) return null

  const apply = (mode: "replace" | "merge") => {
    if (!selected) return
    const ids = selected.people.map((p) => p.id)
    const next = mode === "replace" ? ids : Array.from(new Set([...current, ...ids]))
    // username links still waiting for their uid stay in the list
    const pending = parseInviteeTokens(value).usernames.map((u) => u.token)
    onChange([...next, ...pending].join("\n"))
    toast.success(
      t(mode === "replace" ? "page_inviter_lists_applied" : "page_inviter_lists_merged", {
        name: selected.name,
        count: next.length
      })
    )
  }

  return (
    <div className="bm-flex bm-flex-col bm-gap-1.5">
      <div className="bm-text-[12px] bm-font-medium bm-text-fg-muted">
        <LabelTip tip={t("page_inviter_lists_tip")}>{t("page_inviter_lists_use_title")}</LabelTip>
      </div>
      <div className="bm-flex bm-gap-1.5">
        <div className="bm-min-w-0 bm-flex-1">
          <Select<string>
            size="sm"
            value={selectedId}
            disabled={disabled}
            onChange={setSelectedId}
            options={lists.map((l) => ({
              value: l.id,
              label: `${l.name} · ${t("page_inviter_lists_people", { count: l.people.length })}`
            }))}
          />
        </div>
        <Button className="bm-shrink-0" size="sm" disabled={disabled || !selected} onClick={() => apply("replace")}>
          {t("page_inviter_lists_use")}
        </Button>
        <IconButton size="sm" variant="outline" label={t("page_inviter_lists_merge")} disabled={disabled || !selected} onClick={() => apply("merge")}>
          <ListPlus size={14} />
        </IconButton>
        <IconButton size="sm" variant="ghost" label={t("page_inviter_lists_delete")} disabled={disabled || !selected} onClick={() => setConfirmDelete(true)}>
          <Trash2 size={14} />
        </IconButton>
      </div>
      {selected && (
        <div className="bm-truncate bm-text-[11px] bm-text-fg-subtle">
          {selected.people.slice(0, 6).map((p) => p.name).join(", ")}
          {selected.people.length > 6 ? ` +${selected.people.length - 6}` : ""}
        </div>
      )}
      <ConfirmDialog
        open={confirmDelete}
        destructive
        title={t("page_inviter_lists_delete")}
        description={selected ? t("page_inviter_lists_delete_confirm", { name: selected.name }) : undefined}
        onOpenChange={setConfirmDelete}
        onConfirm={async () => {
          if (selected) onLists(await deleteList(selected.id))
          setConfirmDelete(false)
        }}
      />
    </div>
  )
}

interface SaveProps {
  lists: SavedInviteList[]
  onLists: (lists: SavedInviteList[]) => void
  value: string
  /** Names / avatars already known (from the friend list) */
  known: Map<string, InviteCandidate>
  disabled?: boolean
}

/** One row: save the people currently chosen as a named list. */
export function SaveListForm({ lists, onLists, value, known, disabled }: SaveProps) {
  const { t } = useTranslation()
  const [name, setName] = useState("")
  const current = useMemo(() => parseUidList(value), [value])

  const save = async () => {
    const listName = name.trim()
    if (!listName || !current.length) return
    const people = current.map(
      (id) => known.get(id) ?? lists.flatMap((l) => l.people).find((p) => p.id === id) ?? { id, name: id }
    )
    const existing = lists.find((l) => !l.auto && l.name === listName)
    onLists(
      await saveList({ id: existing?.id ?? `list-${Date.now()}`, name: listName, people, updatedAt: Date.now() })
    )
    setName("")
    toast.success(t("page_inviter_lists_saved", { name: listName, count: people.length }))
  }

  return (
    <div className="bm-flex bm-gap-1.5">
      <div className="bm-min-w-0 bm-flex-1">
        <Input
          size="sm"
          prefix={<BookmarkPlus size={13} />}
          value={name}
          disabled={disabled || !current.length}
          placeholder={t("page_inviter_lists_name_placeholder")}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && save()}
        />
      </div>
      <Button className="bm-shrink-0" size="sm" variant="outline" icon={<Save size={13} />} disabled={disabled || !name.trim() || !current.length} onClick={save}>
        {t("page_inviter_lists_save_short")}
      </Button>
    </div>
  )
}
