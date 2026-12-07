import { useCallback, useEffect, useMemo, useState } from "react"

/**
 * Row selection for a filtered, paginated table.
 *
 * - `rows` is the filtered list (what the search/filters currently show).
 *   Selected ids that leave it are pruned, and `selectedIds` / `selectedRows`
 *   are always the intersection of the selection with `rows`, so bulk actions
 *   never touch rows the user can no longer see.
 * - `visibleRows` is the current table page; the header checkbox toggles it.
 * - `isSelectable` excludes rows (e.g. already processed) from select-all.
 */
export function useBulkSelection<T extends { id: string }>({
  rows,
  visibleRows,
  isSelectable
}: {
  rows: T[]
  visibleRows: T[]
  isSelectable?: (row: T) => boolean
}) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set())

  const rowIds = useMemo(() => new Set(rows.map((row) => row.id)), [rows])

  // Drop selected ids that are no longer in the filtered list.
  useEffect(() => {
    setSelected((prev) => {
      let changed = false
      const next = new Set<string>()
      prev.forEach((id) => {
        if (rowIds.has(id)) next.add(id)
        else changed = true
      })
      return changed ? next : prev
    })
  }, [rowIds])

  const selectedRows = useMemo(
    () => rows.filter((row) => selected.has(row.id)),
    [rows, selected]
  )
  const selectedIds = useMemo(
    () => selectedRows.map((row) => row.id),
    [selectedRows]
  )

  const selectableVisibleIds = (
    isSelectable ? visibleRows.filter(isSelectable) : visibleRows
  ).map((row) => row.id)

  const allVisibleSelected =
    selectableVisibleIds.length > 0 &&
    selectableVisibleIds.every((id) => selected.has(id))

  const isSelected = (id: string) => selected.has(id)

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const toggleAllVisible = () => {
    setSelected((prev) => {
      const next = new Set(prev)
      const allOn =
        selectableVisibleIds.length > 0 &&
        selectableVisibleIds.every((id) => prev.has(id))
      selectableVisibleIds.forEach((id) =>
        allOn ? next.delete(id) : next.add(id)
      )
      return next
    })
  }

  const deselect = useCallback((id: string) => {
    setSelected((prev) => {
      if (!prev.has(id)) return prev
      const next = new Set(prev)
      next.delete(id)
      return next
    })
  }, [])

  const clear = useCallback(() => setSelected(new Set()), [])

  return {
    /** Selected ids that are in the filtered list, in list order. */
    selectedIds,
    selectedRows,
    count: selectedIds.length,
    isSelected,
    toggle,
    toggleAllVisible,
    allVisibleSelected,
    deselect,
    clear
  }
}
