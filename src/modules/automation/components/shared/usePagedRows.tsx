import { useEffect, useState } from "react"

import { TableFacebookPagination } from "src/modules/facebook/components/TablePagination"

const PAGE_SIZES = [20, 50, 100]

/** Client-side paging of a long list with the shared Facebook pagination bar (same as GroupPickList). */
export function usePagedRows<T>(items: T[], initialSize = 20) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(initialSize)
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize))

  // Back to the first page when the list shrinks under the current one (e.g. a search)
  useEffect(() => {
    if (page > totalPages) setPage(1)
  }, [page, totalPages])

  const current = Math.min(page, totalPages)
  const rows = items.slice((current - 1) * pageSize, current * pageSize)

  const pager =
    items.length > pageSize || pageSize !== initialSize ? (
      <TableFacebookPagination
        currentPage={current}
        totalPages={totalPages}
        pageSize={pageSize}
        totalItems={items.length}
        onPageChange={setPage}
        onPageSizeChange={(s) => {
          setPageSize(s)
          setPage(1)
        }}
        pageSizeOptions={PAGE_SIZES}
      />
    ) : null

  return { rows, pager }
}
