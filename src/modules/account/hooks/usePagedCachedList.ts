import { useCallback, useLayoutEffect, useRef, useState } from "react"

import {
  getFromLocalStorageWithExpiry,
  removeFromLocalStorage,
  saveToLocalStorageWithExpiry
} from "src/utils/storage.util"

export type ListLoadState = "idle" | "loading" | "success" | "error"

export interface ListLoadOptions {
  cursor: string | null
  accumulate?: boolean
  forceRefresh?: boolean
}

/** Snapshot reported after every fetched page. */
export interface ListPage<T> {
  items: T[]
  hasNextPage: boolean
  endCursor: string | null
}

export interface PagedCachedListConfig<T> {
  /** Viewer uid read at call time; null/undefined means "not logged in". */
  getUid: () => string | null | undefined
  cacheKey: (uid: string) => string
  ttl: number
  /**
   * Fetch from `cursor`, appending to `initial`, calling `onPage` after each page.
   * `completed` decides whether the final list is cached.
   */
  fetchAll: (args: {
    uid: string
    cursor: string | null
    initial: T[]
    onPage: (page: ListPage<T>) => void
  }) => Promise<{ items: T[]; completed: boolean }>
  notLoggedInMessage: string
  fallbackErrorMessage?: string
}

/**
 * A Facebook list held in state with a localStorage cache: cache-first read,
 * page-by-page updates while fetching, and a cache write once the walk completes.
 * The config is read through a ref, so `load` is stable across renders.
 */
export function usePagedCachedList<T extends { id: string }>(
  config: PagedCachedListConfig<T>
) {
  const configRef = useRef(config)
  const [state, setState] = useState<ListLoadState>("idle")
  const [error, setError] = useState<string | null>(null)
  const [items, setItems] = useState<T[]>([])
  const [hasNextPage, setHasNextPage] = useState(false)
  const [endCursor, setEndCursor] = useState<string | null>(null)

  const itemsRef = useRef(items)

  // Keep the latest config/items for the stable callbacks below.
  useLayoutEffect(() => {
    configRef.current = config
    itemsRef.current = items
  })

  const load = useCallback(
    async ({
      cursor = null,
      accumulate = false,
      forceRefresh = false
    }: ListLoadOptions): Promise<void> => {
      const cfg = configRef.current
      setState("loading")
      setError(null)
      if (!accumulate && cursor === null) {
        setItems([])
      }

      try {
        const uid = cfg.getUid()
        if (!uid) throw new Error(cfg.notLoggedInMessage)

        const cacheKey = cfg.cacheKey(uid)
        if (!forceRefresh && !accumulate && cursor === null) {
          const cached = getFromLocalStorageWithExpiry<T[]>(cacheKey)
          if (cached !== null) {
            setItems(cached)
            setState("success")
            return
          }
        }

        const result = await cfg.fetchAll({
          uid,
          cursor,
          initial: accumulate ? itemsRef.current : [],
          onPage: (page) => {
            setItems(page.items)
            setHasNextPage(page.hasNextPage)
            setEndCursor(page.endCursor)
          }
        })
        if (result.completed) {
          saveToLocalStorageWithExpiry(cacheKey, result.items, cfg.ttl)
        }
        setState("success")
      } catch (err) {
        setState("error")
        setError(
          err instanceof Error
            ? err.message
            : (cfg.fallbackErrorMessage ?? "An error occurred")
        )
      }
    },
    []
  )

  /** Drop one item from the list and from the cached copy. */
  const removeItem = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id))
    const cfg = configRef.current
    const uid = cfg.getUid()
    if (!uid) return
    const cacheKey = cfg.cacheKey(uid)
    const cached = getFromLocalStorageWithExpiry<T[]>(cacheKey)
    if (cached) {
      saveToLocalStorageWithExpiry(
        cacheKey,
        cached.filter((item) => item.id !== id),
        cfg.ttl
      )
    }
  }, [])

  /** Forget the cached list so the next load fetches again. */
  const invalidateCache = useCallback(() => {
    const cfg = configRef.current
    const uid = cfg.getUid()
    if (uid) removeFromLocalStorage(cfg.cacheKey(uid))
  }, [])

  return {
    state,
    error,
    items,
    setItems,
    hasNextPage,
    endCursor,
    load,
    removeItem,
    invalidateCache
  }
}
