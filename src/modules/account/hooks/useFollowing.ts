import { useTranslation } from "react-i18next"

import { usePagedCachedList } from "src/modules/account/hooks/usePagedCachedList"
import {
  fetchFollowings,
  followUser,
  getCollectionId,
  unfollowUser
} from "src/modules/account/services/following.service"
import type { Follower } from "src/modules/account/types/following.types"
import { useFacebook } from "src/modules/facebook/hooks/useFacebookSession"
import { CACHE_TIME } from "src/modules/facebook/services/fb-graphql.service"

export const useFollowing = () => {
  const { t } = useTranslation()
  const { profile } = useFacebook()
  const collectionNotFound = t("following_error_collection_not_found")
  const list = usePagedCachedList<Follower>({
    getUid: () => (profile?.fb_dtsg ? profile.uid : null),
    cacheKey: (uid) => `fb_following_${uid}`,
    ttl: CACHE_TIME.ONE_DAY,
    notLoggedInMessage: t("following_error_not_logged_in"),
    fetchAll: async ({ uid, cursor, initial, onPage }) => {
      const collectionId = await getCollectionId(uid, "following", "following")
      if (!collectionId) throw new Error(collectionNotFound)
      return fetchFollowings({
        collectionId,
        cursor,
        initial,
        onPage: (items, pageInfo) => onPage({ items, ...pageInfo })
      })
    }
  })

  const unFollowing = async (id: string): Promise<boolean> => {
    const myUid = profile?.uid
    if (!myUid) return false
    const success = await unfollowUser(myUid, id)
    if (success) list.removeItem(id)
    return success
  }

  const reFollowing = async (id: string): Promise<boolean> => {
    const myUid = profile?.uid
    if (!myUid) return false
    const success = await followUser(myUid, id)
    if (success) list.invalidateCache()
    return success
  }

  return {
    state: list.state,
    error: list.error,
    followings: list.items,
    hasNextPage: list.hasNextPage,
    endCursor: list.endCursor,
    load: list.load,
    unFollowing,
    reFollowing
  }
}
