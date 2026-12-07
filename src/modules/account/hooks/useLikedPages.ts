import { useTranslation } from "react-i18next"

import { usePagedCachedList } from "src/modules/account/hooks/usePagedCachedList"
import likedPagesService from "src/modules/account/services/liked-pages.service"
import type { LikedPage } from "src/modules/account/types/liked-pages.types"
import { useFacebook } from "src/modules/facebook/hooks/useFacebookSession"
import { CACHE_TIME } from "src/modules/facebook/services/fb-graphql.service"

export const useLikedPages = () => {
  const { t } = useTranslation()
  const { profile } = useFacebook()
  const list = usePagedCachedList<LikedPage>({
    getUid: () => (profile?.fb_dtsg ? profile.uid : null),
    cacheKey: (uid) => `fb_liked_pages_${uid}`,
    ttl: CACHE_TIME.ONE_DAY,
    notLoggedInMessage: t("liked_pages_error_not_logged_in"),
    fetchAll: async ({ uid, cursor, initial, onPage }) => {
      const result = await likedPagesService.fetchLikedPages({
        uid,
        cursor,
        initialList: initial,
        onProgress: (items, progress) => onPage({ items, ...progress })
      })
      return { items: result.pages, completed: result.complete }
    }
  })

  const unlikePage = async (id: string): Promise<boolean> => {
    const myUid = profile?.uid
    if (!myUid) return false
    const success = await likedPagesService.unlikePage(myUid, id)
    if (success) list.removeItem(id)
    return success
  }

  return {
    state: list.state,
    error: list.error,
    likedPages: list.items,
    hasNextPage: list.hasNextPage,
    endCursor: list.endCursor,
    load: list.load,
    unlikePage
  }
}
